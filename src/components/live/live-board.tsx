import Link from "next/link";
import { ArrowLeft, ExternalLink, MapPin, Radio, RefreshCw, Trophy } from "lucide-react";
import { TeamMark } from "@/components/team-mark";
import { StatusPill } from "@/components/status-pill";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn, formatDate, oversText } from "@/lib/utils";
import type { MatchState } from "@/services/match-state";
import type { InningsComputation, ScoredDelivery } from "@/cricket-engine";

export function deliveryChip(delivery: ScoredDelivery): {
  label: string;
  tone: string;
} {
  if (delivery.delivery.wicket) {
    return { label: "W", tone: "bg-[var(--danger)] text-white border-transparent" };
  }
  const d = delivery.delivery;
  if (d.wideRuns > 0) {
    const extra = d.wideRuns - 1;
    return {
      label: extra > 0 ? `wd+${extra}` : "wd",
      tone: "border-[var(--warning)]/35 bg-[var(--warning)]/10 text-[var(--warning)]",
    };
  }
  if (d.noBallRuns > 0) {
    return {
      label: d.batterRuns > 0 ? `nb+${d.batterRuns}` : "nb",
      tone: "border-[var(--warning)]/35 bg-[var(--warning)]/10 text-[var(--warning)]",
    };
  }
  if (d.byeRuns > 0) {
    return {
      label: `b${d.byeRuns}`,
      tone: "border-[var(--info)]/35 bg-[var(--info)]/10 text-[var(--info)]",
    };
  }
  if (d.legByeRuns > 0) {
    return {
      label: `lb${d.legByeRuns}`,
      tone: "border-[var(--info)]/35 bg-[var(--info)]/10 text-[var(--info)]",
    };
  }
  if (d.penaltyRuns > 0) {
    return {
      label: `p${d.penaltyRuns}`,
      tone: "border-[var(--info)]/35 bg-[var(--info)]/10 text-[var(--info)]",
    };
  }
  if (delivery.isBoundarySix) {
    return {
      label: "6",
      tone: "border-[var(--primary)]/40 bg-[var(--primary)]/15 text-[var(--primary)]",
    };
  }
  if (delivery.isBoundaryFour) {
    return {
      label: "4",
      tone: "border-[var(--primary)]/40 bg-[var(--primary)]/15 text-[var(--primary)]",
    };
  }
  if (d.batterRuns === 0) {
    return { label: "•", tone: "border-white/10 bg-white/[0.03] text-[var(--muted)]" };
  }
  return {
    label: String(d.batterRuns),
    tone: "border-white/10 bg-white/[0.05] text-white",
  };
}

function BatterCell({
  name,
  line,
  isStriker,
}: {
  name: string;
  line:
    | {
        runs: number;
        balls: number;
        fours: number;
        sixes: number;
        strikeRate: number;
        status: string;
      }
    | undefined;
  isStriker: boolean;
}) {
  return (
    <div
      className={cn(
        "rounded-xl border px-3 py-2.5",
        isStriker
          ? "border-[var(--primary)]/30 bg-[var(--primary)]/[0.06]"
          : "border-white/[0.06] bg-white/[0.02]",
      )}
    >
      <div className="flex items-center gap-1.5">
        {isStriker ? (
          <span className="size-1.5 rounded-full bg-[var(--primary)]" aria-label="On strike" />
        ) : null}
        <p className="min-w-0 flex-1 truncate text-xs font-semibold text-white">{name}</p>
        <p className="num text-sm font-bold text-white">
          {line?.runs ?? 0}
          <span className="text-[10px] font-normal text-[var(--muted)]">
            ({line?.balls ?? 0})
          </span>
        </p>
      </div>
      <p className="mt-1 text-[10px] text-[var(--muted)]">
        {line?.fours ?? 0}×4 · {line?.sixes ?? 0}×6 · SR{" "}
        {(line?.strikeRate ?? 0).toFixed(1)}
      </p>
    </div>
  );
}

