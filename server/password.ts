/**
 * Password and session-token primitives for the cloud API.
 *
 * New passwords use Argon2id. Legacy bcrypt/scrypt hashes from the original
 * server build are verified and upgraded on the next successful sign-in.
 */
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

import { argon2Verify, argon2id, bcryptVerify, scrypt } from "hash-wasm";

const ARGON2 = {
  memorySize: 19_456,
  iterations: 2,
  parallelism: 1,
  hashLength: 32,
} as const;

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function constantTimeEqual(left: string, right: string): boolean {
  if (left.length !== right.length) return false;
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function hashPassword(password: string): Promise<string> {
  return argon2id({
    password,
    salt: randomBytes(16),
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

export function needsRehash(stored: string): boolean {
  return !stored.startsWith("$argon2");
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function createSessionToken(): { token: string; tokenHash: string } {
  const token = toHex(randomBytes(32));
  return { token, tokenHash: hashToken(token) };
}
