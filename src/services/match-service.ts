import { randomBytes } from "node:crypto";
import { and, asc, desc, eq, inArray, max, sql } from "drizzle-orm";
import {
  computeInnings,
  effectiveMaxWickets,
  evaluateMatchResult,
  followOnEligibility,
  isLegalDelivery,
  nextInningsSetup,
  normalizeRules,
  validateDelivery,
  validateRulesForLineups,
  type DeliveryInput,
  type WicketType,
  type MatchInningsSummary,
} from "@/cricket-engine";
import type { CricketRules } from "@/cricket-engine/rules/types";
import { ApiError } from "@/lib/api";
import { db } from "@/lib/db";
import {
  auditLogs,
  deliveries,
  innings,
  matchEvents,
  matchPermissions,
  matchPlayers,
  matches,
  matchTeams,
  players,
  teams,
  type InningsCompletionReason,
  type MatchFormat,
} from "@/lib/db/schema";
import type { Executor, MatchRow } from "@/lib/db/types";
import type { SessionUser } from "@/lib/auth/session";
import { getMatchAccess } from "@/lib/auth/match-access";
import {
  computeAllInnings,
  inningsWithEndsOverride,
  playingXi,
  toEngineDelivery,
} from "./match-compute";
import { rebuildMatch } from "./match-rebuild";
import { loadMatchState, type MatchState } from "./match-state";

const SHARE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/** Manual wicket cap for the batting side, or `undefined` for the match cap. */
function sideMaxWickets(
  rules: CricketRules,
  battingTeamId: string,
  homeTeamId: string,
): number | undefined {
  if (rules.maxWicketsMode !== "manual") return undefined;
  return battingTeamId === homeTeamId
    ? rules.homeMaxWickets ?? undefined
    : rules.awayMaxWickets ?? undefined;
}

function makeShareCode(): string {
  const bytes = randomBytes(8);
  let code = "";
  for (let i = 0; i < 8; i += 1) {
    code += SHARE_ALPHABET[bytes[i] % SHARE_ALPHABET.length];
  }
  return code;
}

async function uniqueShareCode(executor: Executor): Promise<string> {
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const code = makeShareCode();
    const existing = await executor
      .select({ id: matches.id })
      .from(matches)
      .where(eq(matches.shareCode, code))
      .limit(1);
    if (!existing[0]) return code;
  }
  throw new ApiError(500, "Could not allocate a share code.");
}

export interface CreateMatchInput {
  title: string;
  tournamentName?: string;
  format: MatchFormat;
  matchDate: string;
  startTime?: string;
  venue: string;
  homeTeamId: string;
  awayTeamId: string;
  homePlayerIds: string[];
  awayPlayerIds: string[];
  homeSubstituteIds?: string[];
  awaySubstituteIds?: string[];
  rules: CricketRules;
  notes?: string;
  customRules?: string;
}

export async function createMatch(
  input: CreateMatchInput,
  user: SessionUser,
): Promise<{ id: string; shareCode: string }> {
  const normalizedRules = normalizeRules(input.format, input.rules);
  const ruleCheck = validateRulesForLineups(
    normalizedRules,
    input.homePlayerIds.length,
    input.awayPlayerIds.length,
  );
  if (!ruleCheck.valid) {
    throw new ApiError(422, "Match rules are invalid.", ruleCheck.errors);
  }
  if (input.homeTeamId === input.awayTeamId) {
    throw new ApiError(422, "Home and away teams must be different.");
  }
  if (input.homePlayerIds.length < 2 || input.awayPlayerIds.length < 2) {
    throw new ApiError(422, "Each team needs at least two players.");
  }
  if (input.homePlayerIds.length > 15 || input.awayPlayerIds.length > 15) {
    throw new ApiError(422, "A squad cannot exceed 15 players.");
  }

  const result = await db.transaction(async (tx) => {
    const teamRows = await tx
      .select()
      .from(teams)
      .where(inArray(teams.id, [input.homeTeamId, input.awayTeamId]));
    const homeTeam = teamRows.find((t) => t.id === input.homeTeamId);
    const awayTeam = teamRows.find((t) => t.id === input.awayTeamId);
    if (!homeTeam || !awayTeam) {
      throw new ApiError(404, "One or both of the selected teams no longer exist.");
    }
    if (homeTeam.createdBy !== user.id || awayTeam.createdBy !== user.id) {
      // Do not reveal that another account owns the team.
      throw new ApiError(404, "One or both of the selected teams no longer exist.");
    }

    const allPlayerIds = [
      ...input.homePlayerIds,
      ...input.awayPlayerIds,
      ...(input.homeSubstituteIds ?? []),
      ...(input.awaySubstituteIds ?? []),
    ];
    const playerRows = await tx
      .select()
      .from(players)
      .where(inArray(players.id, allPlayerIds));
    const playerMap = new Map(playerRows.map((p) => [p.id, p]));

    const validateSquad = (ids: string[], teamId: string, label: string) => {
      for (const id of ids) {
        const player = playerMap.get(id);
        if (!player) {
          throw new ApiError(422, `${label} contains a player that no longer exists.`);
        }
        if (player.createdBy !== user.id) {
          throw new ApiError(422, `${label} contains a player that is not in your workspace.`);
        }
        if (player.teamId !== teamId) {
          throw new ApiError(422, `${player.fullName} does not belong to ${label}'s team.`);
        }
      }
    };
    validateSquad(input.homePlayerIds, input.homeTeamId, "Home XI");
    validateSquad(input.awayPlayerIds, input.awayTeamId, "Away XI");
    validateSquad(input.homeSubstituteIds ?? [], input.homeTeamId, "Home substitutes");
    validateSquad(input.awaySubstituteIds ?? [], input.awayTeamId, "Away substitutes");

    const shareCode = await uniqueShareCode(tx);
    const [match] = await tx
      .insert(matches)
      .values({
        shareCode,
        title: input.title,
        tournamentName: input.tournamentName || null,
        format: input.format,
        matchDate: input.matchDate,
        startTime: input.startTime || null,
        venue: input.venue,
        homeTeamId: input.homeTeamId,
        awayTeamId: input.awayTeamId,
        status: "draft",
        totalInnings: normalizedRules.totalInnings,
        inningsPerTeam: normalizedRules.inningsPerTeam,
        oversPerInnings: normalizedRules.oversPerInnings,
        ballsPerOver: normalizedRules.ballsPerOver,
        maxWickets: normalizedRules.maxWickets,
        maxDays: normalizedRules.maxDays,
        rules: normalizedRules,
        customRules: input.customRules || null,
        notes: input.notes || null,
        createdBy: user.id,
      })
      .returning();

    if (!match) throw new ApiError(500, "Could not create the match.");

    await tx.insert(matchTeams).values([
      {
        matchId: match.id,
        teamId: homeTeam.id,
        side: "home",
        name: homeTeam.name,
        shortName: homeTeam.shortName,
        logoUrl: homeTeam.logoUrl,
        primaryColor: homeTeam.primaryColor,
        secondaryColor: homeTeam.secondaryColor,
      },
      {
        matchId: match.id,
        teamId: awayTeam.id,
        side: "away",
        name: awayTeam.name,
        shortName: awayTeam.shortName,
        logoUrl: awayTeam.logoUrl,
        primaryColor: awayTeam.primaryColor,
        secondaryColor: awayTeam.secondaryColor,
      },
    ]);

    const squadRows = (
      ids: string[],
      teamId: string,
      substituteIds: string[],
    ) =>
      ids.map((playerId, index) => {
        const player = playerMap.get(playerId)!;
        return {
          matchId: match.id,
          teamId,
          playerId,
          name: player.fullName,
          photoUrl: player.photoUrl,
          jerseyNumber: player.jerseyNumber,
          role: player.role,
          battingStyle: player.battingStyle,
          bowlingStyle: player.bowlingStyle,
          battingOrder: index + 1,
          isCaptain: player.isCaptain,
          isWicketkeeper: player.isWicketkeeper,
          isPlayingXI: true,
          isSubstitute: false,
          isActive: true,
        };
      }).concat(
        substituteIds.map((playerId) => {
          const player = playerMap.get(playerId)!;
          return {
            matchId: match.id,
            teamId,
            playerId,
            name: player.fullName,
            photoUrl: player.photoUrl,
            jerseyNumber: player.jerseyNumber,
            role: player.role,
            battingStyle: player.battingStyle,
            bowlingStyle: player.bowlingStyle,
            battingOrder: 0,
            isCaptain: player.isCaptain,
            isWicketkeeper: player.isWicketkeeper,
            isPlayingXI: false,
            isSubstitute: true,
            isActive: true,
          };
        }),
      );

    await tx.insert(matchPlayers).values([
      ...squadRows(input.homePlayerIds, input.homeTeamId, input.homeSubstituteIds ?? []),
      ...squadRows(input.awayPlayerIds, input.awayTeamId, input.awaySubstituteIds ?? []),
    ]);

    await tx.insert(matchPermissions).values({
      matchId: match.id,
      userId: user.id,
      role: "owner",
    });

    await tx.insert(matchEvents).values({
      matchId: match.id,
      type: "match_created",
      message: `${input.title} created at ${input.venue}`,
      actorId: user.id,
    });
    await tx.insert(auditLogs).values({
      matchId: match.id,
      actorId: user.id,
      action: "match.create",
      entityType: "match",
      entityId: match.id,
      after: {
        title: input.title,
        format: input.format,
        rules: input.rules,
      },
    });

    return { id: match.id, shareCode };
  });

  return result;
}

