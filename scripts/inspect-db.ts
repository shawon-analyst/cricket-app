import { config } from "dotenv";

config({ path: ".env.local" });
config();

async function main() {
  const { client, databaseTarget } = await import("../src/lib/db");

  try {
    const existing = await client.execute(
      "select name from sqlite_master where type = 'table' order by name",
    );
    console.log(`Database: ${databaseTarget()}`);
    console.log(`Existing tables (${existing.rows.length}):`);
    for (const row of existing.rows) {
      console.log(`  - ${String(row.name)}`);
    }

    const cricketTables = existing.rows.filter((row) =>
      String(row.name).startsWith("cricket_"),
    );
    console.log(`\nCricket tables (${cricketTables.length}):`);
    for (const row of cricketTables) {
      const count = await client.execute(
        `select count(*) as count from "${String(row.name)}"`,
      );
      console.log(
        `  - ${String(row.name)}: ${String(count.rows[0]?.count ?? 0)} rows`,
      );
    }
  } finally {
    client.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
