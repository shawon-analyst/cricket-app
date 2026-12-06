/**
 * Read-only match projections used by the public web app.
 *
 * The heavy lifting is shared with the native app: the same engine and the
 * same query helpers run against the cloud database, so a scorecard computed
 * on the web matches the scorecard computed on the scorer's device.
 */
import type { Database } from "../src/lib/db/types";
import {
  dashboardMetrics,
  listMatchesForUser,
  type MatchListRow,
} from "../src/services/match-list";
import {
  loadMatchState,
  type MatchState,
} from "../src/services/match-state";
import type { CloudUser } from "./auth";
import { cloudDb } from "./db";

const database = cloudDb as unknown as Database;

export async function listOwnMatches(user: CloudUser): Promise<MatchListRow[]> {
  return listMatchesForUser(user, { includeArchived: true }, database);
}

export async function ownDashboard(user: CloudUser) {
  return dashboardMetrics(user, database);
}

export async function loadOwnMatchState(
  user: CloudUser,
  matchKey: string,
): Promise<MatchState | null> {
  const state = await loadMatchState(
    matchKey,
    { includeEvents: true },
    database,
  );
  if (!state || state.match.createdBy !== user.id) return null;
  return state;
}

export async function loadPublicMatchState(
  shareCode: string,
): Promise<MatchState | null> {
  return loadMatchState(
    shareCode,
    { shareCodeOnly: true, includeEvents: false },
    database,
  );
}