/* -------------------------------------------------------------------------- */
/*                              Match lifecycle                               */
/* -------------------------------------------------------------------------- */

export interface TossInput {
  tossWinnerTeamId: string;
  tossDecision: "bat" | "field";
  strikerId: string;
  nonStrikerId: string;
  bowlerId: string;
}

export async function startMatch(
  matchId: string,
  input: TossInput,
  user: SessionUser,
): Promise<MatchState> {
  await getMatchAccess(matchId, user, "write");

  await db.transaction(async (tx) => {
    const [match] = await tx
      .select()
      .from(matches)
      .where(eq(matches.id, matchId))
      .limit(1);
    if (!match) throw new ApiError(404, "Match not found.");
    if (match.startedAt || !["draft", "scheduled"].includes(match.status)) {
      throw new ApiError(409, "This match has already started.");
    }
    const existingInnings = await tx
      .select({ id: innings.id })
      .from(innings)
      .where(eq(innings.matchId, matchId))
      .limit(1);
    if (existingInnings[0]) throw new ApiError(409, "This match already has an innings.");

    if (![match.homeTeamId, match.awayTeamId].includes(input.tossWinnerTeamId)) {
      throw new ApiError(422, "The toss winner must be one of the two teams.");
    }
    const tossWinnerBats = input.tossDecision === "bat";
    const orderedFirst = match.rules.inningsOrder?.[0];
    const battingTeamId = orderedFirst
      ? orderedFirst === "home"
        ? match.homeTeamId
        : match.awayTeamId
      : input.tossWinnerTeamId === match.homeTeamId
        ? tossWinnerBats
          ? match.homeTeamId
          : match.awayTeamId
        : tossWinnerBats
          ? match.awayTeamId
          : match.homeTeamId;
    const bowlingTeamId =
      battingTeamId === match.homeTeamId ? match.awayTeamId : match.homeTeamId;

    const playerRows = await tx
      .select()
      .from(matchPlayers)
      .where(eq(matchPlayers.matchId, matchId));
    const battingXI = playingXi(playerRows, battingTeamId);
    const bowlingXI = playingXi(playerRows, bowlingTeamId);
    if (battingXI.length < 2) throw new ApiError(422, "The batting team needs at least two players.");
    if (bowlingXI.length < 1) throw new ApiError(422, "The bowling team needs at least one player.");
    if (!battingXI.includes(input.strikerId) || !battingXI.includes(input.nonStrikerId)) {
      throw new ApiError(422, "Both opening batters must be in the batting XI.");
    }
    if (input.strikerId === input.nonStrikerId) {
      throw new ApiError(422, "The two opening batters must be different players.");
    }
    if (!bowlingXI.includes(input.bowlerId)) {
      throw new ApiError(422, "The opening bowler must be in the bowling XI.");
    }

    const maxBalls =
      match.rules.oversPerInnings !== null
        ? match.rules.oversPerInnings * match.rules.ballsPerOver
        : null;

    const [created] = await tx
      .insert(innings)
      .values({
        matchId,
        inningsNumber: 1,
        battingTeamId,
        bowlingTeamId,
        status: "in_progress",
        maxBalls,
        openingStrikerId: input.strikerId,
        openingNonStrikerId: input.nonStrikerId,
        openingBowlerId: input.bowlerId,
        currentStrikerId: input.strikerId,
        currentNonStrikerId: input.nonStrikerId,
        currentBowlerId: input.bowlerId,
        startedAt: new Date(),
      })
      .returning();

    await tx
      .update(matches)
      .set({
        status: "live",
        tossWinnerTeamId: input.tossWinnerTeamId,
        tossDecision: input.tossDecision,
        startedAt: new Date(),
        currentInningsNumber: 1,
        resultType: "none",
        resultText: null,
        winnerTeamId: null,
        completedAt: null,
        updatedAt: new Date(),
      })
      .where(eq(matches.id, matchId));

    await tx.insert(matchEvents).values([
      {
        matchId,
        type: "toss",
        message: `Toss: toss winner elected to ${input.tossDecision} first`,
        actorId: user.id,
      },
      {
        matchId,
        type: "match_started",
        message: "Match started",
        actorId: user.id,
      },
      {
        matchId,
        inningsId: created?.id,
        type: "innings_started",
        message: `Innings 1 started`,
        actorId: user.id,
      },
    ]);
    await tx.insert(auditLogs).values({
      matchId,
      actorId: user.id,
      action: "match.start",
      entityType: "match",
      entityId: matchId,
      after: {
        tossWinnerTeamId: input.tossWinnerTeamId,
        tossDecision: input.tossDecision,
        battingTeamId,
        strikerId: input.strikerId,
        nonStrikerId: input.nonStrikerId,
        bowlerId: input.bowlerId,
      },
    });

    await rebuildMatch(tx, matchId, { actorId: user.id });
  });

  const state = await loadMatchState(matchId);
  if (!state) throw new ApiError(500, "Could not load match state.");
  return state;
}

export interface OpenersInput {
  strikerId: string;
  nonStrikerId: string;
  bowlerId: string;
}

export async function startNextInnings(
  matchId: string,
  input: OpenersInput,
  user: SessionUser,
): Promise<MatchState> {
  await getMatchAccess(matchId, user, "write");

  await db.transaction(async (tx) => {
    const match = await tx
      .select()
      .from(matches)
      .where(eq(matches.id, matchId))
      .limit(1)
      .then((rows) => rows[0]);
    if (!match) throw new ApiError(404, "Match not found.");
    if (match.status === "completed" || match.status === "archived") {
      throw new ApiError(409, "This match is not accepting a new innings.");
    }
    if (!match.startedAt) throw new ApiError(409, "Start the match with the toss first.");

    const inningsRows = await tx
      .select()
      .from(innings)
      .where(eq(innings.matchId, matchId))
      .orderBy(asc(innings.inningsNumber));
    if (inningsRows.some((i) => i.status === "in_progress")) {
      throw new ApiError(409, "The current innings must end before the next one starts.");
    }
    if (inningsRows.length === 0) throw new ApiError(409, "The first innings has not started.");

    const playerRows = await tx
      .select()
      .from(matchPlayers)
      .where(eq(matchPlayers.matchId, matchId));
    const deliveryRows = await tx
      .select()
      .from(deliveries)
      .where(eq(deliveries.matchId, matchId));
    const computed = computeAllInnings(match, playerRows, inningsRows, deliveryRows);
    const summaries: MatchInningsSummary[] = computed.map(({ row, computation }) => ({
      inningsNumber: row.inningsNumber,
      battingTeamId: row.battingTeamId,
      bowlingTeamId: row.bowlingTeamId,
      runs: computation.runs,
      wickets: computation.wickets,
      legalBalls: computation.legalBalls,
      isComplete: computation.isComplete,
      completionReason: computation.completionReason,
      target: row.targetRuns,
      isDeclared: row.isDeclared,
      isForfeited: row.isForfeited,
      battersAvailable: computation.battersAvailable,
    }));
    const teamsRows = await tx
      .select()
      .from(matchTeams)
      .where(eq(matchTeams.matchId, matchId));
    const result = evaluateMatchResult({
      rules: match.rules,
      innings: summaries,
      teams: teamsRows.map((t) => ({
        id: t.teamId,
        name: t.name,
        shortName: t.shortName,
      })),
      homeTeamId: match.homeTeamId,
    });
    if (result.type === "win" || result.type === "tie") {
      throw new ApiError(409, "The match result is already decided.");
    }

    const setup = nextInningsSetup(
      {
        homeTeamId: match.homeTeamId,
        awayTeamId: match.awayTeamId,
        followOnEnforced: match.followOnEnforced,
      },
      summaries,
      match.rules,
    );
    if (!setup.battingTeamId || !setup.bowlingTeamId) {
      throw new ApiError(409, "No further innings are scheduled.");
    }
    if (setup.inningsNumber > match.rules.totalInnings) {
      throw new ApiError(409, "All scheduled innings have been played.");
    }
    if (inningsRows.some((i) => i.inningsNumber === setup.inningsNumber)) {
      throw new ApiError(409, "The next innings already exists.");
    }

    const battingXI = playingXi(playerRows, setup.battingTeamId);
    const bowlingXI = playingXi(playerRows, setup.bowlingTeamId);
    if (!battingXI.includes(input.strikerId) || !battingXI.includes(input.nonStrikerId)) {
      throw new ApiError(422, "Both opening batters must be in the batting XI.");
    }
    if (input.strikerId === input.nonStrikerId) {
      throw new ApiError(422, "The two opening batters must be different players.");
    }
    if (!bowlingXI.includes(input.bowlerId)) {
      throw new ApiError(422, "The opening bowler must be in the bowling XI.");
    }

    const maxBalls =
      match.rules.oversPerInnings !== null
        ? match.rules.oversPerInnings * match.rules.ballsPerOver
        : null;

    const [created] = await tx
      .insert(innings)
      .values({
        matchId,
        inningsNumber: setup.inningsNumber,
        battingTeamId: setup.battingTeamId,
        bowlingTeamId: setup.bowlingTeamId,
        status: "in_progress",
        targetRuns: setup.target,
        maxBalls,
        openingStrikerId: input.strikerId,
        openingNonStrikerId: input.nonStrikerId,
        openingBowlerId: input.bowlerId,
        currentStrikerId: input.strikerId,
        currentNonStrikerId: input.nonStrikerId,
        currentBowlerId: input.bowlerId,
        startedAt: new Date(),
      })
      .returning();

    await tx
      .update(matches)
      .set({
        status: "live",
        currentInningsNumber: setup.inningsNumber,
        targetRuns: setup.target,
        updatedAt: new Date(),
      })
      .where(eq(matches.id, matchId));

    await tx.insert(matchEvents).values({
      matchId,
      inningsId: created?.id,
      type: "innings_started",
      message: `Innings ${setup.inningsNumber} started${setup.target ? ` — target ${setup.target}` : ""}`,
      actorId: user.id,
    });
    await tx.insert(auditLogs).values({
      matchId,
      actorId: user.id,
      action: "innings.start",
      entityType: "innings",
      entityId: created?.id,
      after: {
        inningsNumber: setup.inningsNumber,
        battingTeamId: setup.battingTeamId,
        bowlingTeamId: setup.bowlingTeamId,
        target: setup.target,
        openers: [input.strikerId, input.nonStrikerId],
        bowlerId: input.bowlerId,
      },
    });

    await rebuildMatch(tx, matchId, { actorId: user.id });
  });

  const state = await loadMatchState(matchId);
  if (!state) throw new ApiError(500, "Could not load match state.");
  return state;
}

