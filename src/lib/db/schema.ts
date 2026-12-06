import { relations, sql } from "drizzle-orm";
import {
  index,
  integer,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";
import type { CricketRules } from "@/cricket-engine/rules/types";

const id = () =>
  text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID());

const createdAt = () =>
  integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date());

const updatedAt = () =>
  integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date())
    .$onUpdateFn(() => new Date());

/**
 * Timestamp for tables that predate row-level sync. The SQL default lets the
 * additive migration backfill existing rows safely, while new rows still get a
 * real value from the client-side default.
 */
const syncUpdatedAt = () =>
  integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .default(sql`0`)
    .$defaultFn(() => new Date())
    .$onUpdateFn(() => new Date());

/* -------------------------------------------------------------------------- */
/*                                   Users                                    */
/* -------------------------------------------------------------------------- */

export const users = sqliteTable(
  "cricket_users",
  {
    id: id(),
    email: text("email").notNull(),
    name: text("name").notNull(),
    passwordHash: text("password_hash").notNull(),
    role: text("role").$type<"admin" | "scorer">().notNull().default("scorer"),
    isActive: integer("is_active", { mode: "boolean" })
      .notNull()
      .default(true),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [uniqueIndex("cricket_users_email_uq").on(table.email)],
);

export const sessions = sqliteTable(
  "cricket_sessions",
  {
    id: id(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull(),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    uniqueIndex("cricket_sessions_token_uq").on(table.tokenHash),
    index("cricket_sessions_user_idx").on(table.userId),
  ],
);

/* -------------------------------------------------------------------------- */
/*                              Teams and players                             */
/* -------------------------------------------------------------------------- */

export const teams = sqliteTable(
  "cricket_teams",
  {
    id: id(),
    name: text("name").notNull(),
    shortName: text("short_name").notNull(),
    logoUrl: text("logo_url"),
    primaryColor: text("primary_color").notNull().default("#B8F34A"),
    secondaryColor: text("secondary_color").notNull().default("#111C2E"),
    createdBy: text("created_by").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    index("cricket_teams_name_idx").on(table.name),
    index("cricket_teams_created_by_idx").on(table.createdBy),
  ],
);

export const players = sqliteTable(
  "cricket_players",
  {
    id: id(),
    teamId: text("team_id").references(() => teams.id, {
      onDelete: "set null",
    }),
    fullName: text("full_name").notNull(),
    photoUrl: text("photo_url"),
    jerseyNumber: text("jersey_number"),
    role: text("role")
      .$type<"batter" | "bowler" | "all_rounder" | "wicketkeeper">()
      .notNull()
      .default("batter"),
    battingStyle: text("batting_style")
      .$type<"right_hand" | "left_hand">()
      .notNull()
      .default("right_hand"),
    bowlingStyle: text("bowling_style")
      .$type<
        | "right_arm_fast"
        | "right_arm_medium"
        | "right_arm_off_spin"
        | "right_arm_leg_spin"
        | "left_arm_fast"
        | "left_arm_medium"
        | "left_arm_orthodox"
        | "left_arm_wrist_spin"
        | "none"
      >()
      .notNull()
      .default("none"),
    battingOrder: integer("batting_order").notNull().default(0),
    isCaptain: integer("is_captain", { mode: "boolean" })
      .notNull()
      .default(false),
    isWicketkeeper: integer("is_wicketkeeper", { mode: "boolean" })
      .notNull()
      .default(false),
    isActive: integer("is_active", { mode: "boolean" })
      .notNull()
      .default(true),
    createdBy: text("created_by").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    index("cricket_players_team_idx").on(table.teamId),
    index("cricket_players_name_idx").on(table.fullName),
    index("cricket_players_created_by_idx").on(table.createdBy),
  ],
);

/* -------------------------------------------------------------------------- */
/*                                  Matches                                   */
/* -------------------------------------------------------------------------- */

export type MatchFormat = "T10" | "T20" | "ODI" | "TEST" | "CUSTOM";
export type MatchStatus =
  | "draft"
  | "scheduled"
  | "toss"
  | "live"
  | "innings_break"
  | "paused"
  | "completed"
  | "abandoned"
  | "archived";

export type MatchResultType = "win" | "tie" | "draw" | "abandoned" | "none";

export const matches = sqliteTable(
  "cricket_matches",
  {
    id: id(),
    shareCode: text("share_code").notNull(),
    title: text("title").notNull(),
    tournamentName: text("tournament_name"),
    format: text("format").$type<MatchFormat>().notNull(),
    matchDate: text("match_date").notNull(),
    startTime: text("start_time"),
    venue: text("venue").notNull(),
    homeTeamId: text("home_team_id")
      .notNull()
      .references(() => teams.id, { onDelete: "restrict" }),
    awayTeamId: text("away_team_id")
      .notNull()
      .references(() => teams.id, { onDelete: "restrict" }),
    status: text("status").$type<MatchStatus>().notNull().default("draft"),
    totalInnings: integer("total_innings").notNull(),
    inningsPerTeam: integer("innings_per_team").notNull(),
    oversPerInnings: integer("overs_per_innings"),
    ballsPerOver: integer("balls_per_over").notNull().default(6),
    maxWickets: integer("max_wickets").notNull().default(10),
    maxDays: integer("max_days").notNull().default(1),
    rules: text("rules", { mode: "json" }).$type<CricketRules>().notNull(),
    customRules: text("custom_rules"),
    notes: text("notes"),
    tossWinnerTeamId: text("toss_winner_team_id").references(() => teams.id, {
      onDelete: "set null",
    }),
    tossDecision: text("toss_decision").$type<"bat" | "field">(),
    targetRuns: integer("target_runs"),
    currentInningsNumber: integer("current_innings_number").notNull().default(0),
    followOnEnforced: integer("follow_on_enforced", { mode: "boolean" })
      .notNull()
      .default(false),
    resultType: text("result_type")
      .$type<MatchResultType>()
      .notNull()
      .default("none"),
    resultText: text("result_text"),
    winnerTeamId: text("winner_team_id").references(() => teams.id, {
      onDelete: "set null",
    }),
    resultRecordedBy: text("result_recorded_by").references(() => users.id, {
      onDelete: "set null",
    }),
    revision: integer("revision").notNull().default(0),
    startedAt: integer("started_at", { mode: "timestamp_ms" }),
    completedAt: integer("completed_at", { mode: "timestamp_ms" }),
    archivedAt: integer("archived_at", { mode: "timestamp_ms" }),
    createdBy: text("created_by").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    uniqueIndex("cricket_matches_share_code_uq").on(table.shareCode),
    index("cricket_matches_status_idx").on(table.status),
    index("cricket_matches_date_idx").on(table.matchDate),
    index("cricket_matches_created_idx").on(table.createdAt),
    index("cricket_matches_created_by_idx").on(table.createdBy),
  ],
);

export const matchTeams = sqliteTable(
  "cricket_match_teams",
  {
    id: id(),
    matchId: text("match_id")
      .notNull()
      .references(() => matches.id, { onDelete: "cascade" }),
    teamId: text("team_id")
      .notNull()
      .references(() => teams.id, { onDelete: "restrict" }),
    side: text("side").$type<"home" | "away">().notNull(),
    name: text("name").notNull(),
    shortName: text("short_name").notNull(),
    logoUrl: text("logo_url"),
    primaryColor: text("primary_color").notNull(),
    secondaryColor: text("secondary_color").notNull(),
    createdAt: createdAt(),
    updatedAt: syncUpdatedAt(),
  },
  (table) => [
    uniqueIndex("cricket_match_teams_side_uq").on(table.matchId, table.side),
    uniqueIndex("cricket_match_teams_team_uq").on(table.matchId, table.teamId),
    index("cricket_match_teams_match_idx").on(table.matchId),
  ],
);

export const matchPlayers = sqliteTable(
  "cricket_match_players",
  {
    id: id(),
    matchId: text("match_id")
      .notNull()
      .references(() => matches.id, { onDelete: "cascade" }),
    teamId: text("team_id")
      .notNull()
      .references(() => teams.id, { onDelete: "restrict" }),
    playerId: text("player_id")
      .notNull()
      .references(() => players.id, { onDelete: "restrict" }),
    name: text("name").notNull(),
    photoUrl: text("photo_url"),
    jerseyNumber: text("jersey_number"),
    role: text("role").notNull(),
    battingStyle: text("batting_style").notNull(),
    bowlingStyle: text("bowling_style").notNull(),
    battingOrder: integer("batting_order").notNull().default(0),
    isCaptain: integer("is_captain", { mode: "boolean" })
      .notNull()
      .default(false),
    isWicketkeeper: integer("is_wicketkeeper", { mode: "boolean" })
      .notNull()
      .default(false),
    isPlayingXI: integer("is_playing_xi", { mode: "boolean" })
      .notNull()
      .default(true),
    isSubstitute: integer("is_substitute", { mode: "boolean" })
      .notNull()
      .default(false),
    isActive: integer("is_active", { mode: "boolean" })
      .notNull()
      .default(true),
    createdAt: createdAt(),
    updatedAt: syncUpdatedAt(),
  },
  (table) => [
    uniqueIndex("cricket_match_players_player_uq").on(
      table.matchId,
      table.playerId,
    ),
    index("cricket_match_players_match_idx").on(table.matchId),
    index("cricket_match_players_team_idx").on(table.matchId, table.teamId),
  ],
);

/* -------------------------------------------------------------------------- */
/*                                  Innings                                   */
/* -------------------------------------------------------------------------- */

export type InningsStatus = "upcoming" | "in_progress" | "completed";
export type InningsCompletionReason =
  | "all_out"
  | "overs_completed"
  | "target_reached"
  | "declaration"
  | "forfeiture"
  | "no_batters"
  | "match_ended"
  | "manual";

export const innings = sqliteTable(
  "cricket_innings",
  {
    id: id(),
    matchId: text("match_id")
      .notNull()
      .references(() => matches.id, { onDelete: "cascade" }),
    inningsNumber: integer("innings_number").notNull(),
    battingTeamId: text("batting_team_id")
      .notNull()
      .references(() => teams.id, { onDelete: "restrict" }),
    bowlingTeamId: text("bowling_team_id")
      .notNull()
      .references(() => teams.id, { onDelete: "restrict" }),
    status: text("status")
      .$type<InningsStatus>()
      .notNull()
      .default("upcoming"),
    targetRuns: integer("target_runs"),
    maxBalls: integer("max_balls"),
    isDeclared: integer("is_declared", { mode: "boolean" })
      .notNull()
      .default(false),
    isForfeited: integer("is_forfeited", { mode: "boolean" })
      .notNull()
      .default(false),
    completionReason: text("completion_reason").$type<InningsCompletionReason>(),
    totalRuns: integer("total_runs").notNull().default(0),
    wickets: integer("wickets").notNull().default(0),
    legalBalls: integer("legal_balls").notNull().default(0),
    openingStrikerId: text("opening_striker_id").references(() => players.id, {
      onDelete: "restrict",
    }),
    openingNonStrikerId: text("opening_non_striker_id").references(
      () => players.id,
      { onDelete: "restrict" },
    ),
    openingBowlerId: text("opening_bowler_id").references(() => players.id, {
      onDelete: "restrict",
    }),
    currentStrikerId: text("current_striker_id").references(() => players.id, {
      onDelete: "restrict",
    }),
    currentNonStrikerId: text("current_non_striker_id").references(
      () => players.id,
      { onDelete: "restrict" },
    ),
    currentBowlerId: text("current_bowler_id").references(() => players.id, {
      onDelete: "restrict",
    }),
    startedAt: integer("started_at", { mode: "timestamp_ms" }),
    completedAt: integer("completed_at", { mode: "timestamp_ms" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    uniqueIndex("cricket_innings_number_uq").on(
      table.matchId,
      table.inningsNumber,
    ),
    index("cricket_innings_match_idx").on(table.matchId),
  ],
);

/* -------------------------------------------------------------------------- */
/*                          Deliveries (source of truth)                      */
/* -------------------------------------------------------------------------- */

export type WicketType =
  | "bowled"
  | "caught"
  | "caught_and_bowled"
  | "lbw"
  | "run_out"
  | "stumped"
  | "hit_wicket"
  | "hit_ball_twice"
  | "obstructing_the_field"
  | "timed_out"
  | "retired_out"
  | "retired_hurt";

export const deliveries = sqliteTable(
  "cricket_deliveries",
  {
    id: id(),
    matchId: text("match_id")
      .notNull()
      .references(() => matches.id, { onDelete: "cascade" }),
    inningsId: text("innings_id")
      .notNull()
      .references(() => innings.id, { onDelete: "cascade" }),
    sequence: integer("sequence").notNull(),
    overNumber: integer("over_number").notNull(),
    ballInOver: integer("ball_in_over").notNull(),
    strikerId: text("striker_id")
      .notNull()
      .references(() => players.id, { onDelete: "restrict" }),
    nonStrikerId: text("non_striker_id")
      .notNull()
      .references(() => players.id, { onDelete: "restrict" }),
    bowlerId: text("bowler_id")
      .notNull()
      .references(() => players.id, { onDelete: "restrict" }),
    batterRuns: integer("batter_runs").notNull().default(0),
    boundaryRuns: integer("boundary_runs").notNull().default(0),
    wideRuns: integer("wide_runs").notNull().default(0),
    noBallRuns: integer("no_ball_runs").notNull().default(0),
    byeRuns: integer("bye_runs").notNull().default(0),
    legByeRuns: integer("leg_bye_runs").notNull().default(0),
    penaltyRuns: integer("penalty_runs").notNull().default(0),
    totalRuns: integer("total_runs").notNull(),
    isLegal: integer("is_legal", { mode: "boolean" }).notNull(),
    countsAsBall: integer("counts_as_ball", { mode: "boolean" })
      .notNull()
      .default(true),
    isFreeHit: integer("is_free_hit", { mode: "boolean" })
      .notNull()
      .default(false),
    wicketType: text("wicket_type").$type<WicketType>(),
    dismissedPlayerId: text("dismissed_player_id").references(
      () => players.id,
      { onDelete: "restrict" },
    ),
    fielderId: text("fielder_id").references(() => players.id, {
      onDelete: "restrict",
    }),
    incomingBatterId: text("incoming_batter_id").references(() => players.id, {
      onDelete: "restrict",
    }),
    wicketNotes: text("wicket_notes"),
    isVoided: integer("is_voided", { mode: "boolean" })
      .notNull()
      .default(false),
    voidReason: text("void_reason"),
    idempotencyKey: text("idempotency_key").notNull(),
    createdBy: text("created_by").references(() => users.id, {
      onDelete: "set null",
    }),
    metadata: text("metadata", { mode: "json" }).$type<
      Record<string, unknown>
    >(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    uniqueIndex("cricket_deliveries_sequence_uq").on(
      table.inningsId,
      table.sequence,
    ),
    uniqueIndex("cricket_deliveries_idempotency_uq").on(
      table.matchId,
      table.idempotencyKey,
    ),
    index("cricket_deliveries_innings_idx").on(table.inningsId, table.sequence),
    index("cricket_deliveries_match_idx").on(table.matchId),
  ],
);

/* -------------------------------------------------------------------------- */
/*                            Events and audit trail                          */
/* -------------------------------------------------------------------------- */

export type MatchEventType =
  | "match_created"
  | "match_started"
  | "toss"
  | "innings_started"
  | "innings_ended"
  | "declaration"
  | "follow_on"
  | "forfeiture"
  | "pause"
  | "resume"
  | "result"
  | "correction"
  | "undo"
  | "redo"
  | "player_change"
  | "wicket"
  | "note"
  | "archived";

export const matchEvents = sqliteTable(
  "cricket_match_events",
  {
    id: id(),
    matchId: text("match_id")
      .notNull()
      .references(() => matches.id, { onDelete: "cascade" }),
    inningsId: text("innings_id").references(() => innings.id, {
      onDelete: "cascade",
    }),
    type: text("type").$type<MatchEventType>().notNull(),
    message: text("message").notNull(),
    payload: text("payload", { mode: "json" }).$type<Record<string, unknown>>(),
    actorId: text("actor_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: createdAt(),
    updatedAt: syncUpdatedAt(),
  },
  (table) => [index("cricket_match_events_match_idx").on(table.matchId)],
);

export const auditLogs = sqliteTable(
  "cricket_audit_logs",
  {
    id: id(),
    matchId: text("match_id")
      .notNull()
      .references(() => matches.id, { onDelete: "cascade" }),
    actorId: text("actor_id").references(() => users.id, {
      onDelete: "set null",
    }),
    action: text("action").notNull(),
    entityType: text("entity_type").notNull(),
    entityId: text("entity_id"),
    reason: text("reason"),
    before: text("before", { mode: "json" }).$type<Record<string, unknown>>(),
    after: text("after", { mode: "json" }).$type<Record<string, unknown>>(),
    createdAt: createdAt(),
    updatedAt: syncUpdatedAt(),
  },
  (table) => [
    index("cricket_audit_logs_match_idx").on(table.matchId),
    index("cricket_audit_logs_entity_idx").on(
      table.entityType,
      table.entityId,
    ),
  ],
);

export const matchPermissions = sqliteTable(
  "cricket_match_permissions",
  {
    id: id(),
    matchId: text("match_id")
      .notNull()
      .references(() => matches.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: text("role").$type<"owner" | "scorer" | "viewer">().notNull(),
    createdAt: createdAt(),
    updatedAt: syncUpdatedAt(),
  },
  (table) => [
    uniqueIndex("cricket_match_permissions_uq").on(
      table.matchId,
      table.userId,
    ),
    index("cricket_match_permissions_user_idx").on(table.userId),
  ],
);

/* -------------------------------------------------------------------------- */
/*                              Cloud sync state                              */
/* -------------------------------------------------------------------------- */

/**
 * One row per device. It records the last successful push/pull so the UI can
 * show whether the local workspace is fully mirrored to the cloud.
 */
export const syncState = sqliteTable(
  "cricket_sync_state",
  {
    id: text("id").primaryKey(),
    userId: text("user_id"),
    deviceId: text("device_id").notNull(),
    lastSyncedAt: integer("last_synced_at", { mode: "timestamp_ms" }),
    lastAttemptAt: integer("last_attempt_at", { mode: "timestamp_ms" }),
    status: text("status")
      .$type<"idle" | "syncing" | "synced" | "offline" | "error">()
      .notNull()
      .default("idle"),
    message: text("message"),
    pendingCount: integer("pending_count").notNull().default(0),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [index("cricket_sync_state_user_idx").on(table.userId)],
);

/**
 * Durable queue of scoring operations performed while offline. The operation
 * payload is retained for audit and for a future per-operation replay; the
 * snapshot push is what currently moves the resulting rows to Turso.
 */
export const syncQueue = sqliteTable(
  "cricket_sync_queue",
  {
    id: id(),
    userId: text("user_id"),
    method: text("method").notNull(),
    path: text("path").notNull(),
    entity: text("entity"),
    entityId: text("entity_id"),
    payload: text("payload", { mode: "json" }).$type<Record<string, unknown>>(),
    status: text("status")
      .$type<"pending" | "synced" | "failed">()
      .notNull()
      .default("pending"),
    attempts: integer("attempts").notNull().default(0),
    lastError: text("last_error"),
    createdAt: createdAt(),
    syncedAt: integer("synced_at", { mode: "timestamp_ms" }),
  },
  (table) => [
    index("cricket_sync_queue_status_idx").on(table.status, table.createdAt),
    index("cricket_sync_queue_user_idx").on(table.userId),
  ],
);

/* -------------------------------------------------------------------------- */
/*                                 Relations                                  */
/* -------------------------------------------------------------------------- */

export const teamRelations = relations(teams, ({ many }) => ({
  players: many(players),
}));

export const playerRelations = relations(players, ({ one, many }) => ({
  team: one(teams, { fields: [players.teamId], references: [teams.id] }),
  matchPlayers: many(matchPlayers),
}));

export const matchRelations = relations(matches, ({ one, many }) => ({
  homeTeam: one(teams, {
    fields: [matches.homeTeamId],
    references: [teams.id],
    relationName: "homeTeam",
  }),
  awayTeam: one(teams, {
    fields: [matches.awayTeamId],
    references: [teams.id],
    relationName: "awayTeam",
  }),
  matchTeams: many(matchTeams),
  matchPlayers: many(matchPlayers),
  innings: many(innings),
  deliveries: many(deliveries),
  events: many(matchEvents),
}));

export const inningsRelations = relations(innings, ({ one, many }) => ({
  match: one(matches, {
    fields: [innings.matchId],
    references: [matches.id],
  }),
  battingTeam: one(teams, {
    fields: [innings.battingTeamId],
    references: [teams.id],
    relationName: "battingTeam",
  }),
  bowlingTeam: one(teams, {
    fields: [innings.bowlingTeamId],
    references: [teams.id],
    relationName: "bowlingTeam",
  }),
  deliveries: many(deliveries),
}));

export const deliveryRelations = relations(deliveries, ({ one }) => ({
  innings: one(innings, {
    fields: [deliveries.inningsId],
    references: [innings.id],
  }),
  match: one(matches, {
    fields: [deliveries.matchId],
    references: [matches.id],
  }),
}));

export const schema = {
  users,
  sessions,
  teams,
  players,
  matches,
  matchTeams,
  matchPlayers,
  innings,
  deliveries,
  matchEvents,
  auditLogs,
  matchPermissions,
  syncState,
  syncQueue,
};

export const SQL_TABLES = sql`select name from sqlite_master where type = 'table' and name like 'cricket\_%' escape '\\' order by name`;