function InningsStrip({
  state,
  current,
}: {
  state: MatchState;
  current: InningsComputation | null;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      {state.innings.map((innings) => {
        const team = state.teams.find((t) => t.teamId === innings.battingTeamId);
        const isCurrent = current && innings.computation === current;
        return (
          <span
            key={innings.id}
            className={cn(
              "flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-[11px]",
              isCurrent
                ? "border-[var(--primary)]/30 bg-[var(--primary)]/[0.06] text-white"
                : "border-white/[0.06] bg-white/[0.02] text-[var(--muted)]",
            )}
          >
            <span className="font-semibold uppercase tracking-wider">
              {team?.shortName ?? "—"}
            </span>
            <span className="num">
              {innings.computation.runs}/{innings.computation.wickets}
            </span>
            <span className="text-[9px]">
              ({innings.computation.oversText}){innings.isDeclared ? " d" : ""}
            </span>
          </span>
        );
      })}
    </div>
  );
}

function CricketBall({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 64 64"
      className={className}
      role="img"
      aria-label="Cricket ball"
    >
      <defs>
        <radialGradient id="crease-ball-leather" cx="34%" cy="28%" r="78%">
          <stop offset="0%" stopColor="#f0696d" />
          <stop offset="45%" stopColor="#c22730" />
          <stop offset="100%" stopColor="#711019" />
        </radialGradient>
        <radialGradient id="crease-ball-shine" cx="30%" cy="24%" r="52%">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.5" />
          <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
        </radialGradient>
      </defs>
      <circle cx="32" cy="32" r="29" fill="#4d0a10" />
      <circle cx="32" cy="32" r="27.5" fill="url(#crease-ball-leather)" />
      <circle cx="32" cy="32" r="27.5" fill="url(#crease-ball-shine)" />
      <path
        d="M21 5.5C29 17 33 47 43 58.5"
        fill="none"
        stroke="#f7e8d2"
        strokeWidth="1.7"
        strokeLinecap="round"
        opacity="0.9"
      />
      <path
        d="M43 5.5C35 17 31 47 21 58.5"
        fill="none"
        stroke="#f7e8d2"
        strokeWidth="1.7"
        strokeLinecap="round"
        opacity="0.9"
      />
      {[
        [25.2, 13.5],
        [27.3, 20.5],
        [29.6, 27.5],
        [31.6, 34.5],
        [33.9, 41.5],
        [36.2, 48.5],
        [38.6, 13.5],
        [36.3, 20.5],
        [34.2, 27.5],
        [32.1, 34.5],
        [29.8, 41.5],
        [27.6, 48.5],
      ].map(([x, y], index) => (
        <line
          key={index}
          x1={x - 1.6}
          y1={y + 1.4}
          x2={x + 1.6}
          y2={y - 1.4}
          stroke="#f7e8d2"
          strokeWidth="0.8"
          strokeLinecap="round"
          opacity="0.75"
        />
      ))}
      <circle
        cx="32"
        cy="32"
        r="27.5"
        fill="none"
        stroke="#3d070c"
        strokeWidth="1.4"
      />
    </svg>
  );
}

function CurrentBowlerCard({
  name,
  line,
  ballsPerOver,
  onChange,
}: {
  name: string;
  line:
    | {
        legalBalls: number;
        maidens: number;
        runs: number;
        wickets: number;
        economy: number;
      }
    | undefined;
  ballsPerOver: number;
  onChange?: () => void;
}) {
  const overs = oversText(line?.legalBalls ?? 0, ballsPerOver);
  return (
    <div className="rounded-2xl border border-white/[0.07] bg-[linear-gradient(120deg,rgba(194,39,48,0.10),rgba(255,255,255,0.02))] p-3.5 sm:p-4">
      <div className="flex items-center gap-3">
        <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-black/25 ring-1 ring-white/10">
          <CricketBall className="size-9 drop-shadow-[0_2px_6px_rgba(0,0,0,0.55)]" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[9px] font-semibold uppercase tracking-[0.18em] text-[var(--info)]">
            Current bowler
          </p>
          <p className="mt-0.5 truncate text-sm font-semibold text-white">{name}</p>
          <p className="num mt-1 text-[11px] text-[#c6d3e6]">
            {overs}-{line?.maidens ?? 0}-{line?.runs ?? 0}-{line?.wickets ?? 0}
            <span className="mx-1.5 text-white/20">·</span>
            <span className="text-[var(--muted)]">Econ</span>{" "}
            {(line?.economy ?? 0).toFixed(2)}
          </p>
        </div>
        {onChange ? (
          <Button
            variant="outline"
            size="sm"
            className="shrink-0"
            onClick={onChange}
          >
            <RefreshCw /> Change
          </Button>
        ) : null}
      </div>
    </div>
  );
}