/* -------------------------------------------------------------------------- */
/*                                 Scoring                                    */
/* -------------------------------------------------------------------------- */

async function requireActiveInnings(
  executor: Executor,
  matchId: string,
): Promise<{ match: MatchRow; inningsRow: typeof innings.$inferSelect }> {
  const matchRows = await executor
    .select()
    .from(matches)
    .where(eq(matches.id, matchId))
    .limit(1);
  const match = matchRows[0];
  if (!match) throw new ApiError(404, "Match not found.");
  if (!["live", "paused"].includes(match.status)) {
    throw new ApiError(409, "Scoring is only available while the match is live.");
  }
  const activeRows = await executor
    .select()
    .from(innings)
    .where(and(eq(innings.matchId, matchId), eq(innings.status, "in_progress")))
    .orderBy(desc(innings.inningsNumber))
    .limit(1);
  const inningsRow = activeRows[0];
  if (!inningsRow) throw new ApiError(409, "There is no active innings.");
  return { match, inningsRow };
}

async function audit(
  executor: Executor,
  input: {
    matchId: string;
    actorId: string;
    action: string;
    entityType: string;
    entityId?: string | null;
    reason?: string | null;
    before?: Record<string, unknown> | null;
    after?: Record<string, unknown> | null;
  },
) {
  await executor.insert(auditLogs).values({
    matchId: input.matchId,
    actorId: input.actorId,
    action: input.action,
    entityType: input.entityType,
    entityId: input.entityId ?? null,
    reason: input.reason ?? null,
    before: input.before ?? null,
    after: input.after ?? null,
  });
}

export interface RecordDeliveryPayload {
  batterRuns: number;
  boundaryRuns: number;
  wideRuns: number;
  noBallRuns: number;
  byeRuns: number;
  legByeRuns: number;
  penaltyRuns: number;
  wicket?: {
    type: WicketType;
    dismissedPlayerId: string;
    fielderId?: string | null;
    incomingBatterId?: string | null;
    notes?: string | null;
  } | null;
  idempotencyKey: string;
}

export async function recordDelivery(
  matchId: string,
  payload: RecordDeliveryPayload,
  user: SessionUser,
): Promise<MatchState> {
  await getMatchAccess(matchId, user, "write");

  await db.transaction(async (tx) => {
    const { match, inningsRow } = await requireActiveInnings(tx, matchId);
    if (match.status === "paused") {
      throw new ApiError(409, "Resume the match before scoring.");
    }

    const existing = await tx
      .select({ id: deliveries.id })
      .from(deliveries)
      .where(
        and(
          eq(deliveries.matchId, matchId),
          eq(deliveries.idempotencyKey, payload.idempotencyKey),
        ),
      )
      .limit(1);
    if (existing[0]) return;

    const playerRows = await tx
      .select()
      .from(matchPlayers)
      .where(eq(matchPlayers.matchId, matchId));
    const battingXI = playingXi(playerRows, inningsRow.battingTeamId);
    const bowlingXI = playingXi(playerRows, inningsRow.bowlingTeamId);
    const allDeliveryRows = await tx
      .select()
      .from(deliveries)
      .where(eq(deliveries.inningsId, inningsRow.id))
      .orderBy(asc(deliveries.sequence));

    // A manual end swap is written to the innings row and recorded as a
    // player-change event. Trust it only while it is newer than the last ball.
    const changeEvents = await tx
      .select()
      .from(matchEvents)
      .where(
        and(
          eq(matchEvents.inningsId, inningsRow.id),
          eq(matchEvents.type, "player_change"),
        ),
      )
      .orderBy(desc(matchEvents.createdAt))
      .limit(20);
    const endsOverridden = inningsWithEndsOverride(
      changeEvents,
      allDeliveryRows,
    ).has(inningsRow.id);

    const pre = computeInnings({
      rules: match.rules,
      maxWickets: sideMaxWickets(match.rules, inningsRow.battingTeamId, match.homeTeamId),
      battingPlayerIds: battingXI,
      bowlingPlayerIds: bowlingXI,
      deliveries: allDeliveryRows
        .filter((d) => !d.isVoided)
        .map(toEngineDelivery),
      target: inningsRow.targetRuns,
      isDeclared: inningsRow.isDeclared,
      isForfeited: inningsRow.isForfeited,
      forceCompleteReason:
        inningsRow.completionReason === "match_ended" ? "match_ended" : null,
      strikerId: inningsRow.currentStrikerId,
      nonStrikerId: inningsRow.currentNonStrikerId,
      bowlerId: inningsRow.currentBowlerId,
      honorPersistedEnds: true,
      persistedEndsAuthoritative: endsOverridden,
    });
    if (pre.isComplete) throw new ApiError(409, "This innings is already complete.");
    if (pre.awaitingNextBowler) {
      throw new ApiError(409, "Select the next bowler before scoring.");
    }
    if (pre.awaitingNextBatter) {
      throw new ApiError(409, "Select the next batter before scoring.");
    }

    const strikerId = pre.strikerId ?? inningsRow.currentStrikerId;
    const nonStrikerId = pre.nonStrikerId ?? inningsRow.currentNonStrikerId;
    const bowlerId = pre.bowlerId ?? inningsRow.currentBowlerId;
    if (!strikerId || !nonStrikerId || !bowlerId) {
      throw new ApiError(409, "Select the striker, non-striker and bowler before scoring.");
    }

    const lastDelivery = allDeliveryRows
      .filter((d) => !d.isVoided)
      .at(-1);
    const lastOverBowlerId =
      pre.lastOverBowlerId ?? lastDelivery?.bowlerId ?? null;

    const incomingBatterId = payload.wicket?.incomingBatterId ?? null;
    if (incomingBatterId) {
      if (!battingXI.includes(incomingBatterId)) {
        throw new ApiError(422, "The incoming batter must be in the batting XI.");
      }
      if ([strikerId, nonStrikerId].includes(incomingBatterId)) {
        throw new ApiError(422, "The incoming batter is already at the crease.");
      }
      const line = pre.batting.find((b) => b.playerId === incomingBatterId);
      if (line && ["out", "retired_hurt"].includes(line.status)) {
        throw new ApiError(422, "That batter is no longer available in this innings.");
      }
    }

    const deliveryInput: DeliveryInput = {
      strikerId,
      nonStrikerId,
      bowlerId,
      batterRuns: payload.batterRuns,
      boundaryRuns: payload.boundaryRuns,
      wideRuns: payload.wideRuns,
      noBallRuns: payload.noBallRuns,
      byeRuns: payload.byeRuns,
      legByeRuns: payload.legByeRuns,
      penaltyRuns: payload.penaltyRuns,
      wicket: payload.wicket
        ? {
            type: payload.wicket.type,
            dismissedPlayerId: payload.wicket.dismissedPlayerId,
            fielderId: payload.wicket.fielderId ?? null,
            incomingBatterId: payload.wicket.incomingBatterId ?? null,
            notes: payload.wicket.notes ?? null,
          }
        : null,
    };

    const validation = validateDelivery(deliveryInput, {
      rules: match.rules,
      battingPlayerIds: battingXI,
      bowlingPlayerIds: bowlingXI,
      freeHit: pre.freeHit,
      legalBallsBefore: pre.legalBalls,
      lastOverBowlerId,
      bowlingStats: pre.bowling.map((b) => ({
        playerId: b.playerId,
        legalBalls: b.legalBalls,
        wickets: b.wickets,
      })),
    });
    if (!validation.valid) {
      throw new ApiError(422, validation.errors.join(" "), validation.errors);
    }

    const totalRuns =
      deliveryInput.batterRuns +
      deliveryInput.wideRuns +
      deliveryInput.noBallRuns +
      deliveryInput.byeRuns +
      deliveryInput.legByeRuns +
      deliveryInput.penaltyRuns;
    const isRetirement =
      payload.wicket?.type === "retired_hurt" ||
      payload.wicket?.type === "retired_out";
    if (isRetirement && totalRuns > 0) {
      throw new ApiError(422, "A retirement is a between-deliveries event and cannot include runs.");
    }
    const countsAsBall = !isRetirement;
    const isLegal =
      countsAsBall && isLegalDelivery(deliveryInput, match.rules);

    // A new batter is required unless the innings ends on this delivery.
    if (payload.wicket && payload.wicket.type === "retired_hurt" && !incomingBatterId) {
      throw new ApiError(422, "Select the batter replacing the retired player.");
    }
    if (payload.wicket && payload.wicket.type !== "retired_hurt" && !incomingBatterId) {
      const available = pre.batting.filter(
        (b) => b.status !== "out" && b.status !== "retired_hurt",
      ).length;
      const effectiveMax = effectiveMaxWickets(
        match.rules,
        inningsRow.battingTeamId === match.homeTeamId ? "home" : "away",
        pre.battersAvailable,
      );
      const targetReached =
        inningsRow.targetRuns !== null && pre.runs + totalRuns >= inningsRow.targetRuns;
      if (pre.wickets + 1 < effectiveMax && !targetReached && available > 2) {
        throw new ApiError(422, "Select the incoming batter before recording the wicket.");
      }
    }

    const [maxRow] = await tx
      .select({ value: max(deliveries.sequence) })
      .from(deliveries)
      .where(eq(deliveries.inningsId, inningsRow.id));
    const sequence = (maxRow?.value ?? 0) + 1;

    const [created] = await tx
      .insert(deliveries)
      .values({
        matchId,
        inningsId: inningsRow.id,
        sequence,
        overNumber: Math.floor(pre.legalBalls / match.rules.ballsPerOver) + 1,
        ballInOver: (pre.legalBalls % match.rules.ballsPerOver) + 1,
        strikerId,
        nonStrikerId,
        bowlerId,
        batterRuns: deliveryInput.batterRuns,
        boundaryRuns: deliveryInput.boundaryRuns ?? 0,
        wideRuns: deliveryInput.wideRuns,
        noBallRuns: deliveryInput.noBallRuns,
        byeRuns: deliveryInput.byeRuns,
        legByeRuns: deliveryInput.legByeRuns,
        penaltyRuns: deliveryInput.penaltyRuns,
        totalRuns,
        isLegal,
        countsAsBall,
        isFreeHit: pre.freeHit,
        wicketType: payload.wicket?.type ?? null,
        dismissedPlayerId: payload.wicket?.dismissedPlayerId ?? null,
        fielderId: payload.wicket?.fielderId ?? null,
        incomingBatterId,
        wicketNotes: payload.wicket?.notes ?? null,
        idempotencyKey: payload.idempotencyKey,
        createdBy: user.id,
      })
      .returning();

    await audit(tx, {
      matchId,
      actorId: user.id,
      action: "delivery.create",
      entityType: "delivery",
      entityId: created?.id,
      after: {
        sequence,
        strikerId,
        nonStrikerId,
        bowlerId,
        batterRuns: deliveryInput.batterRuns,
        wideRuns: deliveryInput.wideRuns,
        noBallRuns: deliveryInput.noBallRuns,
        byeRuns: deliveryInput.byeRuns,
        legByeRuns: deliveryInput.legByeRuns,
        penaltyRuns: deliveryInput.penaltyRuns,
        totalRuns,
        wicket: payload.wicket
          ? {
              type: payload.wicket.type,
              dismissedPlayerId: payload.wicket.dismissedPlayerId,
            }
          : null,
      },
    });

    if (payload.wicket) {
      await tx.insert(matchEvents).values({
        matchId,
        inningsId: inningsRow.id,
        type: "wicket",
        message: `Wicket: ${payload.wicket.type.replaceAll("_", " ")}${payload.wicket.notes ? ` (${payload.wicket.notes})` : ""}`,
        payload: {
          sequence,
          type: payload.wicket.type,
          dismissedPlayerId: payload.wicket.dismissedPlayerId,
        },
        actorId: user.id,
      });
    }

    await rebuildMatch(tx, matchId, { actorId: user.id });
  });

  const state = await loadMatchState(matchId);
  if (!state) throw new ApiError(500, "Could not load match state.");
  return state;
}

