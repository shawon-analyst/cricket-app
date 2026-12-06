"use client";

import * as React from "react";
import { Cloud, CloudOff, RefreshCw, ShieldCheck } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { errorMessage } from "@/lib/client-api";
import { cloudBaseUrl, isCloudAuthEnabled } from "@/lib/cloud/config";
import { getCloudSession } from "@/lib/cloud/session";
import { getSyncStatus, syncNow, type SyncStatus } from "@/lib/cloud/sync";

const LABEL: Record<SyncStatus, string> = {
  idle: "Ready to sync",
  syncing: "Syncing…",
  synced: "Up to date",
  offline: "Offline",
  error: "Sync problem",
};

export function CloudSyncPanel() {
  const [status, setStatus] = React.useState<SyncStatus>("idle");
  const [lastSyncedAt, setLastSyncedAt] = React.useState<Date | null>(null);
  const [message, setMessage] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const session = getCloudSession();
  const enabled = isCloudAuthEnabled();

  const load = React.useCallback(async () => {
    if (!enabled) return;
    try {
      const current = await getSyncStatus();
      setStatus(current.status);
      setLastSyncedAt(current.lastSyncedAt);
      setMessage(current.message);
    } catch {
      // A status read must never block the settings page.
    }
  }, [enabled]);

  React.useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial status probe
    void load();
  }, [load]);

  async function runSync() {
    setBusy(true);
    setStatus("syncing");
    try {
      const result = await syncNow();
      setStatus(result.status);
      setLastSyncedAt(result.status === "synced" ? new Date(result.at) : lastSyncedAt);
      setMessage(result.message ?? null);
      if (result.status === "synced") {
        toast.success(`Synced ${result.pushed} rows to the cloud.`);
      } else if (result.status === "offline") {
        toast.error("Sign in to a cloud account to sync.");
      } else {
        toast.error(result.message ?? "Sync failed. It will retry automatically.");
      }
    } catch (error) {
      setStatus("error");
      toast.error(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  if (!enabled) return null;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-sm">
          <Cloud className="size-4 text-[var(--info)]" /> Cloud account
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3 text-xs">
        <div className="flex items-center justify-between gap-3">
          <span className="text-[var(--muted)]">Signed in as</span>
          <span className="truncate font-semibold text-white">
            {session?.user.email ?? "Not signed in"}
          </span>
        </div>
        <div className="flex items-center justify-between gap-3">
          <span className="text-[var(--muted)]">Status</span>
          <span className="flex items-center gap-1.5 font-semibold text-white">
            {status === "offline" ? (
              <CloudOff className="size-3.5 text-[var(--warning)]" />
            ) : (
              <ShieldCheck className="size-3.5 text-[var(--success)]" />
            )}
            {LABEL[status]}
          </span>
        </div>
        <div className="flex items-center justify-between gap-3">
          <span className="text-[var(--muted)]">Last sync</span>
          <span className="font-semibold text-white">
            {lastSyncedAt ? lastSyncedAt.toLocaleString() : "Never"}
          </span>
        </div>
        <div className="flex items-center justify-between gap-3">
          <span className="text-[var(--muted)]">Endpoint</span>
          <code className="max-w-[55%] truncate rounded-md border border-white/[0.06] bg-white/[0.03] px-2 py-0.5 text-[11px] text-[#c6d3e6]">
            {cloudBaseUrl() || "not configured"}
          </code>
        </div>
        {message ? (
          <p className="rounded-lg border border-[var(--warning)]/20 bg-[var(--warning)]/[0.06] px-3 py-2 text-[11px] text-[var(--warning)]">
            {message}
          </p>
        ) : null}
        <Separator />
        <p className="flex items-start gap-2 leading-relaxed text-[var(--muted)]">
          <Cloud className="mt-0.5 size-3.5 shrink-0 text-[var(--success)]" />
          Matches are saved to this device first and mirrored to your account. You
          can score offline; pending changes upload automatically when the app is
          back online.
        </p>
        <div className="flex justify-end">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => void runSync()}
            disabled={busy || !session}
          >
            <RefreshCw className={busy ? "animate-spin" : undefined} />
            {busy ? "Syncing…" : "Sync now"}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
