import { eq } from "drizzle-orm";
import { ApiError } from "@/lib/api";
import { db } from "@/lib/db";
import { matches } from "@/lib/db/schema";
import type { SessionUser } from "./session";

export interface MatchAccess {
  match: typeof matches.$inferSelect;
  role: "owner" | null;
  canWrite: boolean;
}

/**
 * Every match belongs to exactly one account. There are no shared or
 * administrator-wide matches: reads and writes are always scoped to the
 * authenticated owner. Public scoreboards are served separately by share code.
 */
export async function getMatchAccess(
  matchId: string,
  user: SessionUser,
  mode: "read" | "write" = "read",
): Promise<MatchAccess> {
  const rows = await db
    .select()
    .from(matches)
    .where(eq(matches.id, matchId))
    .limit(1);
  const match = rows[0];
  if (!match) throw new ApiError(404, "Match not found.");

  if (match.createdBy !== user.id) {
    // Deliberately indistinguishable from a missing match so IDs cannot be probed.
    throw new ApiError(404, "Match not found.");
  }

  void mode;
  return { match, role: "owner", canWrite: true };
}