async function latestStartedInnings(
  executor: Executor,
  matchId: string,
): Promise<typeof innings.$inferSelect> {
  const rows = await executor
    .select()
    .from(innings)
    .where(eq(innings.matchId, matchId))
    .orderBy(desc(innings.inningsNumber))
    .limit(1);
  if (!rows[0]) throw new ApiError(404, "This match has no innings yet.");
  return rows[0];
}

export async function undoDelivery(
  matchId: string,
  user: SessionUser,
  note?: string,
): Promise<MatchState> {
  await getMatchAccess(matchId, user, "write");
  await db.transaction(async (tx) => {
    const inningsRow = await latestStartedInnings(tx, matchId);
    const rows = await tx
      .select()
      .from(deliveries)
      .where(
        and(eq(deliveries.inningsId, inningsRow.id), eq(deliveries.isVoided, false)),
      )
      .orderBy(desc(deliveries.sequence))
      .limit(1);
    const delivery = rows[0];
    if (!delivery) throw new ApiError(409, "There is no delivery to undo.");
    await tx
      .update(deliveries)
      .set({
        isVoided: true,
        voidReason: note || "Undo last ball",
        updatedAt: new Date(),
      })
      .where(eq(deliveries.id, delivery.id));
    await audit(tx, {
      matchId,
      actorId: user.id,
      action: "delivery.undo",
      entityType: "delivery",
      entityId: delivery.id,
      reason: note || "Undo last ball",
      before: { ...delivery },
      after: { isVoided: true },
    });
    await tx.insert(matchEvents).values({
      matchId,
      inningsId: inningsRow.id,
      type: "undo",
      message: `Ball ${delivery.sequence} voided${note ? `: ${note}` : ""}`,
      actorId: user.id,
    });
    await rebuildMatch(tx, matchId, { actorId: user.id });
  });
  const state = await loadMatchState(matchId);
  if (!state) throw new ApiError(500, "Could not load match state.");
  return state;
}

export async function redoDelivery(
  matchId: string,
  user: SessionUser,
): Promise<MatchState> {
  await getMatchAccess(matchId, user, "write");
  await db.transaction(async (tx) => {
    const inningsRow = await latestStartedInnings(tx, matchId);
    const [maxRow] = await tx
      .select({ value: max(deliveries.sequence) })
      .from(deliveries)
      .where(eq(deliveries.inningsId, inningsRow.id));
    const sequence = maxRow?.value ?? 0;
    const rows = await tx
      .select()
      .from(deliveries)
      .where(eq(deliveries.inningsId, inningsRow.id))
      .orderBy(desc(deliveries.sequence))
      .limit(5);
    const delivery = rows.find((d) => d.sequence === sequence && d.isVoided);
    if (!delivery) {
      throw new ApiError(409, "Only the most recently voided ball can be restored.");
    }
    const activeWithHigher = await tx
      .select({ id: deliveries.id })
      .from(deliveries)
      .where(
        and(
          eq(deliveries.inningsId, inningsRow.id),
          eq(deliveries.isVoided, false),
          sql`${deliveries.sequence} > ${delivery.sequence}`,
        ),
      )
      .limit(1);
    if (activeWithHigher[0]) {
      throw new ApiError(409, "A later ball exists; redo is no longer safe.");
    }
    await tx
      .update(deliveries)
      .set({ isVoided: false, voidReason: null, updatedAt: new Date() })
      .where(eq(deliveries.id, delivery.id));
    await audit(tx, {
      matchId,
      actorId: user.id,
      action: "delivery.redo",
      entityType: "delivery",
      entityId: delivery.id,
      after: { isVoided: false },
    });
    await tx.insert(matchEvents).values({
      matchId,
      inningsId: inningsRow.id,
      type: "redo",
      message: `Ball ${delivery.sequence} restored`,
      actorId: user.id,
    });
    await rebuildMatch(tx, matchId, { actorId: user.id });
  });
  const state = await loadMatchState(matchId);
  if (!state) throw new ApiError(500, "Could not load match state.");
  return state;
}

