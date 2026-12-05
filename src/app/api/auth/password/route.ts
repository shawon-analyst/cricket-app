import { eq } from "drizzle-orm";
import { z } from "zod";

import { ApiError, assertSameOrigin, handleRoute, ok, readJson } from "@/lib/api";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import { createSession, requireApiUser } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { sessions, users } from "@/lib/db/schema";

const schema = z.object({
  currentPassword: z.string().min(1, "Enter your current password.").max(200),
  newPassword: z
    .string()
    .min(8, "Use at least 8 characters.")
    .max(200, "That password is too long."),
});

export async function POST(request: Request) {
  return handleRoute(async () => {
    assertSameOrigin(request);
    const user = await requireApiUser();
    const body = schema.parse(await readJson(request));

    const [row] = await db
      .select({ passwordHash: users.passwordHash })
      .from(users)
      .where(eq(users.id, user.id))
      .limit(1);
    if (!row) throw new ApiError(404, "Account not found.");

    if (!(await verifyPassword(body.currentPassword, row.passwordHash))) {
      throw new ApiError(400, "Your current password is not correct.");
    }
    if (body.currentPassword === body.newPassword) {
      throw new ApiError(400, "Choose a password you have not used here before.");
    }

    await db.transaction(async (tx) => {
      await tx
        .update(users)
        .set({ passwordHash: await hashPassword(body.newPassword), updatedAt: new Date() })
        .where(eq(users.id, user.id));
      // Sign out every other device/session, then issue a fresh one.
      await tx.delete(sessions).where(eq(sessions.userId, user.id));
    });
    await createSession(user.id);

    return ok({ changed: true });
  });
}
