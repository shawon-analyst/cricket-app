import { defineConfig } from "drizzle-kit";

/**
 * Schema generation only. There is no remote database: the runtime opens the
 * SQLite file in the OS application-data directory. `drizzle-kit generate`
 * uses this local placeholder path.
 */
export default defineConfig({
  schema: "./src/lib/db/schema.ts",
  out: "./drizzle",
  dialect: "sqlite",
  dbCredentials: {
    url: process.env.DATABASE_URL ?? "file:./crease-web.db",
  },
  strict: true,
  verbose: true,
});