export interface CorrectionPayload {
  batterRuns?: number;
  boundaryRuns?: number;
  wideRuns?: number;
  noBallRuns?: number;
  byeRuns?: number;
  legByeRuns?: number;
  penaltyRuns?: number;
  wicket?: RecordDeliveryPayload["wicket"];
  strikerId?: string;
  nonStrikerId?: string;
  bowlerId?: string;
  reason: string;
}

export async function correctDelivery(
  matchId: string,
  deliveryId: string,
  payload: CorrectionPayload,
  user: SessionUser,
): Promise<MatchState> {
  await getMatchAccess(matchId, user, "write");
  if (!payload.reason || payload.reason.trim().length < 5) {
    throw new ApiError(422, "A correction reason of at least 5 characters is required.");
  }

  await db.transaction(async (tx) => {
    const latest = await latestStartedInnings(tx, matchId);
    const rows = await tx
      .select()
      .from(deliveries)
      .where(and(eq(deliveries.id, deliveryId), eq(deliveries.matchId, matchId)))
      .limit(1);
    const existing = rows[0];
    if (!existing) throw new ApiError(404, "Delivery not found.");
    if (existing.inningsId !== latest.id) {
      throw new ApiError(409, "Only deliveries in the latest innings can be corrected.");
    }
    if (existing.isVoided) throw new ApiError(409, "A voided delivery cannot be corrected.");
    const matchRows = await tx
      .select()
      .from(matches)
      .where(eq(matches.id, matchId))
      .limit(1);
    const match = matchRows[0]!;
    const playerRows = await tx
      .select()
      .from(matchPlayers)
      .where(eq(matchPlayers.matchId, matchId));
    const battingXI = playingXi(playerRows, latest.battingTeamId);
    const bowlingXI = playingXi(playerRows, latest.bowlingTeamId);
    const allRows = await tx
      .select()
      .from(deliveries)
      .where(eq(deliveries.inningsId, latest.id))
      .orderBy(asc(deliveries.sequence));

    const strikerId = payload.strikerId ?? existing.strikerId;
    const nonStrikerId = payload.nonStrikerId ?? existing.nonStrikerId;
    const bowlerId = payload.bowlerId ?? existing.bowlerId;
    if (!battingXI.includes(strikerId) || !battingXI.includes(nonStrikerId)) {
      throw new ApiError(422, "The striker and non-striker must be in the batting XI.");
    }
    if (strikerId === nonStrikerId) {
      throw new ApiError(422, "Striker and non-striker must be different.");
    }
    if (!bowlingXI.includes(bowlerId)) {
      throw new ApiError(422, "The bowler must be in the bowling XI.");
    }

    const prior = computeInnings({
      rules: match.rules,
      maxWickets: sideMaxWickets(match.rules, latest.battingTeamId, match.homeTeamId),
      battingPlayerIds: battingXI,
      bowlingPlayerIds: bowlingXI,
      deliveries: allRows
        .filter((d) => !d.isVoided && d.sequence < existing.sequence)
        .map(toEngineDelivery),
      target: latest.targetRuns,
    });

    const wicket = payload.wicket === undefined
      ? existing.wicketType
        ? {
            type: existing.wicketType,
            dismissedPlayerId: existing.dismissedPlayerId ?? "",
            fielderId: existing.fielderId,
            incomingBatterId: existing.incomingBatterId,
            notes: existing.wicketNotes,
          }
        : null
      : payload.wicket
        ? {
            type: payload.wicket.type,
            dismissedPlayerId: payload.wicket.dismissedPlayerId,
            fielderId: payload.wicket.fielderId ?? null,
            incomingBatterId: payload.wicket.incomingBatterId ?? null,
            notes: payload.wicket.notes ?? null,
          }
        : null;

    if (wicket && !wicket.incomingBatterId && wicket.type !== "retired_hurt") {
      const effectiveMax = effectiveMaxWickets(
        match.rules,
        latest.battingTeamId === match.homeTeamId ? "home" : "away",
        prior.battersAvailable,
      );
      if (prior.wickets + 1 < effectiveMax) {
        throw new ApiError(422, "Select the incoming batter for this correction.");
      }
    }

    const input: DeliveryInput = {
      strikerId,
      nonStrikerId,
      bowlerId,
      batterRuns: payload.batterRuns ?? existing.batterRuns,
      boundaryRuns: payload.boundaryRuns ?? existing.boundaryRuns,
      wideRuns: payload.wideRuns ?? existing.wideRuns,
      noBallRuns: payload.noBallRuns ?? existing.noBallRuns,
      byeRuns: payload.byeRuns ?? existing.byeRuns,
      legByeRuns: payload.legByeRuns ?? existing.legByeRuns,
      penaltyRuns: payload.penaltyRuns ?? existing.penaltyRuns,
      wicket,
    };
    const validation = validateDelivery(input, {
      rules: match.rules,
      battingPlayerIds: battingXI,
      bowlingPlayerIds: bowlingXI,
      freeHit: prior.freeHit,
      legalBallsBefore: prior.legalBalls,
      lastOverBowlerId:
        prior.legalBalls > 0 && prior.legalBalls % match.rules.ballsPerOver === 0
          ? allRows.filter((d) => !d.isVoided && d.sequence < existing.sequence).at(-1)?.bowlerId ?? null
          : null,
      bowlingStats: prior.bowling.map((b) => ({
        playerId: b.playerId,
        legalBalls: b.legalBalls,
        wickets: b.wickets,
      })),
    });
    if (!validation.valid) {
      throw new ApiError(422, validation.errors.join(" "), validation.errors);
    }

    const total =
      input.batterRuns + input.wideRuns + input.noBallRuns + input.byeRuns + input.legByeRuns + input.penaltyRuns;
    const isRetirement =
      wicket?.type === "retired_hurt" || wicket?.type === "retired_out";
    if (isRetirement && total > 0) {
      throw new ApiError(422, "A retirement is a between-deliveries event and cannot include runs.");
    }
    const countsAsBall = !isRetirement;
    const isLegal = countsAsBall && input.wideRuns === 0 && input.noBallRuns === 0;

    await tx
      .update(deliveries)
      .set({
        strikerId,
        nonStrikerId,
        bowlerId,
        batterRuns: input.batterRuns,
        boundaryRuns: input.boundaryRuns ?? 0,
        wideRuns: input.wideRuns,
        noBallRuns: input.noBallRuns,
        byeRuns: input.byeRuns,
        legByeRuns: input.legByeRuns,
        penaltyRuns: input.penaltyRuns,
        totalRuns: total,
        isLegal,
        countsAsBall,
        wicketType: wicket?.type ?? null,
        dismissedPlayerId: wicket?.dismissedPlayerId ?? null,
        fielderId: wicket?.fielderId ?? null,
        incomingBatterId: wicket?.incomingBatterId ?? null,
        wicketNotes: wicket?.notes ?? null,
        updatedAt: new Date(),
      })
      .where(eq(deliveries.id, existing.id));

    await audit(tx, {
      matchId,
      actorId: user.id,
      action: "delivery.correct",
      entityType: "delivery",
      entityId: existing.id,
      reason: payload.reason,
      before: { ...existing },
      after: { ...input, totalRuns: total, isLegal },
    });
    await tx.insert(matchEvents).values({
      matchId,
      inningsId: latest.id,
      type: "correction",
      message: `Ball ${existing.sequence} corrected: ${payload.reason}`,
      actorId: user.id,
    });
    await rebuildMatch(tx, matchId, { actorId: user.id });
  });

  const state = await loadMatchState(matchId);
  if (!state) throw new ApiError(500, "Could not load match state.");
  return state;
}

export interface PlayerChangePayload {
  strikerId?: string;
  nonStrikerId?: string;
  bowlerId?: string;
  reason?: string;
}

