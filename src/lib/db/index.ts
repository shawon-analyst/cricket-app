import { createClient, type Client } from "@libsql/client";
import { drizzle, type LibSQLDatabase } from "drizzle-orm/libsql";
import * as schema from "./schema";

type Database = LibSQLDatabase<typeof schema>;

const globalForDb = globalThis as unknown as {
  __cricketClient?: Client;
  __cricketDb?: Database;
};

function connectionUrl(): string {
  return (
    process.env.TURSO_DATABASE_URL ??
    process.env.DATABASE_URL ??
    "file:./local.db"
  );
}

function isRemote(url: string): boolean {
  return url.startsWith("libsql://") || url.startsWith("https://") || url.startsWith("wss://");
}

function build(): { client: Client; db: Database } {
  const url = connectionUrl();
  const authToken = isRemote(url) ? process.env.TURSO_AUTH_TOKEN : undefined;
  if (isRemote(url) && !authToken) {
    throw new Error(
      "TURSO_AUTH_TOKEN is required when TURSO_DATABASE_URL points at a remote libSQL database.",
    );
  }
  const client = createClient({
    url,
    authToken,
    intMode: "number",
  });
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
  return isRemote(connectionUrl());
}

export { schema };
