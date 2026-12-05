import { execSync } from "node:child_process";
import { rmSync } from "node:fs";

/**
 * Every run starts from a clean local libSQL file, so end-to-end tests never
 * touch the configured Turso database and never inherit stale accounts.
 */
export default function globalSetup() {
  for (const file of ["e2e.db", "e2e.db-wal", "e2e.db-shm"]) {
    rmSync(file, { force: true });
  }
  execSync("npx tsx scripts/migrate.ts", {
    stdio: "inherit",
    env: {
      ...process.env,
      DATABASE_URL: "file:./e2e.db",
      TURSO_DATABASE_URL: "",
      TURSO_AUTH_TOKEN: "",
    },
  });
}
