import { eq } from "drizzle-orm";
import { assertSameOrigin, handleRoute, ok, readJson } from "@/lib/api";
import { db } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { hashPassword, needsRehash, verifyPassword } from "@/lib/auth/password";
import { createSession } from "@/lib/auth/session";
import { loginSchema } from "@/lib/validations/schemas";
import { ApiError } from "@/lib/api";

const attempts = new Map<string, { count: number; resetAt: number }>();

function clientKey(request: Request, email: string): string {
  const ip =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    request.headers.get("x-real-ip") ??
    "local";
  return `${ip}:${email.toLowerCase()}`;
}

function guard(key: string) {
  const now = Date.now();
  const entry = attempts.get(key);
  if (!entry || entry.resetAt < now) {
    attempts.set(key, { count: 0, resetAt: now + 10 * 60 * 1000 });
    return;
  }
  if (entry.count >= 8) {
    throw new ApiError(429, "Too many sign-in attempts. Try again later.");
  }
}

function recordFailure(key: string) {
  const entry = attempts.get(key);
  if (entry) entry.count += 1;
}

export async function POST(request: Request) {
  return handleRoute(async () => {
    assertSameOrigin(request);
    const body = loginSchema.parse(await readJson(request));
    const key = clientKey(request, body.email);
    guard(key);
    const rows = await db
      .select()
      .from(users)
      .where(eq(users.email, body.email.toLowerCase()))
      .limit(1);
    const user = rows[0];
    if (
      !user ||
      !user.isActive ||
      !(await verifyPassword(body.password, user.passwordHash))
    ) {
      recordFailure(key);
      throw new ApiError(401, "Invalid email or password.");
    }
    attempts.delete(key);

    // Transparently upgrade hashes from the previous server build.
    if (needsRehash(user.passwordHash)) {
      try {
        await db
          .update(users)
          .set({ passwordHash: await hashPassword(body.password) })
          .where(eq(users.id, user.id));
      } catch {
        // The sign-in still succeeds; the next login can retry the upgrade.
      }
    }

    await createSession(user.id);
    return ok({
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
      },
    });
  });
}