export function LiveBoard({
  state,
  variant = "console",
  actions,
  connected = true,
  onChangeBowler,
}: {
  state: MatchState;
  variant?: "console" | "public";
  actions?: React.ReactNode;
  connected?: boolean;
  onChangeBowler?: () => void;
}) {
  const current = state.currentInnings;
  const computation = current?.computation ?? null;
  const battingTeam = current
    ? state.teams.find((t) => t.teamId === current.battingTeamId)
    : null;
  const bowlingTeam = current
    ? state.teams.find((t) => t.teamId === current.bowlingTeamId)
    : null;
  const striker = current?.computation.batting.find(
    (line) => line.playerId === computation?.strikerId,
  );
  const nonStriker = current?.computation.batting.find(
    (line) => line.playerId === computation?.nonStrikerId,
  );
  const bowler = current?.computation.bowling.find(
    (line) => line.playerId === computation?.bowlerId,
  );
  const names = new Map(state.players.map((p) => [p.playerId, p.name]));

  const currentOver = computation
    ? Math.floor(computation.legalBalls / state.match.ballsPerOver) + 1
    : 1;
  const overDeliveries =
    computation?.scoredDeliveries.filter((d) => d.overNumber === currentOver) ?? [];

  const batterName = (id?: string | null) => (id ? names.get(id) ?? id : "—");

  return (
    <div className="space-y-4">
      <div className="surface relative overflow-hidden rounded-2xl">
        <div
          className={cn(
            "absolute inset-x-0 top-0 h-0.5",
            state.match.status === "live"
              ? "bg-gradient-to-r from-transparent via-[var(--danger)]/80 to-transparent"
              : "bg-gradient-to-r from-transparent via-[var(--primary)]/50 to-transparent",
          )}
        />
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] px-4 py-3 sm:px-5">
          <div className="flex min-w-0 items-center gap-2.5">
            {variant === "console" ? (
              <Button asChild variant="ghost" size="icon-sm">
                <Link href="/matches" aria-label="Back to matches">
                  <ArrowLeft />
                </Link>
              </Button>
            ) : (
              <span className="flex size-8 items-center justify-center rounded-lg bg-[var(--primary)]/10 text-[var(--primary)]">
                <Radio className="size-4" />
              </span>
            )}
            <div className="min-w-0">
              <p className="flex items-center gap-2 truncate text-sm font-semibold text-white">
                {state.match.title}
                <StatusPill status={state.match.status} />
              </p>
              <p className="mt-0.5 flex items-center gap-2 truncate text-[10px] text-[var(--muted)]">
                <MapPin className="size-3" /> {state.match.venue} ·{" "}
                {formatDate(state.match.matchDate)}
                {state.match.tournamentName ? ` · ${state.match.tournamentName}` : ""}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {variant === "console" ? (
              <>
                <span className="hidden items-center gap-1.5 text-[10px] uppercase tracking-widest text-[var(--muted)] sm:flex">
                  <span
                    className={cn(
                      "size-1.5 rounded-full",
                      connected ? "bg-[var(--success)]" : "bg-[var(--warning)]",
                    )}
                  />
                  {connected ? "Synced" : "Reconnecting"}
                </span>
                <Button asChild variant="ghost" size="sm">
                  <Link href={`/live/${state.match.shareCode}`} target="_blank">
                    <ExternalLink /> Public
                  </Link>
                </Button>
              </>
            ) : null}
            {actions}
          </div>
        </div>

        <div className="p-4 sm:p-5">
          {computation && current && battingTeam ? (
            <>
              <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
                <div className="flex items-start gap-4">
                  <TeamMark
                    name={battingTeam.name}
                    shortName={battingTeam.shortName}
                    primaryColor={battingTeam.primaryColor}
                    size="lg"
                  />
                  <div>
                    <p className="eyebrow">
                      Innings {current.inningsNumber} · {battingTeam.shortName} batting
                    </p>
                    <p className="num mt-1 text-4xl font-semibold leading-none text-white score-glow sm:text-5xl">
                      {computation.runs}
                      <span className="text-[var(--muted)]">/{computation.wickets}</span>
                    </p>
                    <p className="mt-1.5 text-xs text-[var(--muted)]">
                      <span className="num text-[#c6d3e6]">{computation.oversText}</span> overs
                      {" · "}CRR <span className="num text-[#c6d3e6]">{computation.currentRunRate.toFixed(2)}</span>
                      {" · "}
                      target {computation.target ?? "—"}
                    </p>
                  </div>
                </div>

                <div className="min-w-0 flex-1 space-y-2 sm:max-w-xs">
                  <InningsStrip state={state} current={computation} />
                  {computation.target ? (
                    <p className="text-[11px] text-[var(--muted)]">
                      {computation.isComplete
                        ? computation.runs >= computation.target
                          ? `${battingTeam.shortName} won`
                          : `${bowlingTeam?.shortName ?? "Bowling side"} won`
                        : `${battingTeam.shortName} need ${computation.requiredRuns} from ${computation.requiredBalls} balls`}
                      {!computation.isComplete && computation.requiredRunRate !== null ? (
                        <span className="ml-2 text-[#c6d3e6]">
                          RRR {computation.requiredRunRate.toFixed(2)}
                        </span>
                      ) : null}
                    </p>
                  ) : null}
                  {state.match.resultText ? (
                    <p className="flex items-start gap-1.5 text-[11px] font-medium text-[var(--primary)]">
                      <Trophy className="mt-0.5 size-3.5 shrink-0" />
                      {state.match.resultText}
                    </p>
                  ) : null}
                </div>
              </div>

              <div className="mt-4 grid gap-2 sm:grid-cols-2">
                <BatterCell
                  name={batterName(computation.strikerId)}
                  line={striker}
                  isStriker
                />
                <BatterCell
                  name={batterName(computation.nonStrikerId)}
                  line={nonStriker}
                  isStriker={false}
                />
              </div>

              <div className="mt-3 grid gap-3 sm:grid-cols-[1fr_auto] sm:items-center">
                <CurrentBowlerCard
                  name={batterName(computation.bowlerId)}
                  line={bowler}
                  ballsPerOver={state.match.ballsPerOver}
                  onChange={variant === "console" ? onChangeBowler : undefined}
                />

                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="eyebrow mr-1">This over</span>
                  {overDeliveries.length === 0 ? (
                    <span className="rounded-md border border-dashed border-white/10 px-2 py-1 text-[10px] text-[var(--muted)]">
                      New over
                    </span>
                  ) : (
                    overDeliveries.map((delivery) => {
                      const chip = deliveryChip(delivery);
                      return (
                        <span
                          key={`${delivery.delivery.sequence}`}
                          className={cn(
                            "num flex h-7 min-w-7 items-center justify-center rounded-md border px-1.5 text-[10px] font-bold",
                            chip.tone,
                          )}
                        >
                          {chip.label}
                        </span>
                      );
                    })
                  )}
                </div>
              </div>

              {computation.freeHit ? (
                <div className="mt-3 flex items-center gap-2 rounded-lg border border-[var(--warning)]/30 bg-[var(--warning)]/[0.08] px-3 py-2 text-[11px] font-semibold text-[var(--warning)]">
                  <span className="live-dot" style={{ background: "var(--warning)" }} /> Free
                  hit — the next delivery cannot dismiss the batter except by run out,
                  obstruction or hitting the ball twice.
                </div>
              ) : null}
            </>
          ) : (
            <div className="flex flex-col items-center justify-center gap-3 py-8 text-center">
              <Badge variant="outline">
                {state.match.status === "completed" ? "Match complete" : "Innings break"}
              </Badge>
              <p className="text-lg font-semibold text-white">
                {state.match.resultText ??
                  (state.match.status === "innings_break"
                    ? "The next innings is ready to begin."
                    : "No innings in progress.")}
              </p>
              <InningsStrip state={state} current={null} />
              {variant === "public" ? (
                <Button asChild variant="secondary" size="sm">
                  <Link href={`/live/${state.match.shareCode}/scorecard`}>
                    View full scorecard
                  </Link>
                </Button>
              ) : null}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
