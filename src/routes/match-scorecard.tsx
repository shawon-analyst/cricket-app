import Link from "next/link";
import { useParams } from "react-router-dom";
import { ArrowLeft, ExternalLink, MapPin, Radio, Trophy } from "lucide-react";

import { FullScreenLoader } from "@/components/auth/session-provider";
import { ExportScorecardButton } from "@/components/matches/export-scorecard-button";
import { ExportMatchJsonButton } from "@/components/matches/export-match-json-button";
import { PageHeader } from "@/components/page-header";
import { RouteError } from "@/components/route-error";
import { ScorecardTabs } from "@/components/scorecard/scorecard-tabs";
import { StatusPill } from "@/components/status-pill";
import { TeamMark } from "@/components/team-mark";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatDate } from "@/lib/utils";
import { useMatchState } from "./use-match-state";

export function MatchScorecardPage() {
  const { id } = useParams<{ id: string }>();
  const { data: state, isLoading, error, refetch } = useMatchState(id);

  if (isLoading) return <FullScreenLoader label="Building the scorecard…" />;
  if (error || !state) {
    return (
      <RouteError
        error={error}
        retry={() => void refetch()}
        title="We couldn't open this scorecard."
        description="It may have been removed, or it belongs to a different account."
      />
    );
  }

  const home = state.teams.find((team) => team.side === "home");
  const away = state.teams.find((team) => team.side === "away");
  const canScore =
    state.match.status === "live" ||
    state.match.status === "paused" ||
    state.match.status === "innings_break";

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={state.match.tournamentName || state.match.format}
        title={state.match.title}
        description={`${formatDate(state.match.matchDate)} · ${state.match.venue}`}
        actions={
          <>
            <Button asChild variant="secondary">
              <Link href="/matches">
                <ArrowLeft /> Matches
              </Link>
            </Button>
            <ExportScorecardButton
              matchId={state.match.id}
              shareCode={state.match.shareCode}
            />
            <ExportMatchJsonButton
              matchId={state.match.id}
              shareCode={state.match.shareCode}
            />
            <Button asChild variant="outline">
              <Link href={`/live/${state.match.shareCode}`} target="_blank">
                <ExternalLink /> Public
              </Link>
            </Button>
            {canScore ? (
              <Button asChild>
                <Link href={`/matches/${state.match.id}/live`}>
                  <Radio /> Scoring desk
                </Link>
              </Button>
            ) : null}
          </>
        }
      />

      <div className="surface relative overflow-hidden rounded-2xl">
        <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-[var(--primary)]/50 to-transparent" />
        <div className="grid gap-4 p-5 sm:grid-cols-[1fr_auto_1fr] sm:items-center">
          <div className="flex items-center gap-3">
            <TeamMark
              name={home?.name ?? "Home"}
              shortName={home?.shortName}
              primaryColor={home?.primaryColor}
              size="lg"
            />
            <div>
              <p className="text-base font-semibold text-white">{home?.name}</p>
              <p className="text-[10px] uppercase tracking-[0.18em] text-[var(--muted)]">
                Home
              </p>
            </div>
          </div>
          <div className="flex flex-col items-center gap-2">
            <StatusPill status={state.match.status} />
            <Badge variant="outline">{state.match.format}</Badge>
          </div>
          <div className="flex items-center gap-3 sm:flex-row-reverse sm:text-right">
            <TeamMark
              name={away?.name ?? "Away"}
              shortName={away?.shortName}
              primaryColor={away?.primaryColor}
              size="lg"
            />
            <div>
              <p className="text-base font-semibold text-white">{away?.name}</p>
              <p className="text-[10px] uppercase tracking-[0.18em] text-[var(--muted)]">
                Away
              </p>
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-4 border-t border-[var(--border)] px-5 py-3 text-[11px] text-[var(--muted)]">
          <span className="flex items-center gap-1.5">
            <MapPin className="size-3" /> {state.match.venue}
          </span>
          <span className="flex items-center gap-1.5">
            <Trophy className="size-3" /> {state.match.maxWickets} wickets ·{" "}
            {state.match.oversPerInnings
              ? `${state.match.oversPerInnings} overs`
              : "unlimited overs"}
          </span>
          {state.match.resultText ? (
            <span className="ml-auto font-medium text-[var(--primary)]">
              {state.match.resultText}
            </span>
          ) : (
            <Link
              href={`/live/${state.match.shareCode}`}
              className="ml-auto flex items-center gap-1.5 text-[var(--info)] hover:underline"
            >
              <Radio className="size-3" /> Follow live
            </Link>
          )}
        </div>
      </div>

      <ScorecardTabs state={state} />
    </div>
  );
}
