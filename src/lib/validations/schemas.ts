import { z } from "zod";

export const idSchema = z.string().min(8).max(64);

export const battingStyleSchema = z.enum(["right_hand", "left_hand"]);
export const bowlingStyleSchema = z.enum([
  "right_arm_fast",
  "right_arm_medium",
  "right_arm_off_spin",
  "right_arm_leg_spin",
  "left_arm_fast",
  "left_arm_medium",
  "left_arm_orthodox",
  "left_arm_wrist_spin",
  "none",
]);
export const playerRoleSchema = z.enum([
  "batter",
  "bowler",
  "all_rounder",
  "wicketkeeper",
]);

export const loginSchema = z.object({
  email: z.email().max(160),
  password: z.string().min(1).max(200),
});

export const registerSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, "Enter your full name.")
      .max(120, "Use no more than 120 characters."),
    email: z.email("Enter a valid email address.").max(160),
    password: z
      .string()
      .min(8, "Use at least 8 characters.")
      .max(200, "Use no more than 200 characters."),
    confirmPassword: z.string().min(1, "Confirm your password."),
  })
  .refine((values) => values.password === values.confirmPassword, {
    path: ["confirmPassword"],
    message: "Passwords do not match.",
  });

export const teamInputSchema = z.object({
  name: z.string().trim().min(2).max(80),
  shortName: z.string().trim().min(2).max(8),
  logoUrl: z.string().trim().max(500).optional().or(z.literal("")),
  primaryColor: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/, "Use a six-digit hex colour")
    .default("#B8F34A"),
  secondaryColor: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/, "Use a six-digit hex colour")
    .default("#111C2E"),
});

export const playerInputSchema = z.object({
  teamId: idSchema.optional().nullable(),
  fullName: z.string().trim().min(2).max(120),
  photoUrl: z.string().trim().max(500).optional().or(z.literal("")),
  jerseyNumber: z.string().trim().max(5).optional().or(z.literal("")),
  role: playerRoleSchema.default("batter"),
  battingStyle: battingStyleSchema.default("right_hand"),
  bowlingStyle: bowlingStyleSchema.default("none"),
  battingOrder: z.number().int().min(0).max(30).default(0),
  isCaptain: z.boolean().default(false),
  isWicketkeeper: z.boolean().default(false),
  isActive: z.boolean().default(true),
});

export const rulesSchema = z.object({
  ballsPerOver: z.number().int().min(1).max(12),
  oversPerInnings: z.number().int().min(1).max(999).nullable(),
  inningsPerTeam: z.number().int().min(1).max(4),
  totalInnings: z.number().int().min(1).max(8),
  maxWickets: z.number().int().min(1).max(11),
  maxDays: z.number().int().min(1).max(10),
  widePenalty: z.number().int().min(1).max(10),
  noBallPenalty: z.number().int().min(0).max(10),
  widesCountAsLegalBall: z.boolean().default(false),
  noBallsCountAsLegalBall: z.boolean().default(false),
  freeHitAfterNoBall: z.boolean(),
  byesEnabled: z.boolean().default(true),
  legByesEnabled: z.boolean().default(true),
  penaltyRunsEnabled: z.boolean().default(true),
  runOutEnabled: z.boolean().default(true),
  maxOversPerBowler: z.number().int().min(1).max(999).nullable(),
  allowConsecutiveOvers: z.boolean(),
  powerplayEnabled: z.boolean().default(false),
  powerplayOvers: z.number().int().min(1).max(999).nullable().default(null),
  declarationEnabled: z.boolean(),
  followOnEnabled: z.boolean(),
  followOnLead: z.number().int().min(1).max(999),
  superOverEnabled: z.boolean(),
  maxBatterRuns: z.number().int().min(6).max(10),
  allowRetiredHurt: z.boolean(),
  correctionReasonRequired: z.boolean(),
  maxWicketsMode: z.enum(["auto", "manual"]).default("auto"),
  homeMaxWickets: z.number().int().min(1).max(11).nullable().default(null),
  awayMaxWickets: z.number().int().min(1).max(11).nullable().default(null),
  inningsOrder: z.array(z.enum(["home", "away"])).min(1).max(8).nullable().default(null),
});

