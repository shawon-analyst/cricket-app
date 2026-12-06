/**
 * Cloud database connection (Turso in production, libSQL file in tests).
 *
 * The connection is created lazily and cached on `globalThis` so Vercel can
 * reuse it across invocations in the same lambda container.
 */
import { createClient, type Client } from "@libsql/client";
import { drizzle, type LibSQLDatabase } from "drizzle-orm/libsql";

import * as schema from "../src/lib/db/schema";
import { describeCloudDatabase, getCloudConfig } from "./config";

export type CloudDatabase = LibSQLDatabase<typeof schema>;

const globalForCloud = globalThis as unknown as {
  __creaseCloudClient?: Client;
  __creaseCloudDb?: CloudDatabase;
};

function build(): { client: Client; db: CloudDatabase } {
  const config = getCloudConfig();
  const client = createClient({
    url: config.databaseUrl,
    authToken: config.authToken,
    intMode: "number",
  });
  return { client, db: drizzle(client, { schema }) };
}

export function getCloudConnection(): {
  client: Client;
  db: CloudDatabase;
} {
  if (!globalForCloud.__creaseCloudClient || !globalForCloud.__creaseCloudDb) {
    const connection = build();
    globalForCloud.__creaseCloudClient = connection.client;
    globalForCloud.__creaseCloudDb = connection.db;
  }
  return {
    client: globalForCloud.__creaseCloudClient,
    db: globalForCloud.__creaseCloudDb,
  };
}

export const cloudClient = new Proxy({} as Client, {
  get(_target, property, receiver) {
    const instance = getCloudConnection().client;
    const value = Reflect.get(instance as object, property, receiver);
    return typeof value === "function" ? value.bind(instance) : value;
  },
});

export const cloudDb = new Proxy({} as CloudDatabase, {
  get(_target, property, receiver) {
    const instance = getCloudConnection().db;
    const value = Reflect.get(instance as object, property, receiver);
    return typeof value === "function" ? value.bind(instance) : value;
  },
});

export async function pingCloudDatabase(): Promise<void> {
  await cloudClient.execute("select 1");
}

export function cloudDatabaseTarget(): string {
  return describeCloudDatabase();
}

export function resetCloudConnection(): void {
  globalForCloud.__creaseCloudClient = undefined;
  globalForCloud.__creaseCloudDb = undefined;
}
