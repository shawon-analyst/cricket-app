import { defineConfig } from "drizzle-kit";
import { config } from "dotenv";
import { resolveDatabaseConfig } from "./src/lib/db/config";

config({ path: ".env.local" });
config();

const database = resolveDatabaseConfig();

export default defineConfig({
  schema: "./src/lib/db/schema.ts",
  out: "./drizzle",
  dialect: "turso",
  dbCredentials: {
    url: database.url,
    authToken: database.authToken,
  },
  strict: true,
  verbose: true,
});
