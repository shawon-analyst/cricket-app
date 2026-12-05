import { isTauriRuntime } from "@/lib/db/executor";

/**
 * Native backup and export helpers.
 *
 * Everything here is a no-op in the browser preview; the packaged application
 * is the only place where a real file system is available. Commands are handled
 * by the Rust backend and never touch the network.
 */

export interface BackupEntry {
  path: string;
  name: string;
  bytes: number;
  createdAt: number;
  automatic: boolean;
}

export interface StorageInfo {
  database: string;
  backups: string;
  bytes: number;
  native: boolean;
}

async function invoke<T>(
  command: string,
  args?: Record<string, unknown>,
): Promise<T> {
  if (!isTauriRuntime()) {
    throw new Error("File operations are only available in the installed app.");
  }
  const { invoke: call } = await import("@tauri-apps/api/core");
  return call<T>(command, args);
}

export function nativeStorageAvailable(): boolean {
  return isTauriRuntime();
}

export function listBackups(): Promise<BackupEntry[]> {
  return invoke<BackupEntry[]>("list_backups");
}

export function storageInfo(): Promise<StorageInfo> {
  return invoke<StorageInfo>("storage_info");
}

export function createBackup(reason: "manual" | "match" | "auto" = "manual") {
  return invoke<BackupEntry>("backup_now", { reason });
}

/** Creates a backup only when the newest automatic one is older than six hours. */
export function autoBackup(): Promise<BackupEntry | null> {
  return invoke<BackupEntry | null>("auto_backup");
}

export function restoreBackup(path: string): Promise<void> {
  return invoke<void>("restore_backup", { path });
}

export function importDatabase(path: string): Promise<void> {
  return invoke<void>("import_database", { path });
}

export function importJson(path: string): Promise<number> {
  return invoke<number>("import_json", { path });
}

async function pickSavePath(
  suggestedName: string,
  filters: { name: string; extensions: string[] }[],
): Promise<string | null> {
  const { save } = await import("@tauri-apps/plugin-dialog");
  const selected = await save({
    defaultPath: suggestedName,
    filters,
  });
  return selected ?? null;
}

async function pickOpenPath(
  filters: { name: string; extensions: string[] }[],
): Promise<string | null> {
  const { open } = await import("@tauri-apps/plugin-dialog");
  const selected = await open({
    multiple: false,
    directory: false,
    filters,
  });
  return typeof selected === "string" ? selected : null;
}

export async function exportDatabaseFile(suggested = "crease-backup.db") {
  const path = await pickSavePath(suggested, [
    { name: "CREASE database", extensions: ["db"] },
  ]);
  if (!path) return null;
  return invoke<BackupEntry>("export_database", { destination: path });
}

export async function exportMatchFile(matchId: string, suggested: string) {
  const path = await pickSavePath(suggested.endsWith(".json") ? suggested : `${suggested}.json`, [
    { name: "CREASE match", extensions: ["json"] },
  ]);
  if (!path) return null;
  await invoke<void>("export_match", { matchId, destination: path });
  return path;
}

export async function exportAccountFile(userId: string, suggested: string) {
  const path = await pickSavePath(suggested.endsWith(".json") ? suggested : `${suggested}.json`, [
    { name: "CREASE account", extensions: ["json"] },
  ]);
  if (!path) return null;
  await invoke<void>("export_account", { userId, destination: path });
  return path;
}

export async function pickDatabaseToRestore(): Promise<string | null> {
  return pickOpenPath([{ name: "CREASE backup", extensions: ["db"] }]);
}

export async function pickDatabaseToImport(): Promise<string | null> {
  return pickOpenPath([
    { name: "CREASE backup or export", extensions: ["db", "json"] },
  ]);
}

/** Called at boot: schedule the periodic safety copy. */
export function startPeriodicBackups(): void {
  if (!isTauriRuntime()) return;
  void autoBackup().catch((error) => {
    console.warn("[backup] initial automatic backup failed", error);
  });
  const timer = window.setInterval(
    () => {
      void autoBackup().catch(() => undefined);
    },
    30 * 60 * 1000,
  );
  window.addEventListener("beforeunload", () => window.clearInterval(timer));
}

const MATCH_BACKUP_KEY = "crease.backup.completed-matches";

/** One automatic backup per completed match, even across reloads. */
export async function backupAfterMatch(matchId: string): Promise<void> {
  if (!isTauriRuntime()) return;
  try {
    const seen = new Set<string>(
      JSON.parse(window.localStorage.getItem(MATCH_BACKUP_KEY) ?? "[]") as string[],
    );
    if (seen.has(matchId)) return;
    await createBackup("match");
    seen.add(matchId);
    window.localStorage.setItem(
      MATCH_BACKUP_KEY,
      JSON.stringify([...seen].slice(-100)),
    );
  } catch (error) {
    console.warn("[backup] completed-match backup failed", error);
  }
}
