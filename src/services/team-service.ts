import { and, eq, or } from "drizzle-orm";
import { ApiError } from "@/lib/api";
import { db } from "@/lib/db";
import { matchPlayers, matches, players, teams } from "@/lib/db/schema";
import type { SessionUser } from "@/lib/auth/session";
import { canManageTeam } from "./player-stats";

export interface TeamValues {
  name: string;
  shortName: string;
  logoUrl?: string;
  primaryColor: string;
  secondaryColor: string;
}

export interface PlayerValues {
  teamId?: string | null;
  fullName: string;
  photoUrl?: string;
  jerseyNumber?: string;
  role: "batter" | "bowler" | "all_rounder" | "wicketkeeper";
  battingStyle: "right_hand" | "left_hand";
  bowlingStyle:
    | "right_arm_fast"
    | "right_arm_medium"
    | "right_arm_off_spin"
    | "right_arm_leg_spin"
    | "left_arm_fast"
    | "left_arm_medium"
    | "left_arm_orthodox"
    | "left_arm_wrist_spin"
    | "none";
  battingOrder?: number;
  isCaptain?: boolean;
  isWicketkeeper?: boolean;
  isActive?: boolean;
}

export async function createTeam(values: TeamValues, user: SessionUser) {
  const [team] = await db
    .insert(teams)
    .values({
      name: values.name,
      shortName: values.shortName.toUpperCase(),
      logoUrl: values.logoUrl || null,
      primaryColor: values.primaryColor,
      secondaryColor: values.secondaryColor,
      createdBy: user.id,
    })
    .returning();
  return team;
}

export async function updateTeam(
  id: string,
  values: Partial<TeamValues>,
  user: SessionUser,
) {
  const rows = await db.select().from(teams).where(eq(teams.id, id)).limit(1);
  const team = rows[0];
  if (!team) throw new ApiError(404, "Team not found.");
  if (!canManageTeam(user, team)) {
    throw new ApiError(403, "Only the team owner or an administrator can edit this team.");
  }
  const [updated] = await db
    .update(teams)
    .set({
      ...(values.name !== undefined ? { name: values.name } : {}),
      ...(values.shortName !== undefined
        ? { shortName: values.shortName.toUpperCase() }
        : {}),
      ...(values.logoUrl !== undefined ? { logoUrl: values.logoUrl || null } : {}),
      ...(values.primaryColor !== undefined
        ? { primaryColor: values.primaryColor }
        : {}),
      ...(values.secondaryColor !== undefined
        ? { secondaryColor: values.secondaryColor }
        : {}),
      updatedAt: new Date(),
    })
    .where(eq(teams.id, id))
    .returning();
  return updated;
}

export async function deleteTeam(id: string, user: SessionUser) {
  const rows = await db.select().from(teams).where(eq(teams.id, id)).limit(1);
  const team = rows[0];
  if (!team) throw new ApiError(404, "Team not found.");
  if (!canManageTeam(user, team)) {
    throw new ApiError(403, "Only the team owner or an administrator can delete this team.");
  }
  const used = await db
    .select({ id: matches.id })
    .from(matches)
    .where(or(eq(matches.homeTeamId, id), eq(matches.awayTeamId, id)))
    .limit(1);
  if (used[0]) {
    throw new ApiError(
      409,
      "This team is used by a match. Archive the match or keep the team for historical records.",
    );
  }
  await db.delete(teams).where(eq(teams.id, id));
}

export async function createPlayer(values: PlayerValues, user: SessionUser) {
  if (values.teamId) {
    const team = await db
      .select({ id: teams.id })
      .from(teams)
      .where(and(eq(teams.id, values.teamId), eq(teams.createdBy, user.id)))
      .limit(1);
    if (!team[0]) throw new ApiError(404, "Team not found.");
  }
  const [player] = await db
    .insert(players)
    .values({
      teamId: values.teamId ?? null,
      fullName: values.fullName,
      photoUrl: values.photoUrl || null,
      jerseyNumber: values.jerseyNumber || null,
      role: values.role,
      battingStyle: values.battingStyle,
      bowlingStyle: values.bowlingStyle,
      battingOrder: values.battingOrder ?? 0,
      isCaptain: values.isCaptain ?? false,
      isWicketkeeper: values.isWicketkeeper ?? false,
      isActive: values.isActive ?? true,
      createdBy: user.id,
    })
    .returning();
  return player;
}

export async function updatePlayer(
  id: string,
  values: Partial<PlayerValues>,
  user: SessionUser,
) {
  const rows = await db
    .select()
    .from(players)
    .where(and(eq(players.id, id), eq(players.createdBy, user.id)))
    .limit(1);
  if (!rows[0]) throw new ApiError(404, "Player not found.");
  if (values.teamId) {
    const team = await db
      .select({ id: teams.id })
      .from(teams)
      .where(and(eq(teams.id, values.teamId), eq(teams.createdBy, user.id)))
      .limit(1);
    if (!team[0]) throw new ApiError(404, "Team not found.");
  }
  const [updated] = await db
    .update(players)
    .set({
      ...(values.teamId !== undefined ? { teamId: values.teamId } : {}),
      ...(values.fullName !== undefined ? { fullName: values.fullName } : {}),
      ...(values.photoUrl !== undefined ? { photoUrl: values.photoUrl || null } : {}),
      ...(values.jerseyNumber !== undefined
        ? { jerseyNumber: values.jerseyNumber || null }
        : {}),
      ...(values.role !== undefined ? { role: values.role } : {}),
      ...(values.battingStyle !== undefined
        ? { battingStyle: values.battingStyle }
        : {}),
      ...(values.bowlingStyle !== undefined
        ? { bowlingStyle: values.bowlingStyle }
        : {}),
      ...(values.battingOrder !== undefined
        ? { battingOrder: values.battingOrder }
        : {}),
      ...(values.isCaptain !== undefined ? { isCaptain: values.isCaptain } : {}),
      ...(values.isWicketkeeper !== undefined
        ? { isWicketkeeper: values.isWicketkeeper }
        : {}),
      ...(values.isActive !== undefined ? { isActive: values.isActive } : {}),
      updatedAt: new Date(),
    })
    .where(eq(players.id, id))
    .returning();
  return updated;
}

export async function deletePlayer(id: string, user: SessionUser) {
  const rows = await db
    .select()
    .from(players)
    .where(and(eq(players.id, id), eq(players.createdBy, user.id)))
    .limit(1);
  if (!rows[0]) throw new ApiError(404, "Player not found.");
  const referenced = await db
    .select({ id: matchPlayers.id })
    .from(matchPlayers)
    .where(and(eq(matchPlayers.playerId, id)))
    .limit(1);
  if (referenced[0]) {
    await db
      .update(players)
      .set({ isActive: false, updatedAt: new Date() })
      .where(eq(players.id, id));
    return { softDeleted: true };
  }
  await db.delete(players).where(eq(players.id, id));
  return { softDeleted: false };
}
