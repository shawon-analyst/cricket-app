import { createClient, type Client } from "@libsql/client";
import { drizzle, type LibSQLDatabase } from "drizzle-orm/libsql";
import * as schema from "./schema";
import { describeDatabaseTarget, getDatabaseConfig } from "./config";
import { createResilientClient, createResilientFetch } from "./retry";

type Database = LibSQLDatabase<typeof schema>;

const globalForDb = globalThis as unknown as {
  __cricketClient?: Client;
  __cricketDb?: Database;
};

function build(): { client: Client; db: Database } {
  const config = getDatabaseConfig();
  const raw = createClient({
    url: config.url,
    authToken: config.authToken,
    intMode: "number",
    // The custom fetch is what lets the remote transport retry a dropped
    // connection before the request reaches Turso.
    ...(config.mode === "turso" ? { fetch: createResilientFetch() } : {}),
  });
  const client = config.mode === "turso" ? createResilientClient(raw) : raw;
  const db = drizzle(client, { schema });
  return { client, db };
}

function getConnection() {
  if (!globalForDb.__cricketDb || !globalForDb.__cricketClient) {
    const connection = build();
    globalForDb.__cricketClient = connection.client;
    globalForDb.__cricketDb = connection.db;
  }
  return {
    client: globalForDb.__cricketClient,
    db: globalForDb.__cricketDb,
  };
}

export const db = new Proxy({} as Database, {
  get(_target, property, receiver) {
    const instance = getConnection().db;
    const value = Reflect.get(instance as object, property, receiver);
    return typeof value === "function" ? value.bind(instance) : value;
  },
}) as Database;

export const client = new Proxy({} as Client, {
  get(_target, property, receiver) {
    const instance = getConnection().client;
    const value = Reflect.get(instance as object, property, receiver);
    return typeof value === "function" ? value.bind(instance) : value;
  },
}) as Client;

export function databaseUrlIsRemote(): boolean {
  return getDatabaseConfig().mode === "turso";
}

/** Human-readable target that never includes the auth token. */
export function databaseTarget(): string {
  return describeDatabaseTarget();
}

/** Lightweight health probe used by diagnostics and verification scripts. */
export async function pingDatabase(): Promise<void> {
  await client.execute("select 1");
}

export { schema };
