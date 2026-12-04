import Link from "next/link";
import { ArrowUpRight, CalendarDays, MapPin, Trophy } from "lucide-react";
import { TeamMark } from "@/components/team-mark";
import { StatusPill } from "@/components/status-pill";
import { Button } from "@/components/ui/button";
import { cn, formatDate, oversText } from "@/lib/utils";
import type { MatchListRow } from "@/services/match-list";

function teamInnings(row: MatchListRow, teamId: string) {
  return row.innings
    .filter((i) => i.battingTeamId === teamId)
    .sort((a, b) => a.inningsNumber - b.inningsNumber);
}

function TeamScore({
  row,
  side,
}: {
  row: MatchListRow;
  side: "home" | "away";
}) {
  const team = side === "home" ? row.home : row.away;
  const teamId = side === "home" ? row.match.homeTeamId : row.match.awayTeamId;
  const innings = teamInnings(row, teamId);
  const isBattingNow =
    row.currentInnings?.battingTeamId === teamId &&
    row.currentInnings.status !== "completed";

  return (
    <div
      className={cn(
        "flex items-center gap-3 rounded-xl px-3 py-2.5 transition",
        isBattingNow ? "bg-white/[0.04]" : "",
      )}
    >
      <TeamMark
        name={team?.name ?? side}
        shortName={team?.shortName}
        primaryColor={team?.primaryColor}
        size="md"
      />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold text-white">{team?.name ?? side}</p>
        <p className="text-[10px] uppercase tracking-[0.16em] text-[var(--muted)]">
          {team?.shortName}
        </p>
      </div>
      <div className="text-right">
        {innings.length === 0 ? (
          <p className="num text-sm text-[var(--muted)]">—</p>
        ) : (
          <div className="space-y-0.5">
            {innings.map((inn) => (
              <p key={inn.id} className="num text-sm font-semibold text-white">
                {inn.totalRuns}
                <span className="text-[var(--muted)]">/{inn.wickets}</span>
                <span className="ml-1 text-[10px] font-normal text-[var(--muted)]">
                  {inn.isDeclared ? "d" : ""}
                  {inn.status !== "completed" ? "*" : ""}
                </span>
              </p>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export function MatchCard({ row, featured = false }: { row: MatchListRow; featured?: boolean }) {
  const { match } = row;
  const href =
    match.status === "live" || match.status === "paused" || match.status === "innings_break"
      ? `/matches/${match.id}/live`
      : match.status === "draft" || match.status === "scheduled"
        ? `/matches/${match.id}/setup`
        : `/matches/${match.id}/scorecard`;

  return (
    <article
      className={cn(
        "surface group relative overflow-hidden rounded-2xl transition hover:border-[var(--border-strong)]",
        featured ? "ring-1 ring-inset ring-[var(--primary)]/10" : "",
      )}
    >
      {match.status === "live" ? (
        <div className="absolute inset-x-0 top-0 h-0.5 bg-gradient-to-r from-transparent via-[var(--danger)]/70 to-transparent" />
      ) : null}
      <div className="flex items-center justify-between gap-3 border-b border-[var(--border)] px-4 py-3">
        <div className="flex min-w-0 items-center gap-2">
          <StatusPill status={match.status} />
          <span className="truncate text-[10px] uppercase tracking-[0.14em] text-[var(--muted)]">
            {match.format}
            {match.tournamentName ? ` · ${match.tournamentName}` : ""}
          </span>
        </div>
        <Link
          href={href}
          className="flex size-7 items-center justify-center rounded-lg text-[var(--muted)] transition hover:bg-white/5 hover:text-white"
          aria-label="Open match"
        >
          <ArrowUpRight className="size-3.5" />
        </Link>
      </div>

      <Link href={href} className="block space-y-1 p-2">
        <TeamScore row={row} side="home" />
        <TeamScore row={row} side="away" />
      </Link>

      {match.resultText ? (
        <div className="border-t border-[var(--border)] bg-[var(--primary)]/[0.05] px-4 py-2.5">
          <p className="text-xs font-medium text-[var(--primary)]">{match.resultText}</p>
        </div>
      ) : row.currentInnings ? (
        <div className="border-t border-[var(--border)] px-4 py-2.5">
          <p className="text-[11px] text-[var(--muted)]">
            {row.currentInnings.status === "in_progress"
              ? `Innings ${row.currentInnings.inningsNumber} in progress · ${row.currentInnings.totalRuns}/${row.currentInnings.wickets} (${oversText(row.currentInnings.legalBalls, match.ballsPerOver)} ov)`
              : `Innings ${row.currentInnings.inningsNumber} · ${row.currentInnings.totalRuns}/${row.currentInnings.wickets} (${oversText(row.currentInnings.legalBalls, match.ballsPerOver)} ov)`}
          </p>
        </div>
      ) : null}

      <div className="flex items-center justify-between gap-3 border-t border-[var(--border)] px-4 py-2.5">
        <div className="flex min-w-0 items-center gap-3 text-[10px] text-[var(--muted)]">
          <span className="flex items-center gap-1.5">
            <CalendarDays className="size-3" />
            {formatDate(match.matchDate)}
          </span>
          <span className="flex min-w-0 items-center gap-1.5">
            <MapPin className="size-3 shrink-0" />
            <span className="truncate">{match.venue}</span>
          </span>
        </div>
        {match.status === "completed" || match.status === "abandoned" ? (
          <Button asChild variant="ghost" size="sm" className="h-7 px-2 text-[10px]">
            <Link href={`/matches/${match.id}/scorecard`}>
              <Trophy className="size-3" /> Scorecard
            </Link>
          </Button>
        ) : null}
      </div>
    </article>
  );
}