export const matchCreateSchema = z
  .object({
    title: z.string().trim().min(3).max(140),
    tournamentName: z.string().trim().max(140).optional().or(z.literal("")),
    format: z.enum(["T10", "T20", "ODI", "TEST", "CUSTOM"]),
    matchDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD"),
    startTime: z.string().trim().max(10).optional().or(z.literal("")),
    venue: z.string().trim().min(2).max(160),
    homeTeamId: idSchema,
    awayTeamId: idSchema,
    homePlayerIds: z.array(idSchema).min(2).max(15),
    awayPlayerIds: z.array(idSchema).min(2).max(15),
    homeSubstituteIds: z.array(idSchema).max(10).optional().default([]),
    awaySubstituteIds: z.array(idSchema).max(10).optional().default([]),
    rules: rulesSchema,
    notes: z.string().trim().max(2000).optional().or(z.literal("")),
    customRules: z.string().trim().max(2000).optional().or(z.literal("")),
  })
  .refine((value) => value.homeTeamId !== value.awayTeamId, {
    message: "Home and away teams must be different.",
    path: ["awayTeamId"],
  })
  .refine(
    (value) => new Set(value.homePlayerIds).size === value.homePlayerIds.length,
    { message: "Home playing XI contains duplicate players.", path: ["homePlayerIds"] },
  )
  .refine(
    (value) => new Set(value.awayPlayerIds).size === value.awayPlayerIds.length,
    { message: "Away playing XI contains duplicate players.", path: ["awayPlayerIds"] },
  );

const quickTeamSchema = z.object({
  name: z.string().trim().min(2, "Enter a team name.").max(80),
  players: z
    .array(z.string().trim().min(2, "Enter a player name.").max(120))
    .min(2, "Each team needs at least two players.")
    .max(11, "A team can have at most eleven players."),
});

/**
 * The quick-start wizard creates teams, players, the match and the toss in one
 * request so an ordinary scorer never has to visit team administration first.
 */
export const quickMatchSchema = z
  .object({
    home: quickTeamSchema,
    away: quickTeamSchema,
    title: z.string().trim().max(140).optional().or(z.literal("")),
    format: z.enum(["T10", "T20", "ODI", "TEST", "CUSTOM"]),
    matchDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD"),
    venue: z.string().trim().max(160).optional().or(z.literal("")),
    oversPerInnings: z.number().int().min(1).max(999).nullable(),
    inningsPerTeam: z.number().int().min(1).max(4),
    /** Full rule overrides used by the Custom builder; ignored by presets. */
    custom: rulesSchema.partial().optional(),
    tossWinner: z.enum(["home", "away"]),
    tossDecision: z.enum(["bat", "field"]),
  })
  .refine(
    (value) => value.home.name.toLowerCase() !== value.away.name.toLowerCase(),
    { message: "The two teams need different names.", path: ["away", "name"] },
  )
  .refine(
    (value) =>
      new Set(value.home.players.map((name) => name.toLowerCase())).size ===
      value.home.players.length,
    { message: "Team A has a duplicate player name.", path: ["home", "players"] },
  )
  .refine(
    (value) =>
      new Set(value.away.players.map((name) => name.toLowerCase())).size ===
      value.away.players.length,
    { message: "Team B has a duplicate player name.", path: ["away", "players"] },
  );

export const matchUpdateSchema = z.object({  title: z.string().trim().min(3).max(140).optional(),
  tournamentName: z.string().trim().max(140).nullable().optional(),
  matchDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  startTime: z.string().trim().max(10).nullable().optional(),
  venue: z.string().trim().min(2).max(160).optional(),
  notes: z.string().trim().max(2000).nullable().optional(),
  customRules: z.string().trim().max(2000).nullable().optional(),
  homeTeamName: z.string().trim().min(2).max(80).optional(),
  homeTeamShortName: z.string().trim().min(2).max(8).optional(),
  awayTeamName: z.string().trim().min(2).max(80).optional(),
  awayTeamShortName: z.string().trim().min(2).max(8).optional(),
  homePlayerIds: z.array(idSchema).min(2).max(15).optional(),
  awayPlayerIds: z.array(idSchema).min(2).max(15).optional(),
  rules: rulesSchema.optional(),
  reason: z.string().trim().max(500).optional(),
});

