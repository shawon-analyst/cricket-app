import { config } from "dotenv";

config({ path: ".env.local" });
config();

async function main() {
  const { migrate } = await import("drizzle-orm/libsql/migrator");
  const { db, client, databaseUrlIsRemote } = await import("../src/lib/db");
  console.log(
    `Applying migrations to ${databaseUrlIsRemote() ? "remote Turso" : "local libSQL"}...`,
  );
  await migrate(db, { migrationsFolder: "./drizzle" });
  console.log("Migrations applied.");
  client.close();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
