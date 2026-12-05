"use client";

import * as React from "react";
import { toast } from "sonner";
import {
  Archive,
  Download,
  FileJson,
  FolderOpen,
  HardDriveDownload,
  RefreshCw,
  RotateCcw,
  Upload,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { useSession } from "@/components/auth/session-provider";
import {
  createBackup,
  exportAccountFile,
  exportDatabaseFile,
  importDatabase,
  importJson,
  listBackups,
  nativeStorageAvailable,
  pickDatabaseToImport,
  restoreBackup,
  storageInfo,
  type BackupEntry,
  type StorageInfo,
} from "@/lib/native/backup";

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatDate(value: number): string {
  return new Date(value).toLocaleString(undefined, {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function DataManagement() {
  const { user } = useSession();
  const native = nativeStorageAvailable();
  const [backups, setBackups] = React.useState<BackupEntry[]>([]);
  const [info, setInfo] = React.useState<StorageInfo | null>(null);
  const [busy, setBusy] = React.useState<string | null>(null);

  const refresh = React.useCallback(async () => {
    if (!native) return;
    try {
      const [entries, details] = await Promise.all([listBackups(), storageInfo()]);
      setBackups(entries);
      setInfo(details);
    } catch (error) {
      console.warn("[backup] could not read backups", error);
    }
  }, [native]);

  React.useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load native backup list
    void refresh();
  }, [refresh]);

  async function run(label: string, work: () => Promise<unknown>, success: string) {
    setBusy(label);
    try {
      await work();
      toast.success(success);
      await refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(null);
    }
  }

  async function restore(entry: BackupEntry) {
    const confirmed = window.confirm(
      `Restore ${entry.name}?\n\nThis replaces everything currently stored on this device. ` +
        "A safety copy of the current database is written to the Backups folder first.",
    );
    if (!confirmed) return;
    await run("restore", () => restoreBackup(entry.path), "Backup restored.");
    // The live connection points at the restored file; reload so every screen
    // re-reads it and a stale session token is discarded cleanly.
    window.location.reload();
  }

  async function importFile() {
    const path = await pickDatabaseToImport();
    if (!path) return;
    const isJson = path.toLowerCase().endsWith(".json");
    const confirmed = window.confirm(
      isJson
        ? "Import this exported account or match into the current database?"
        : "Import this database file? This replaces everything currently stored on this device.",
    );
    if (!confirmed) return;
    await run(
      "import",
      async () => {
        if (isJson) {
          const rows = await importJson(path);
          toast.success(`${rows} rows imported.`);
        } else {
          await importDatabase(path);
        }
      },
      isJson ? "Import complete." : "Database imported.",
    );
    if (!isJson) window.location.reload();
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center justify-between gap-2 text-sm">
          <span className="flex items-center gap-2">
            <Archive className="size-4 text-[var(--success)]" /> Data &amp; backups
          </span>
          {native ? (
            <Badge variant="outline">Native SQLite</Badge>
          ) : (
            <Badge variant="outline">Preview</Badge>
          )}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4 text-xs">
        {!native ? (
          <p className="leading-relaxed text-[var(--muted)]">
            Backups, restore and export run through the installed application. The
            browser preview stores its data in a local file managed by the preview
            server and does not expose file pickers.
          </p>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-2">
              <Button
                variant="secondary"
                size="sm"
                disabled={busy !== null}
                onClick={() =>
                  void run("manual", () => createBackup("manual"), "Backup created.")
                }
              >
                <HardDriveDownload />
                {busy === "manual" ? "Backing up…" : "Backup now"}
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={busy !== null}
                onClick={() =>
                  void run(
                    "export-db",
                    () => exportDatabaseFile(),
                    "Database exported.",
                  )
                }
              >
                <Download />
                {busy === "export-db" ? "Exporting…" : "Export database"}
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={busy !== null || !user}
                onClick={() =>
                  void run(
                    "export-account",
                    () => exportAccountFile(user!.id, `crease-account-${user!.id}.json`),
                    "Account exported.",
                  )
                }
              >
                <FileJson />
                {busy === "export-account" ? "Exporting…" : "Export account"}
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={busy !== null}
                onClick={() => void importFile()}
              >
                <Upload />
                {busy === "import" ? "Importing…" : "Import file"}
              </Button>
            </div>

            {info ? (
              <div className="space-y-1.5 rounded-xl border border-white/[0.06] bg-white/[0.02] p-3">
                <p className="flex items-center justify-between gap-3">
                  <span className="text-[var(--muted)]">Database file</span>
                  <span className="truncate font-mono text-[10px] text-white" title={info.database}>
                    {info.database}
                  </span>
                </p>
                <p className="flex items-center justify-between gap-3">
                  <span className="text-[var(--muted)]">Backups folder</span>
                  <span className="truncate font-mono text-[10px] text-white" title={info.backups}>
                    {info.backups}
                  </span>
                </p>
                <p className="flex items-center justify-between gap-3">
                  <span className="text-[var(--muted)]">Size</span>
                  <span className="text-white">{formatBytes(info.bytes)}</span>
                </p>
              </div>
            ) : null}

            <Separator />

            <div className="flex items-center justify-between">
              <p className="eyebrow flex items-center gap-1.5">
                <FolderOpen className="size-3" /> Recent backups
              </p>
              <Button variant="ghost" size="sm" onClick={() => void refresh()}>
                <RefreshCw /> Refresh
              </Button>
            </div>

            {backups.length === 0 ? (
              <p className="py-4 text-center leading-relaxed text-[var(--muted)]">
                No backups yet. A copy is written after every completed match and
                periodically while you score.
              </p>
            ) : (
              <ul className="divide-y divide-[var(--border)]">
                {backups.slice(0, 8).map((entry) => (
                  <li key={entry.path} className="flex items-center gap-3 py-2.5">
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-mono text-[11px] text-white">
                        {entry.name}
                      </p>
                      <p className="mt-0.5 text-[10px] text-[var(--muted)]">
                        {formatDate(entry.createdAt)} · {formatBytes(entry.bytes)}
                        {entry.automatic ? " · automatic" : ""}
                      </p>
                    </div>
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={busy !== null}
                      onClick={() => void restore(entry)}
                    >
                      <RotateCcw /> Restore
                    </Button>
                  </li>
                ))}
              </ul>
            )}

            <p className="flex items-start gap-2 leading-relaxed text-[var(--muted)]">
              <RotateCcw className="mt-0.5 size-3.5 shrink-0 text-[var(--warning)]" />
              Restoring never deletes the current database outright: a pre-restore
              copy is written to the Backups folder first.
            </p>
          </>
        )}
      </CardContent>
    </Card>
  );
}
