import { createHash, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { compareSync, hashSync } from "bcryptjs";

const BCRYPT_ROUNDS = 12;

/**
 * New passwords are stored with bcrypt. The legacy scrypt format is still
 * accepted so accounts created before the migration keep working; every
 * successful login can be re-hashed by the caller if desired.
 */
export function hashPassword(password: string): string {
  return hashSync(password, BCRYPT_ROUNDS);
}

export function verifyPassword(password: string, stored: string): boolean {
  try {
    if (stored.startsWith("$2a$") || stored.startsWith("$2b$") || stored.startsWith("$2y$")) {
      return compareSync(password, stored);
    }
    // Legacy scrypt format: scrypt:<salt>:<digest>
    const [prefix, salt, digest] = stored.split(":");
    if (prefix !== "scrypt" || !salt || !digest) return false;
    const expected = Buffer.from(digest, "hex");
    const actual = scryptSync(password, salt, expected.length);
    return expected.length === actual.length && timingSafeEqual(expected, actual);
  } catch {
    return false;
  }
}

export function createSessionToken(): { token: string; tokenHash: string } {
  const token = randomBytes(32).toString("base64url");
  return { token, tokenHash: hashToken(token) };
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}
