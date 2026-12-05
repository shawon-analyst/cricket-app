import { drizzle, type SqliteRemoteDatabase } from "drizzle-orm/sqlite-proxy";

import { getExecutor, isTauriRuntime } from "./executor";
import { schema } from "./schema";

export type Database = SqliteRemoteDatabase<typeof schema>;

/**
 * One Drizzle client for the whole application. The transport is resolved
 * lazily on the first statement: native SQLite inside Tauri, the local SQLite
 * bridge in a browser preview. No statement ever leaves the device.
 */
export const db: Database = drizzle(
  async (sql, params, method) => {
    const executor = await getExecutor();
    return executor(sql, params as unknown[], method);
  },
  { schema },
);

export function databaseTarget(): string {
  return isTauriRuntime()
    ? "Native SQLite · crease.db"
    : "Browser preview · local SQLite";
}

export function databaseIsNative(): boolean {
  return isTauriRuntime();
}

export { schema };
