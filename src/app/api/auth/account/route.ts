import { eq } from "drizzle-orm";
import { z } from "zod";

import { ApiError, assertSameOrigin, handleRoute, ok, readJson } from "@/lib/api";
import { verifyPassword } from "@/lib/auth/password";
import { destroySession, requireApiUser } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { matches, players, sessions, teams, users } from "@/lib/db/schema";

const schema = z.object({
  password: z.string().min(1, "Enter your password."),
  confirmation: z.string().min(1, "Type DELETE to confirm."),
});

/**
 * Permanently delete the signed-in account and every row it owns.
 *
 * This is irreversible. The UI requires the account password and a typed
 * confirmation before the request is sent.
 */
export async function DELETE(request: Request) {
  return handleRoute(async () => {
    assertSameOrigin(request);
    const user = await requireApiUser();
    const body = schema.parse(await readJson(request));

    if (body.confirmation.trim().toUpperCase() !== "DELETE") {
      throw new ApiError(400, 'Type DELETE to confirm account deletion.');
    }

    const [row] = await db
      .select({ passwordHash: users.passwordHash })
      .from(users)
      .where(eq(users.id, user.id))
      .limit(1);
    if (!row) throw new ApiError(404, "Account not found.");

    if (!(await verifyPassword(body.password, row.passwordHash))) {
      throw new ApiError(400, "Your password is not correct.");
    }

    await db.transaction(async (tx) => {
      // Matches cascade to their teams, players, innings, deliveries, events,
      // audits and permissions.
      await tx.delete(matches).where(eq(matches.createdBy, user.id));
      await tx.delete(players).where(eq(players.createdBy, user.id));
      await tx.delete(teams).where(eq(teams.createdBy, user.id));
      await tx.delete(sessions).where(eq(sessions.userId, user.id));
      await tx.delete(users).where(eq(users.id, user.id));
    });

    await destroySession();

    return ok({ deleted: true });
  });
}
