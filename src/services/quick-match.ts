import { inArray } from "drizzle-orm";
import { ApiError } from "@/lib/api";
import { db } from "@/lib/db";
import { matches, players, teams } from "@/lib/db/schema";
import type { SessionUser } from "@/lib/auth/session";
import {
  maxWicketsForLineup,
  normalizeRules,
  presetFor,
  validateRulesForLineups,
  type CricketRules,
  type MatchFormat,
} from "@/cricket-engine";
import { createMatch, startMatch } from "./match-service";

export interface QuickMatchInput {
  home: { name: string; players: string[] };
  away: { name: string; players: string[] };
  title?: string;
  format: MatchFormat;
  matchDate: string;
  venue?: string;
  oversPerInnings: number | null;
  inningsPerTeam: number;
  /** Rule overrides from the Custom builder. Presets ignore these. */
  custom?: Partial<CricketRules>;
  tossWinner: "home" | "away";
  tossDecision: "bat" | "field";
}

function shortNameFor(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const initials = words.map((word) => word[0]).join("").toUpperCase();
  const base =
    words.length >= 2 && initials.length >= 2
      ? initials
      : (words[0] ?? "XI").slice(0, 4).toUpperCase();
  return base.slice(0, 8).padEnd(2, "X");
}

/**
 * Creates both teams, every player, the match and the first innings in a
 * single flow. If any later step fails the rows created by this request are
 * removed so the account is not left with orphaned teams or players.
 */
export async function createAndStartQuickMatch(
  input: QuickMatchInput,
  user: SessionUser,
): Promise<{ matchId: string; shareCode: string }> {
  const custom = input.format === "CUSTOM" ? (input.custom ?? {}) : {};
  const homeCap = maxWicketsForLineup(input.home.players.length);
  const awayCap = maxWicketsForLineup(input.away.players.length);

  // Standard formats keep their preset behaviour. Custom takes every explicit
  // override and only falls back to the preset when a value is absent.
  const overrides: Partial<CricketRules> = input.format === "CUSTOM"
    ? {
        ...custom,
        oversPerInnings:
          custom.oversPerInnings !== undefined
            ? custom.oversPerInnings
            : input.oversPerInnings,
        totalInnings:
          custom.totalInnings ??
          custom.inningsOrder?.length ??
          input.inningsPerTeam * 2,
        maxWickets: custom.maxWickets ?? Math.max(homeCap, awayCap),
        maxWicketsMode: custom.maxWicketsMode ?? "auto",
        followOnEnabled:
          custom.followOnEnabled ??
          ((custom.totalInnings ?? input.inningsPerTeam * 2) >= 4 &&
            presetFor(input.format).followOnEnabled),
        declarationEnabled:
          custom.declarationEnabled ??
          ((custom.totalInnings ?? input.inningsPerTeam * 2) >= 4 &&
            presetFor(input.format).declarationEnabled),
      }
    : {
        oversPerInnings: input.oversPerInnings,
        inningsPerTeam: input.inningsPerTeam,
        totalInnings: input.inningsPerTeam * 2,
        // Each innings is additionally capped by the available batters - 1, so
        // a shorter lineup loses fewer wickets. This value is the upper bound.
        maxWickets: Math.max(homeCap, awayCap),
        maxWicketsMode: "auto",
        homeMaxWickets: null,
        awayMaxWickets: null,
        followOnEnabled:
          input.inningsPerTeam === 2 && presetFor(input.format).followOnEnabled,
        declarationEnabled:
          input.inningsPerTeam === 2 && presetFor(input.format).declarationEnabled,
      };

  const rules = normalizeRules(input.format, overrides);
  const ruleCheck = validateRulesForLineups(
    rules,
    input.home.players.length,
    input.away.players.length,
  );
  if (!ruleCheck.valid) {
    throw new ApiError(422, "Match rules are invalid.", ruleCheck.errors);
  }

  const createdTeamIds: string[] = [];
  const createdPlayerIds: string[] = [];
  let createdMatchId: string | null = null;

  try {
    const [homeTeam] = await db
      .insert(teams)
      .values({
        name: input.home.name,
        shortName: shortNameFor(input.home.name),
        primaryColor: "#C8FF4D",
        secondaryColor: "#111C2E",
        createdBy: user.id,
      })
      .returning();
    if (!homeTeam) throw new ApiError(500, "Could not create Team A.");
    createdTeamIds.push(homeTeam.id);

    const [awayTeam] = await db
      .insert(teams)
      .values({
        name: input.away.name,
        shortName: shortNameFor(input.away.name),
        primaryColor: "#5CC8FF",
        secondaryColor: "#111C2E",
        createdBy: user.id,
      })
      .returning();
    if (!awayTeam) throw new ApiError(500, "Could not create Team B.");
    createdTeamIds.push(awayTeam.id);

    const createSquad = async (teamId: string, names: string[]) => {
      const rows = await db
        .insert(players)
        .values(
          names.map((fullName, index) => ({
            teamId,
            fullName,
            role: "all_rounder" as const,
            battingStyle: "right_hand" as const,
            bowlingStyle: "none" as const,
            battingOrder: index + 1,
            isCaptain: index === 0,
            isWicketkeeper: false,
            isActive: true,
            createdBy: user.id,
          })),
        )
        .returning({ id: players.id });
      createdPlayerIds.push(...rows.map((row) => row.id));
      return rows.map((row) => row.id);
    };

    const homePlayerIds = await createSquad(homeTeam.id, input.home.players);
    const awayPlayerIds = await createSquad(awayTeam.id, input.away.players);

    const match = await createMatch(
      {
        title: input.title?.trim() || `${input.home.name} vs ${input.away.name}`,
        format: input.format,
        matchDate: input.matchDate,
        venue: input.venue?.trim() || "Home ground",
        homeTeamId: homeTeam.id,
        awayTeamId: awayTeam.id,
        homePlayerIds,
        awayPlayerIds,
        rules,
      },
      user,
    );
    createdMatchId = match.id;

    const tossWinnerTeamId =
      input.tossWinner === "home" ? homeTeam.id : awayTeam.id;
    const tossWinnerBats = input.tossDecision === "bat";
    const homeBats =
      (input.tossWinner === "home" && tossWinnerBats) ||
      (input.tossWinner === "away" && !tossWinnerBats);

    const battingIds = homeBats ? homePlayerIds : awayPlayerIds;
    const bowlingIds = homeBats ? awayPlayerIds : homePlayerIds;

    await startMatch(
      match.id,
      {
        tossWinnerTeamId,
        tossDecision: input.tossDecision,
        strikerId: battingIds[0],
        nonStrikerId: battingIds[1],
        bowlerId: bowlingIds[0],
      },
      user,
    );

    return { matchId: match.id, shareCode: match.shareCode };
  } catch (error) {
    // Compensating cleanup: only rows created by this request are touched.
    if (createdMatchId) {
      await db.delete(matches).where(inArray(matches.id, [createdMatchId])).catch(() => {});
    }
    if (createdPlayerIds.length > 0) {
      await db.delete(players).where(inArray(players.id, createdPlayerIds)).catch(() => {});
    }
    if (createdTeamIds.length > 0) {
      await db.delete(teams).where(inArray(teams.id, createdTeamIds)).catch(() => {});
    }
    throw error;
  }
}
