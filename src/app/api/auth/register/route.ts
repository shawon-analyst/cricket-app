import { eq } from "drizzle-orm";
import { ApiError, assertSameOrigin, handleRoute, ok, readJson } from "@/lib/api";
import { db } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { hashPassword } from "@/lib/auth/password";
import { createSession } from "@/lib/auth/session";
import { registerSchema } from "@/lib/validations/schemas";

export async function POST(request: Request) {
  return handleRoute(async () => {
    assertSameOrigin(request);
    const body = registerSchema.parse(await readJson(request));
    const email = body.email.trim().toLowerCase();
    const name = body.name.trim();

    const existing = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, email))
      .limit(1);
    if (existing[0]) {
      throw new ApiError(409, "An account with that email already exists.");
    }

    let created;
    try {
      [created] = await db
        .insert(users)
        .values({
          email,
          name,
          passwordHash: await hashPassword(body.password),
          role: "scorer",
        })
        .returning();
    } catch (error) {
      // The unique index is the final guard against two simultaneous sign-ups.
      if (error instanceof Error && /unique/i.test(error.message)) {
        throw new ApiError(409, "An account with that email already exists.");
      }
      throw error;
    }

    if (!created) throw new ApiError(500, "Could not create the account.");
    await createSession(created.id);

    return ok(
      {
        user: {
          id: created.id,
          email: created.email,
          name: created.name,
          role: created.role,
        },
      },
      201,
    );
  });
}
