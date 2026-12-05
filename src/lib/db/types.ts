import type { SqliteRemoteDatabase } from "drizzle-orm/sqlite-proxy";

import type { schema } from "@/lib/db/schema";

export type Database = SqliteRemoteDatabase<typeof schema>;
export type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];
export type Executor = Database | Tx;

export type MatchRow = typeof schema.matches.$inferSelect;
export type MatchTeamRow = typeof schema.matchTeams.$inferSelect;
export type MatchPlayerRow = typeof schema.matchPlayers.$inferSelect;
export type InningsRow = typeof schema.innings.$inferSelect;
export type DeliveryRow = typeof schema.deliveries.$inferSelect;
export type MatchEventRow = typeof schema.matchEvents.$inferSelect;
export type PlayerRow = typeof schema.players.$inferSelect;
export type TeamRow = typeof schema.teams.$inferSelect;
