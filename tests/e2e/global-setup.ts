import { rmSync } from "node:fs";
import path from "node:path";

/**
 * Every run starts from a clean local SQLite file. The preview server creates
 * and migrates the schema on first use, so only stale files need removing.
 */
export default function globalSetup() {
  const configured = process.env.CREASE_WEB_DB ?? "./e2e.db";
  const file = configured.startsWith("file:")
    ? configured.slice("file:".length)
    : configured;
  const resolved = path.resolve(file);
  for (const suffix of ["", "-wal", "-shm"]) {
    rmSync(`${resolved}${suffix}`, { force: true });
  }
}