export async function changePlayers(
  matchId: string,
  payload: PlayerChangePayload,
  user: SessionUser,
): Promise<MatchState> {
  await getMatchAccess(matchId, user, "write");
  await db.transaction(async (tx) => {
    const { match, inningsRow } = await requireActiveInnings(tx, matchId);
    const playerRows = await tx
      .select()
      .from(matchPlayers)
      .where(eq(matchPlayers.matchId, matchId));
    const battingXI = playingXi(playerRows, inningsRow.battingTeamId);
    const bowlingXI = playingXi(playerRows, inningsRow.bowlingTeamId);
    const deliveryRows = await tx
      .select()
      .from(deliveries)
      .where(eq(deliveries.inningsId, inningsRow.id))
      .orderBy(asc(deliveries.sequence));
    const changeEvents = await tx
      .select()
      .from(matchEvents)
      .where(
        and(
          eq(matchEvents.inningsId, inningsRow.id),
          eq(matchEvents.type, "player_change"),
        ),
      )
      .orderBy(desc(matchEvents.createdAt))
      .limit(20);
    const endsOverridden = inningsWithEndsOverride(
      changeEvents,
      deliveryRows,
    ).has(inningsRow.id);
    const pre = computeInnings({
      rules: match.rules,
      maxWickets: sideMaxWickets(match.rules, inningsRow.battingTeamId, match.homeTeamId),
      battingPlayerIds: battingXI,
      bowlingPlayerIds: bowlingXI,
      deliveries: deliveryRows.filter((d) => !d.isVoided).map(toEngineDelivery),
      target: inningsRow.targetRuns,
      strikerId: inningsRow.currentStrikerId,
      nonStrikerId: inningsRow.currentNonStrikerId,
      bowlerId: inningsRow.currentBowlerId,
      honorPersistedEnds: true,
      persistedEndsAuthoritative: endsOverridden,
    });

    // Default to the ends currently in effect (including an active manual
    // override), not the raw row, so a bowler-only change preserves them.
    const derivedStriker =
      pre.strikerId ?? inningsRow.currentStrikerId;
    const derivedNonStriker =
      pre.nonStrikerId ?? inningsRow.currentNonStrikerId;
    const nextStriker = payload.strikerId ?? derivedStriker;
    const nextNonStriker = payload.nonStrikerId ?? derivedNonStriker;
    const nextBowler = payload.bowlerId ?? inningsRow.currentBowlerId;
    if (!nextStriker || !nextNonStriker) {
      throw new ApiError(422, "Two batters must be at the crease.");
    }
    if (!battingXI.includes(nextStriker) || !battingXI.includes(nextNonStriker)) {
      throw new ApiError(422, "Both batters must be in the batting XI.");
    }
    if (nextStriker === nextNonStriker) {
      throw new ApiError(422, "Striker and non-striker must be different.");
    }
    for (const id of [nextStriker, nextNonStriker]) {
      const line = pre.batting.find((b) => b.playerId === id);
      if (line && ["out", "retired_hurt"].includes(line.status)) {
        throw new ApiError(422, "A dismissed or retired batter cannot return to the crease.");
      }
    }
    if (payload.bowlerId) {
      if (!bowlingXI.includes(payload.bowlerId)) {
        throw new ApiError(422, "The bowler must be in the bowling XI.");
      }
      const quota = match.rules.maxOversPerBowler;
      const quotaLine = pre.bowling.find((b) => b.playerId === payload.bowlerId);
      if (
        quota !== null &&
        quotaLine &&
        quotaLine.legalBalls >= quota * match.rules.ballsPerOver
      ) {
        throw new ApiError(
          422,
          `The bowler has reached the ${quota}-over quota.`,
        );
      }

      const atOverBoundary = pre.overComplete || pre.legalBalls === 0;
      if (atOverBoundary) {
        const lastBowler =
          pre.lastOverBowlerId ??
          pre.scoredDeliveries.at(-1)?.delivery.bowlerId ??
          null;
        if (
          !match.rules.allowConsecutiveOvers &&
          lastBowler &&
          lastBowler === payload.bowlerId
        ) {
          throw new ApiError(422, "A bowler cannot bowl consecutive overs.");
        }
      } else {
        const currentBowler = pre.bowlerId ?? inningsRow.currentBowlerId;
        if (payload.bowlerId === currentBowler) {
          throw new ApiError(422, "That bowler is already bowling.");
        }
        if (!payload.reason || payload.reason.trim().length < 5) {
          throw new ApiError(
            422,
            "A mid-over bowler change requires a reason (injury or replacement).",
          );
        }
      }
    }

    await tx
      .update(innings)
      .set({
        currentStrikerId: nextStriker,
        currentNonStrikerId: nextNonStriker,
        currentBowlerId: nextBowler,
        updatedAt: new Date(),
      })
      .where(eq(innings.id, inningsRow.id));

    await tx
      .update(matches)
      .set({ revision: match.revision + 1, updatedAt: new Date() })
      .where(eq(matches.id, matchId));

    await audit(tx, {
      matchId,
      actorId: user.id,
      action: "players.change",
      entityType: "innings",
      entityId: inningsRow.id,
      reason: payload.reason ?? null,
      before: {
        strikerId: inningsRow.currentStrikerId,
        nonStrikerId: inningsRow.currentNonStrikerId,
        bowlerId: inningsRow.currentBowlerId,
      },
      after: {
        strikerId: nextStriker,
        nonStrikerId: nextNonStriker,
        bowlerId: nextBowler,
      },
    });
    await tx.insert(matchEvents).values({
      matchId,
      inningsId: inningsRow.id,
      type: "player_change",
      message: payload.bowlerId
        ? `Bowler changed${payload.reason ? `: ${payload.reason}` : ""}`
        : "Batting ends changed",
      payload: {
        strikerId: nextStriker,
        nonStrikerId: nextNonStriker,
        bowlerId: nextBowler,
        // Signals that the persisted ends must win over the delivery log for
        // the next ball (until a newer delivery is recorded).
        changedEnds:
          nextStriker !== derivedStriker ||
          nextNonStriker !== derivedNonStriker,
      },
      actorId: user.id,
    });
  });
  const state = await loadMatchState(matchId);
  if (!state) throw new ApiError(500, "Could not load match state.");
  return state;
}

