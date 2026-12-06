/**
 * Apply CREASE's additive schema to the cloud database.
 *
 * Usage:
 *   npm run cloud:migrate
 *
 * Reads TURSO_DATABASE_URL + TURSO_AUTH_TOKEN from `.env.local`, or
 * DATABASE_URL=file:./cloud.db for a local dry run. Never prints the token.
 */
import { createClient } from "@libsql/client";
import { config } from "dotenv";

import { describeCloudDatabase, getCloudConfig } from "../server/config";
import { runCloudMigrations } from "../server/migrate";

config({ path: ".env.local" });
config();

async function main() {
  const cloud = getCloudConfig();
  const client = createClient({
    url: cloud.databaseUrl,
    authToken: cloud.authToken,
    intMode: "number",
  });
  try {
    const ran = await runCloudMigrations(client);
    console.log(`Cloud schema target: ${describeCloudDatabase(cloud)}`);
    if (ran.length === 0) {
      console.log("All migrations were already applied. No data was changed.");
    } else {
      console.log(`Applied ${ran.length} migration(s):`);
      for (const tag of ran) console.log(`  - ${tag}`);
    }
  } finally {
    client.close();
  }
}

main().catch((error) => {
  console.error(
    `Cloud migration failed: ${error instanceof Error ? error.message : String(error)}`,
  );
  process.exit(1);
});
