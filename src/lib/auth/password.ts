import { argon2Verify, argon2id, bcryptVerify, scrypt, sha256 } from "hash-wasm";

import { isTauriRuntime } from "@/lib/db/executor";

/**
 * Password hashing.
 *
 * New passwords always use Argon2id. In the packaged app the derivation runs
 * in Rust (native memory, no WASM); in the browser preview the identical PHC
 * string is produced by hash-wasm. Both formats are interoperable, so a
 * database moved between the two environments keeps working.
 *
 * Legacy bcrypt and scrypt hashes from the previous server build are verified
 * on sign-in and can be upgraded to Argon2id afterwards.
 */

const ARGON2 = {
  memorySize: 19_456,
  iterations: 2,
  parallelism: 1,
  hashLength: 32,
} as const;

function randomBytes(length: number): Uint8Array {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return bytes;
}

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function constantTimeEqual(left: string, right: string): boolean {
  if (left.length !== right.length) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index += 1) {
    difference |= left.charCodeAt(index) ^ right.charCodeAt(index);
  }
  return difference === 0;
}

async function nativeInvoke<T>(
  command: string,
  args: Record<string, unknown>,
): Promise<T | null> {
  if (!isTauriRuntime()) return null;
  try {
    const { invoke } = await import("@tauri-apps/api/core");
    return await invoke<T>(command, args);
  } catch (error) {
    console.warn(`[auth] native ${command} failed, using WASM fallback`, error);
    return null;
  }
}

export async function hashPassword(password: string): Promise<string> {
  const native = await nativeInvoke<string>("hash_password", { password });
  if (native) return native;

  const salt = randomBytes(16);
  return argon2id({
    password,
    salt,
    ...ARGON2,
    outputType: "encoded",
  });
}

export async function verifyPassword(
  password: string,
  stored: string,
): Promise<boolean> {
  if (!stored) return false;

  if (stored.startsWith("$argon2")) {
    const native = await nativeInvoke<boolean>("verify_password", {
      password,
      hash: stored,
    });
    if (native !== null) return native;
    try {
      return await argon2Verify({ password, hash: stored });
    } catch {
      return false;
    }
  }

  if (
    stored.startsWith("$2a$") ||
    stored.startsWith("$2b$") ||
    stored.startsWith("$2y$")
  ) {
    try {
      return await bcryptVerify({ password, hash: stored });
    } catch {
      return false;
    }
  }

  // Legacy scrypt format written by the old Next.js server:
  // scrypt:<salt>:<hex digest>, default Node parameters N=16384, r=8, p=1.
  const [prefix, salt, digest] = stored.split(":");
  if (prefix === "scrypt" && salt && digest) {
    try {
      const expected = digest.toLowerCase();
      const actual = await scrypt({
        password,
        salt,
        costFactor: 16_384,
        blockSize: 8,
        parallelism: 1,
        hashLength: expected.length / 2,
        outputType: "hex",
      });
      return constantTimeEqual(expected, actual.toLowerCase());
    } catch {
      return false;
    }
  }

  return false;
}

/** True when a successful sign-in should quietly upgrade the stored hash. */
export function needsRehash(stored: string): boolean {
  return !stored.startsWith("$argon2");
}

export async function hashToken(token: string): Promise<string> {
  return sha256(token);
}

export async function createSessionToken(): Promise<{
  token: string;
  tokenHash: string;
}> {
  const token = toHex(randomBytes(32));
  return { token, tokenHash: await hashToken(token) };
}