export async function endInnings(
  matchId: string,
  payload: { reason: "declaration" | "forfeiture" | "manual"; note?: string },
  user: SessionUser,
): Promise<MatchState> {
  await getMatchAccess(matchId, user, "write");
  await db.transaction(async (tx) => {
    const { match, inningsRow } = await requireActiveInnings(tx, matchId);
    if (payload.reason === "declaration") {
      if (!match.rules.declarationEnabled) {
        throw new ApiError(422, "Declarations are disabled for this match.");
      }
      await tx
        .update(innings)
        .set({ isDeclared: true, updatedAt: new Date() })
        .where(eq(innings.id, inningsRow.id));
    } else if (payload.reason === "forfeiture") {
      await tx
        .update(innings)
        .set({ isForfeited: true, updatedAt: new Date() })
        .where(eq(innings.id, inningsRow.id));
    } else {
      await tx
        .update(innings)
        .set({
          status: "completed",
          completionReason: "match_ended" as InningsCompletionReason,
          completedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(innings.id, inningsRow.id));
    }
    await audit(tx, {
      matchId,
      actorId: user.id,
      action: `innings.${payload.reason}`,
      entityType: "innings",
      entityId: inningsRow.id,
      reason: payload.note ?? payload.reason,
      before: { status: inningsRow.status },
      after: { reason: payload.reason, note: payload.note ?? null },
    });
    await tx.insert(matchEvents).values({
      matchId,
      inningsId: inningsRow.id,
      type:
        payload.reason === "declaration"
          ? "declaration"
          : payload.reason === "forfeiture"
            ? "forfeiture"
            : "innings_ended",
      message:
        payload.reason === "declaration"
          ? `Innings ${inningsRow.inningsNumber} declared`
          : payload.reason === "forfeiture"
            ? `Innings ${inningsRow.inningsNumber} forfeited`
            : `Innings ${inningsRow.inningsNumber} ended${payload.note ? `: ${payload.note}` : ""}`,
      actorId: user.id,
    });
    await rebuildMatch(tx, matchId, { actorId: user.id });
  });
  const state = await loadMatchState(matchId);
  if (!state) throw new ApiError(500, "Could not load match state.");
  return state;
}

export async function setFollowOn(
  matchId: string,
  enforce: boolean,
  user: SessionUser,
): Promise<MatchState> {
  await getMatchAccess(matchId, user, "write");
  await db.transaction(async (tx) => {
    const [match] = await tx
      .select()
      .from(matches)
      .where(eq(matches.id, matchId))
      .limit(1);
    if (!match) throw new ApiError(404, "Match not found.");
    const inningsRows = await tx
      .select()
      .from(innings)
      .where(eq(innings.matchId, matchId))
      .orderBy(asc(innings.inningsNumber));
    if (inningsRows.some((i) => i.inningsNumber >= 3)) {
      throw new ApiError(409, "The follow-on decision is closed once the third innings starts.");
    }
    const playerRows = await tx
      .select()
      .from(matchPlayers)
      .where(eq(matchPlayers.matchId, matchId));
    const deliveryRows = await tx
      .select()
      .from(deliveries)
      .where(eq(deliveries.matchId, matchId));
    const computed = computeAllInnings(match, playerRows, inningsRows, deliveryRows);
    const summaries: MatchInningsSummary[] = computed.map(({ row, computation }) => ({
      inningsNumber: row.inningsNumber,
      battingTeamId: row.battingTeamId,
      bowlingTeamId: row.bowlingTeamId,
      runs: computation.runs,
      wickets: computation.wickets,
      legalBalls: computation.legalBalls,
      isComplete: computation.isComplete,
      completionReason: computation.completionReason,
      target: row.targetRuns,
      isDeclared: row.isDeclared,
      isForfeited: row.isForfeited,
      battersAvailable: computation.battersAvailable,
    }));
    const eligibility = followOnEligibility(summaries, match.rules);
    if (enforce && !eligibility.eligible) {
      throw new ApiError(422, eligibility.reason || "Follow-on is not available.");
    }
    await tx
      .update(matches)
      .set({ followOnEnforced: enforce, updatedAt: new Date() })
      .where(eq(matches.id, matchId));
    await audit(tx, {
      matchId,
      actorId: user.id,
      action: "match.follow_on",
      entityType: "match",
      entityId: matchId,
      before: { followOnEnforced: match.followOnEnforced },
      after: { followOnEnforced: enforce, lead: eligibility.lead },
    });
    await tx.insert(matchEvents).values({
      matchId,
      type: "follow_on",
      message: enforce
        ? `Follow-on enforced (${eligibility.lead}-run lead)`
        : "Follow-on declined",
      actorId: user.id,
    });
  });
  const state = await loadMatchState(matchId);
  if (!state) throw new ApiError(500, "Could not load match state.");
  return state;
}

export async function setManualResult(
  matchId: string,
  payload: {
    type: "draw" | "abandoned" | "tie" | "win";
    winnerTeamId?: string;
    note: string;
  },
  user: SessionUser,
): Promise<MatchState> {
  await getMatchAccess(matchId, user, "write");
  await db.transaction(async (tx) => {
    const [match] = await tx
      .select()
      .from(matches)
      .where(eq(matches.id, matchId))
      .limit(1);
    if (!match) throw new ApiError(404, "Match not found.");
    if (match.status === "archived") throw new ApiError(409, "Archived matches cannot change.");
    if (payload.type === "win" && !payload.winnerTeamId) {
      throw new ApiError(422, "Select the winning team.");
    }
    if (
      payload.type === "win" &&
      ![match.homeTeamId, match.awayTeamId].includes(payload.winnerTeamId!)
    ) {
      throw new ApiError(422, "The winner must be one of the two teams.");
    }
    const teamRows = await tx
      .select()
      .from(matchTeams)
      .where(eq(matchTeams.matchId, matchId));
    const winnerName = teamRows.find((t) => t.teamId === payload.winnerTeamId)?.name;
    const resultText =
      payload.type === "win"
        ? `${winnerName ?? "Team"} won — ${payload.note}`
        : payload.type === "tie"
          ? `Match tied — ${payload.note}`
          : payload.type === "draw"
            ? `Match drawn — ${payload.note}`
            : `Match abandoned — ${payload.note}`;

    await tx
      .update(matches)
      .set({
        status: payload.type === "abandoned" ? "abandoned" : "completed",
        resultType: payload.type,
        resultText,
        winnerTeamId: payload.type === "win" ? payload.winnerTeamId : null,
        resultRecordedBy: user.id,
        completedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(matches.id, matchId));

    await audit(tx, {
      matchId,
      actorId: user.id,
      action: "match.manual_result",
      entityType: "match",
      entityId: matchId,
      reason: payload.note,
      before: { resultType: match.resultType, resultText: match.resultText },
      after: { ...payload, resultText },
    });
    await tx.insert(matchEvents).values({
      matchId,
      type: "result",
      message: resultText,
      actorId: user.id,
    });
  });
  const state = await loadMatchState(matchId);
  if (!state) throw new ApiError(500, "Could not load match state.");
  return state;
}

export async function setPaused(
  matchId: string,
  paused: boolean,
  user: SessionUser,
): Promise<MatchState> {
  await getMatchAccess(matchId, user, "write");
  await db.transaction(async (tx) => {
    const [match] = await tx
      .select()
      .from(matches)
      .where(eq(matches.id, matchId))
      .limit(1);
    if (!match) throw new ApiError(404, "Match not found.");
    if (!["live", "paused"].includes(match.status)) {
      throw new ApiError(409, "Only a live match can be paused or resumed.");
    }
    await tx
      .update(matches)
      .set({ status: paused ? "paused" : "live", updatedAt: new Date() })
      .where(eq(matches.id, matchId));
    await tx.insert(matchEvents).values({
      matchId,
      type: paused ? "pause" : "resume",
      message: paused ? "Match paused" : "Match resumed",
      actorId: user.id,
    });
  });
  const state = await loadMatchState(matchId);
  if (!state) throw new ApiError(500, "Could not load match state.");
  return state;
}

export async function archiveMatch(
  matchId: string,
  archived: boolean,
  user: SessionUser,
): Promise<void> {
  const { match } = await getMatchAccess(matchId, user, "write");
  if (match.status === "live" || match.status === "paused" || match.status === "innings_break") {
    throw new ApiError(409, "Finish the match before archiving it.");
  }
  await db
    .update(matches)
    .set({
      status: archived ? "archived" : match.startedAt ? "completed" : "draft",
      archivedAt: archived ? new Date() : null,
      updatedAt: new Date(),
    })
    .where(eq(matches.id, matchId));
}

export async function deleteMatch(matchId: string, user: SessionUser): Promise<void> {
  const access = await getMatchAccess(matchId, user, "write");
  void access;
  await db.delete(matches).where(eq(matches.id, matchId));
}

export interface MatchInfoUpdate {
  title?: string;
  tournamentName?: string | null;
  matchDate?: string;
  startTime?: string | null;
  venue?: string;
  notes?: string | null;
  customRules?: string | null;
  homeTeamName?: string;
  homeTeamShortName?: string;
  awayTeamName?: string;
  awayTeamShortName?: string;
  homePlayerIds?: string[];
  awayPlayerIds?: string[];
  rules?: CricketRules;
  reason?: string;
}

export async function updateMatchInfo(
  matchId: string,
  payload: MatchInfoUpdate,
  user: SessionUser,
): Promise<MatchState> {
  await getMatchAccess(matchId, user, "write");
  await db.transaction(async (tx) => {
    const [match] = await tx
      .select()
      .from(matches)
      .where(eq(matches.id, matchId))
      .limit(1);
    if (!match) throw new ApiError(404, "Match not found.");
    const started = Boolean(match.startedAt);
    if (started && (payload.rules || payload.homePlayerIds || payload.awayPlayerIds)) {
      throw new ApiError(
        422,
        "Rules and squads can only be changed before the match starts.",
      );
    }
    let nextRules = match.rules;
    if (payload.rules) {
      const xiRows = await tx
        .select({
          teamId: matchPlayers.teamId,
          isSubstitute: matchPlayers.isSubstitute,
        })
        .from(matchPlayers)
        .where(eq(matchPlayers.matchId, matchId));
      const homeCount =
        payload.homePlayerIds?.length ??
        xiRows.filter((r) => r.teamId === match.homeTeamId && !r.isSubstitute).length;
      const awayCount =
        payload.awayPlayerIds?.length ??
        xiRows.filter((r) => r.teamId === match.awayTeamId && !r.isSubstitute).length;
      const normalized = normalizeRules(match.format as MatchFormat, payload.rules);
      const check = validateRulesForLineups(normalized, homeCount, awayCount);
      if (!check.valid) {
        throw new ApiError(422, "Match rules are invalid.", check.errors);
      }
      nextRules = normalized;
    }

    const [homeTeamRow, awayTeamRow] = await Promise.all([
      tx
        .select()
        .from(matchTeams)
        .where(and(eq(matchTeams.matchId, matchId), eq(matchTeams.side, "home")))
        .limit(1)
        .then((r) => r[0]),
      tx
        .select()
        .from(matchTeams)
        .where(and(eq(matchTeams.matchId, matchId), eq(matchTeams.side, "away")))
        .limit(1)
        .then((r) => r[0]),
    ]);
    if (!homeTeamRow || !awayTeamRow) throw new ApiError(500, "Match teams are missing.");

    if (payload.homeTeamName || payload.homeTeamShortName) {
      await tx
        .update(matchTeams)
        .set({
          ...(payload.homeTeamName ? { name: payload.homeTeamName } : {}),
          ...(payload.homeTeamShortName
            ? { shortName: payload.homeTeamShortName.toUpperCase() }
            : {}),
        })
        .where(eq(matchTeams.id, homeTeamRow.id));
    }
    if (payload.awayTeamName || payload.awayTeamShortName) {
      await tx
        .update(matchTeams)
        .set({
          ...(payload.awayTeamName ? { name: payload.awayTeamName } : {}),
          ...(payload.awayTeamShortName
            ? { shortName: payload.awayTeamShortName.toUpperCase() }
            : {}),
        })
        .where(eq(matchTeams.id, awayTeamRow.id));
    }

    const replaceSquad = async (
      playerIds: string[],
      teamId: string,
    ) => {
      if (new Set(playerIds).size !== playerIds.length) {
        throw new ApiError(422, "A squad cannot contain the same player twice.");
      }
      if (playerIds.length < 2) {
        throw new ApiError(422, "Each team needs at least two players.");
      }
      const rows = await tx
        .select()
        .from(players)
        .where(inArray(players.id, playerIds));
      if (rows.length !== playerIds.length) {
        throw new ApiError(422, "One or more selected players no longer exist.");
      }
      for (const player of rows) {
        if (player.createdBy !== user.id) {
          throw new ApiError(422, "One or more selected players are not in your workspace.");
        }
        if (player.teamId !== teamId) {
          throw new ApiError(422, `${player.fullName} does not belong to this team.`);
        }
      }
      const existingSubs = await tx
        .select()
        .from(matchPlayers)
        .where(
          and(
            eq(matchPlayers.matchId, matchId),
            eq(matchPlayers.teamId, teamId),
            eq(matchPlayers.isSubstitute, true),
          ),
        );
      await tx
        .delete(matchPlayers)
        .where(
          and(
            eq(matchPlayers.matchId, matchId),
            eq(matchPlayers.teamId, teamId),
            eq(matchPlayers.isSubstitute, false),
          ),
        );
      const map = new Map(rows.map((p) => [p.id, p]));
      const values = playerIds.map((id, index) => {
        const player = map.get(id)!;
        return {
          matchId,
          teamId,
          playerId: id,
          name: player.fullName,
          photoUrl: player.photoUrl,
          jerseyNumber: player.jerseyNumber,
          role: player.role,
          battingStyle: player.battingStyle,
          bowlingStyle: player.bowlingStyle,
          battingOrder: index + 1,
          isCaptain: player.isCaptain,
          isWicketkeeper: player.isWicketkeeper,
          isPlayingXI: true,
          isSubstitute: false,
          isActive: true,
        };
      });
      await tx.insert(matchPlayers).values([
        ...values,
        ...existingSubs.map((sub) => ({
          matchId: sub.matchId,
          teamId: sub.teamId,
          playerId: sub.playerId,
          name: sub.name,
          photoUrl: sub.photoUrl,
          jerseyNumber: sub.jerseyNumber,
          role: sub.role,
          battingStyle: sub.battingStyle,
          bowlingStyle: sub.bowlingStyle,
          battingOrder: 0,
          isCaptain: sub.isCaptain,
          isWicketkeeper: sub.isWicketkeeper,
          isPlayingXI: false,
          isSubstitute: true,
          isActive: true,
        })),
      ]);
    };

    if (payload.homePlayerIds) {
      if (payload.homePlayerIds.length > 15) {
        throw new ApiError(422, "A squad cannot exceed 15 players.");
      }
      await replaceSquad(payload.homePlayerIds, homeTeamRow.teamId);
    }
    if (payload.awayPlayerIds) {
      if (payload.awayPlayerIds.length > 15) {
        throw new ApiError(422, "A squad cannot exceed 15 players.");
      }
      await replaceSquad(payload.awayPlayerIds, awayTeamRow.teamId);
    }

    await tx
      .update(matches)
      .set({
        ...(payload.title !== undefined ? { title: payload.title } : {}),
        ...(payload.tournamentName !== undefined
          ? { tournamentName: payload.tournamentName || null }
          : {}),
        ...(payload.matchDate !== undefined ? { matchDate: payload.matchDate } : {}),
        ...(payload.startTime !== undefined
          ? { startTime: payload.startTime || null }
          : {}),
        ...(payload.venue !== undefined ? { venue: payload.venue } : {}),
        ...(payload.notes !== undefined ? { notes: payload.notes || null } : {}),
        ...(payload.customRules !== undefined
          ? { customRules: payload.customRules || null }
          : {}),
        ...(payload.rules
          ? {
              rules: nextRules,
              totalInnings: nextRules.totalInnings,
              inningsPerTeam: nextRules.inningsPerTeam,
              oversPerInnings: nextRules.oversPerInnings,
              ballsPerOver: nextRules.ballsPerOver,
              maxWickets: nextRules.maxWickets,
              maxDays: nextRules.maxDays,
            }
          : {}),
        updatedAt: new Date(),
      })
      .where(eq(matches.id, matchId));

    await audit(tx, {
      matchId,
      actorId: user.id,
      action: "match.update",
      entityType: "match",
      entityId: matchId,
      reason: payload.reason ?? null,
      before: {
        title: match.title,
        venue: match.venue,
        matchDate: match.matchDate,
        rules: match.rules,
      },
      after: payload as unknown as Record<string, unknown>,
    });
  });
  const state = await loadMatchState(matchId);
  if (!state) throw new ApiError(500, "Could not load match state.");
  return state;
}

export async function addMatchPlayer(
  matchId: string,
  payload: { playerId: string; teamId: string; reason?: string; isXI?: boolean },
  user: SessionUser,
): Promise<MatchState> {
  const { match } = await getMatchAccess(matchId, user, "write");
  await db.transaction(async (tx) => {
    const teamRows = await tx
      .select()
      .from(matchTeams)
      .where(
        and(eq(matchTeams.matchId, matchId), eq(matchTeams.teamId, payload.teamId)),
      )
      .limit(1);
    if (!teamRows[0]) throw new ApiError(422, "That team is not part of this match.");
    const playerRows = await tx
      .select()
      .from(players)
      .where(eq(players.id, payload.playerId))
      .limit(1);
    const player = playerRows[0];
    if (!player) throw new ApiError(404, "Player not found.");
    if (player.createdBy !== user.id) {
      throw new ApiError(404, "Player not found.");
    }
    if (player.teamId !== payload.teamId) {
      throw new ApiError(422, "That player does not belong to this team.");
    }
    const existing = await tx
      .select({ id: matchPlayers.id })
      .from(matchPlayers)
      .where(
        and(
          eq(matchPlayers.matchId, matchId),
          eq(matchPlayers.playerId, payload.playerId),
        ),
      )
      .limit(1);
    if (existing[0]) throw new ApiError(409, "That player is already in the match squad.");
    const isXI = payload.isXI ?? Boolean(match.startedAt);
    await tx.insert(matchPlayers).values({
      matchId,
      teamId: payload.teamId,
      playerId: player.id,
      name: player.fullName,
      photoUrl: player.photoUrl,
      jerseyNumber: player.jerseyNumber,
      role: player.role,
      battingStyle: player.battingStyle,
      bowlingStyle: player.bowlingStyle,
      battingOrder: 0,
      isCaptain: player.isCaptain,
      isWicketkeeper: player.isWicketkeeper,
      isPlayingXI: isXI,
      isSubstitute: !isXI,
      isActive: true,
    });
    await audit(tx, {
      matchId,
      actorId: user.id,
      action: "squad.add_player",
      entityType: "match_player",
      entityId: player.id,
      reason: payload.reason ?? null,
      after: { playerId: player.id, teamId: payload.teamId, isXI },
    });
    await tx.insert(matchEvents).values({
      matchId,
      type: "player_change",
      message: `${player.fullName} added to the match squad${payload.reason ? `: ${payload.reason}` : ""}`,
      actorId: user.id,
    });
  });
  const state = await loadMatchState(matchId);
  if (!state) throw new ApiError(500, "Could not load match state.");
  return state;
}

export async function editMatchPlayer(
  matchId: string,
  playerId: string,
  payload: { name?: string; jerseyNumber?: string | null; photoUrl?: string | null; reason?: string },
  user: SessionUser,
): Promise<MatchState> {
  await getMatchAccess(matchId, user, "write");
  await db.transaction(async (tx) => {
    const rows = await tx
      .select()
      .from(matchPlayers)
      .where(
        and(
          eq(matchPlayers.matchId, matchId),
          eq(matchPlayers.playerId, playerId),
        ),
      )
      .limit(1);
    const existing = rows[0];
    if (!existing) throw new ApiError(404, "Player is not in this match.");
    await tx
      .update(matchPlayers)
      .set({
        ...(payload.name !== undefined ? { name: payload.name } : {}),
        ...(payload.jerseyNumber !== undefined
          ? { jerseyNumber: payload.jerseyNumber || null }
          : {}),
        ...(payload.photoUrl !== undefined
          ? { photoUrl: payload.photoUrl || null }
          : {}),
      })
      .where(eq(matchPlayers.id, existing.id));
    await audit(tx, {
      matchId,
      actorId: user.id,
      action: "squad.edit_player",
      entityType: "match_player",
      entityId: existing.id,
      reason: payload.reason ?? null,
      before: {
        name: existing.name,
        jerseyNumber: existing.jerseyNumber,
        photoUrl: existing.photoUrl,
      },
      after: payload as unknown as Record<string, unknown>,
    });
  });
  const state = await loadMatchState(matchId);
  if (!state) throw new ApiError(500, "Could not load match state.");
  return state;
}


export async function reopenMatch(matchId: string, user: SessionUser): Promise<MatchState> {
  if (user.role !== "admin") {
    throw new ApiError(403, "Only an administrator can reopen a finished match.");
  }
  await db.transaction(async (tx) => {
    const [match] = await tx
      .select()
      .from(matches)
      .where(eq(matches.id, matchId))
      .limit(1);
    if (!match) throw new ApiError(404, "Match not found.");
    await tx
      .update(matches)
      .set({
        resultType: "none",
        resultText: null,
        winnerTeamId: null,
        resultRecordedBy: null,
        completedAt: null,
        status: "live",
        updatedAt: new Date(),
      })
      .where(eq(matches.id, matchId));
    await tx.insert(matchEvents).values({
      matchId,
      type: "correction",
      message: "Match reopened by an administrator",
      actorId: user.id,
    });
    await tx.insert(auditLogs).values({
      matchId,
      actorId: user.id,
      action: "match.reopen",
      entityType: "match",
      entityId: matchId,
      reason: "Administrator reopened the match",
      before: { resultType: match.resultType, resultText: match.resultText },
      after: { resultType: "none" },
    });
  });
  const state = await loadMatchState(matchId);
  if (!state) throw new ApiError(500, "Could not load match state.");
  return state;
}

export function normalizedRules(
  format: MatchFormat,
  overrides: Partial<CricketRules>,
): CricketRules {
  return normalizeRules(format, overrides);
}