export const tossStartSchema = z.object({
  tossWinnerTeamId: idSchema,
  tossDecision: z.enum(["bat", "field"]),
  strikerId: idSchema,
  nonStrikerId: idSchema,
  bowlerId: idSchema,
});

export const startInningsSchema = z.object({
  strikerId: idSchema,
  nonStrikerId: idSchema,
  bowlerId: idSchema,
});

export const wicketSchema = z.object({
  type: z.enum([
    "bowled",
    "caught",
    "caught_and_bowled",
    "lbw",
    "run_out",
    "stumped",
    "hit_wicket",
    "hit_ball_twice",
    "obstructing_the_field",
    "timed_out",
    "retired_out",
    "retired_hurt",
  ]),
  dismissedPlayerId: idSchema,
  fielderId: idSchema.nullable().optional(),
  incomingBatterId: idSchema.nullable().optional(),
  notes: z.string().trim().max(500).nullable().optional(),
});

export const deliverySchema = z.object({
  batterRuns: z.number().int().min(0).max(10).default(0),
  boundaryRuns: z.number().int().min(0).max(6).default(0),
  wideRuns: z.number().int().min(0).max(20).default(0),
  noBallRuns: z.number().int().min(0).max(20).default(0),
  byeRuns: z.number().int().min(0).max(20).default(0),
  legByeRuns: z.number().int().min(0).max(20).default(0),
  penaltyRuns: z.number().int().min(0).max(50).default(0),
  wicket: wicketSchema.nullable().optional(),
  idempotencyKey: z.string().min(8).max(100),
});

export const deliveryCorrectionSchema = z.object({
  batterRuns: z.number().int().min(0).max(10).optional(),
  boundaryRuns: z.number().int().min(0).max(6).optional(),
  wideRuns: z.number().int().min(0).max(20).optional(),
  noBallRuns: z.number().int().min(0).max(20).optional(),
  byeRuns: z.number().int().min(0).max(20).optional(),
  legByeRuns: z.number().int().min(0).max(20).optional(),
  penaltyRuns: z.number().int().min(0).max(50).optional(),
  wicket: wicketSchema.nullable().optional(),
  strikerId: idSchema.optional(),
  nonStrikerId: idSchema.optional(),
  bowlerId: idSchema.optional(),
  reason: z.string().trim().min(5).max(500),
});

export const playerChangeSchema = z
  .object({
    strikerId: idSchema.optional(),
    nonStrikerId: idSchema.optional(),
    bowlerId: idSchema.optional(),
    reason: z.string().trim().max(500).optional(),
  })
  .refine(
    (value) =>
      value.strikerId !== undefined ||
      value.nonStrikerId !== undefined ||
      value.bowlerId !== undefined,
    { message: "Provide at least one player change." },
  );

export const inningsEndSchema = z.object({
  reason: z.enum(["declaration", "forfeiture", "manual"]),
  note: z.string().trim().max(500).optional(),
});

export const followOnSchema = z.object({
  enforce: z.boolean(),
});

export const manualResultSchema = z
  .object({
    type: z.enum(["draw", "abandoned", "tie", "win"]),
    winnerTeamId: idSchema.optional(),
    note: z.string().trim().min(3).max(500),
  })
  .refine((value) => value.type !== "win" || Boolean(value.winnerTeamId), {
    message: "A winner is required for a win result.",
    path: ["winnerTeamId"],
  });

export const matchPlayerEditSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  jerseyNumber: z.string().trim().max(5).nullable().optional(),
  photoUrl: z.string().trim().max(500).nullable().optional(),
  reason: z.string().trim().max(500).optional(),
});

export const matchNoteSchema = z.object({
  message: z.string().trim().min(2).max(1000),
});
