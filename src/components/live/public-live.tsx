"use client";

import * as React from "react";
import { Activity, CircleDot, RefreshCw, Trophy } from "lucide-react";
import { LiveBoard } from "@/components/live/live-board";
import { ScorecardView } from "@/components/scorecard/scorecard-view";
import { StatusPill } from "@/components/status-pill";
import { TeamMark } from "@/components/team-mark";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { apiFetch } from "@/lib/client-api";
import { cn, formatDate } from "@/lib/utils";
import type { MatchState } from "@/services/match-state";

export function PublicLive({
  initialState,
  shareCode,
  fetchState,
}: {
  initialState: MatchState;
  shareCode: string;
  fetchState?: (shareCode: string) => Promise<MatchState>;
}) {
  const [state, setState] = React.useState(initialState);
  const [connected, setConnected] = React.useState(true);
  const [updatedAt, setUpdatedAt] = React.useState<Date | null>(null);

  const refresh = React.useCallback(async () => {
    try {
      const result = fetchState
        ? await fetchState(shareCode)
        : (
            await apiFetch<{ state: MatchState }>(
              `/api/public/matches/${shareCode}`,
            )
          ).state;
      setState((previous) =>
        result.match.revision >= previous.match.revision ? result : previous,
      );
      setConnected(true);
      setUpdatedAt(new Date());
    } catch {
      setConnected(false);
    }
  }, [shareCode, fetchState]);

  React.useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void refresh();
    }, 2000);
    return () => window.clearInterval(timer);
  }, [refresh]);

  const home = state.teams.find((team) => team.side === "home");
  const away = state.teams.find((team) => team.side === "away");
  const hasInnings = state.innings.length > 0;

  return (
    <div className="min-h-screen page-glow">
      <header className="border-b border-[var(--border)] bg-[#06090f]/80 backdrop-blur-xl">
        <div className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-2.5">
            <span className="flex size-8 items-center justify-center rounded-lg bg-[var(--primary)] text-[var(--primary-foreground)]">
              <Activity className="size-4" strokeWidth={2.5} />
            </span>
            <div>
              <p className="text-[11px] font-bold tracking-[0.2em] text-white">
                CREASE
              </p>
              <p className="text-[9px] uppercase tracking-[0.2em] text-[var(--muted)]">
                Live scoreboard
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span
              className={cn(
                "flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-medium uppercase tracking-widest",
                connected
                  ? "border-[var(--success)]/25 bg-[var(--success)]/[0.07] text-[var(--success)]"
                  : "border-[var(--warning)]/25 bg-[var(--warning)]/[0.07] text-[var(--warning)]",
              )}
            >
              <span
                className={cn(
                  "size-1.5 rounded-full",
                  connected ? "bg-[var(--success)] live-dot" : "bg-[var(--warning)]",
                )}
              />
              {connected ? "Live · 2s" : "Reconnecting"}
            </span>
            {state.match.status === "completed" ? (
              <StatusPill status="completed" />
            ) : (
              <StatusPill status={state.match.status} />
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-5xl space-y-4 px-3 py-4 sm:px-6 sm:py-6">
        <div className="surface relative overflow-hidden rounded-2xl">
          <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-[var(--primary)]/50 to-transparent" />
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] px-4 py-3">
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-white">
                {state.match.title}
              </p>
              <p className="mt-0.5 truncate text-[10px] text-[var(--muted)]">
                {state.match.tournamentName ? `${state.match.tournamentName} · ` : ""}
                {formatDate(state.match.matchDate)} · {state.match.venue}
              </p>
            </div>
            <p className="text-[10px] uppercase tracking-[0.16em] text-[var(--muted)]">
              {state.match.format} ·{" "}
              {state.match.oversPerInnings
                ? `${state.match.oversPerInnings} overs`
                : "unlimited overs"}
            </p>
          </div>
          <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 p-4">
            <div className="flex min-w-0 items-center gap-2">
              <TeamMark
                name={home?.name ?? "Home"}
                shortName={home?.shortName}
                primaryColor={home?.primaryColor}
                size="md"
              />
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-white">
                  {home?.name}
                </p>
                <p className="text-[9px] uppercase tracking-widest text-[var(--muted)]">
                  {home?.shortName}
                </p>
              </div>
            </div>
            <span className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[var(--muted)]">
              vs
            </span>
            <div className="flex min-w-0 items-center justify-end gap-2 text-right">
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-white">
                  {away?.name}
                </p>
                <p className="text-[9px] uppercase tracking-widest text-[var(--muted)]">
                  {away?.shortName}
                </p>
              </div>
              <TeamMark
                name={away?.name ?? "Away"}
                shortName={away?.shortName}
                primaryColor={away?.primaryColor}
                size="md"
              />
            </div>
          </div>
        </div>

        {hasInnings ? (
          <Tabs defaultValue="live" className="space-y-2">
            <TabsList>
              <TabsTrigger value="live">
                <CircleDot className="size-3.5" /> Live
              </TabsTrigger>
              <TabsTrigger value="scorecard">
                <Trophy className="size-3.5" /> Scorecard
              </TabsTrigger>
            </TabsList>
            <TabsContent value="live">
              <LiveBoard state={state} variant="public" connected={connected} />
            </TabsContent>
            <TabsContent value="scorecard">
              <ScorecardView state={state} compact />
            </TabsContent>
          </Tabs>
        ) : (
          <div className="surface-flat rounded-2xl px-6 py-14 text-center">
            <Trophy className="mx-auto size-6 text-[var(--primary)]" />
            <p className="mt-3 text-base font-semibold text-white">
              The match has not started
            </p>
            <p className="mx-auto mt-1 max-w-sm text-sm text-[var(--muted)]">
              This page updates automatically. The first ball will appear here within
              two seconds.
            </p>
          </div>
        )}

        <footer className="flex flex-wrap items-center justify-between gap-2 pb-6 pt-2 text-[10px] text-[var(--muted)]">
          <span>
            {updatedAt
              ? `Updated ${updatedAt.toLocaleTimeString()}`
              : "Waiting for the next update"}
          </span>
          <button
            type="button"
            onClick={() => void refresh()}
            className="flex items-center gap-1.5 transition hover:text-white"
          >
            <RefreshCw className="size-3" /> Refresh now
          </button>
        </footer>
      </main>
    </div>
  );
}
