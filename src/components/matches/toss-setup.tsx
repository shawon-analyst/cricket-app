"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  CircleDot,
  Copy,
  Loader2,
  Lock,
  Radio,
  Trophy,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/page-header";
import { TeamMark } from "@/components/team-mark";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { apiFetch, errorMessage } from "@/lib/client-api";
import { cn, formatDate } from "@/lib/utils";
import type { MatchState } from "@/services/match-state";

function PlayerOption({
  name,
  sub,
  selected,
  onClick,
  disabled,
}: {
  name: string;
  sub?: string;
  selected: boolean;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={cn(
        "flex w-full items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left transition",
        selected
          ? "border-[var(--primary)]/45 bg-[var(--primary)]/[0.08]"
          : "border-[var(--border)] bg-white/[0.02] hover:border-[var(--border-strong)]",
        disabled ? "cursor-not-allowed opacity-40" : "",
      )}
    >
      <span
        className={cn(
          "flex size-4 shrink-0 items-center justify-center rounded-full border",
          selected ? "border-[var(--primary)]" : "border-[var(--border-strong)]",
        )}
      >
        {selected ? <span className="size-2 rounded-full bg-[var(--primary)]" /> : null}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-xs font-semibold text-white">{name}</span>
        {sub ? (
          <span className="block text-[10px] uppercase tracking-wider text-[var(--muted)]">
            {sub}
          </span>
        ) : null}
      </span>
    </button>
  );
}

export function TossSetup({ state }: { state: MatchState }) {
  const router = useRouter();
  const home = state.teams.find((team) => team.side === "home");
  const away = state.teams.find((team) => team.side === "away");
  const [tossWinnerTeamId, setTossWinnerTeamId] = React.useState(
    state.match.homeTeamId,
  );
  const [decision, setDecision] = React.useState<"bat" | "field">("bat");
  const [strikerId, setStrikerId] = React.useState("");
  const [nonStrikerId, setNonStrikerId] = React.useState("");
  const [bowlerId, setBowlerId] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);

  const battingTeamId = React.useMemo(() => {
    const tossWinnerBats = decision === "bat";
    if (tossWinnerTeamId === state.match.homeTeamId) {
      return tossWinnerBats ? state.match.homeTeamId : state.match.awayTeamId;
    }
    return tossWinnerBats ? state.match.awayTeamId : state.match.homeTeamId;
  }, [tossWinnerTeamId, decision, state.match.homeTeamId, state.match.awayTeamId]);

  const bowlingTeamId =
    battingTeamId === state.match.homeTeamId
      ? state.match.awayTeamId
      : state.match.homeTeamId;

  const battingTeam = state.teams.find((team) => team.teamId === battingTeamId);
  const bowlingTeam = state.teams.find((team) => team.teamId === bowlingTeamId);

  const playersFor = React.useCallback(
    (teamId: string) =>
      state.players
        .filter(
          (player) =>
            player.teamId === teamId &&
            player.isPlayingXI &&
            !player.isSubstitute &&
            player.isActive,
        )
        .sort(
          (a, b) =>
            a.battingOrder - b.battingOrder || a.name.localeCompare(b.name),
        ),
    [state.players],
  );

  const battingXI = React.useMemo(
    () => playersFor(battingTeamId),
    [playersFor, battingTeamId],
  );
  const bowlingXI = React.useMemo(
    () => playersFor(bowlingTeamId),
    [playersFor, bowlingTeamId],
  );

  const effectiveStrikerId = battingXI.some((p) => p.playerId === strikerId)
    ? strikerId
    : (battingXI[0]?.playerId ?? "");
  const effectiveNonStrikerId =
    battingXI.some((p) => p.playerId === nonStrikerId) &&
    nonStrikerId !== effectiveStrikerId
      ? nonStrikerId
      : (battingXI.find((p) => p.playerId !== effectiveStrikerId)?.playerId ??
        "");
  const effectiveBowlerId = bowlingXI.some((p) => p.playerId === bowlerId)
    ? bowlerId
    : (bowlingXI[0]?.playerId ?? "");

  const canStart =
    Boolean(effectiveStrikerId) &&
    Boolean(effectiveNonStrikerId) &&
    effectiveStrikerId !== effectiveNonStrikerId &&
    Boolean(effectiveBowlerId) &&
    battingXI.length >= 2 &&
    bowlingXI.length >= 1;

  async function start() {
    if (!canStart) {
      toast.error("Select two opening batters and a bowler.");
      return;
    }
    setSubmitting(true);
    try {
      await apiFetch(`/api/matches/${state.match.id}/start`, {
        method: "POST",
        body: JSON.stringify({
          tossWinnerTeamId,
          tossDecision: decision,
          strikerId: effectiveStrikerId,
          nonStrikerId: effectiveNonStrikerId,
          bowlerId: effectiveBowlerId,
        }),
      });
      toast.success("Match started. Live scoring is ready.");
      router.push(`/matches/${state.match.id}/live`);
      router.refresh();
    } catch (error) {
      toast.error(errorMessage(error));
      setSubmitting(false);
    }
  }

  const publicUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}/live/${state.match.shareCode}`
      : `/live/${state.match.shareCode}`;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={state.match.tournamentName || "Match setup"}
        title={state.match.title}
        description={`${formatDate(state.match.matchDate)} · ${state.match.venue} · ${state.match.format}`}
        actions={
          <>
            <Button asChild variant="secondary">
              <Link href="/matches">
                <ArrowLeft /> Matches
              </Link>
            </Button>
            <Button
              variant="outline"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(publicUrl);
                  toast.success("Public scoreboard link copied.");
                } catch {
                  toast.error("Copy failed. Use the link in the sidebar.");
                }
              }}
            >
              <Copy /> Share link
            </Button>
          </>
        }
      />

      <div className="surface relative overflow-hidden rounded-2xl p-5 sm:p-6">
        <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-[var(--primary)]/60 to-transparent" />
        <div className="flex flex-col items-center justify-between gap-5 sm:flex-row">
          <div className="flex items-center gap-4">
            <TeamMark
              name={home?.name ?? "Home"}
              shortName={home?.shortName}
              primaryColor={home?.primaryColor}
              size="lg"
            />
            <div>
              <p className="text-lg font-semibold text-white">{home?.name}</p>
              <p className="text-[10px] uppercase tracking-[0.18em] text-[var(--muted)]">
                Home · {playersFor(state.match.homeTeamId).length} in XI
              </p>
            </div>
          </div>
          <Badge variant="outline" className="px-4 py-1 text-[10px]">
            VS
          </Badge>
          <div className="flex items-center gap-4 sm:flex-row-reverse sm:text-right">
            <TeamMark
              name={away?.name ?? "Away"}
              shortName={away?.shortName}
              primaryColor={away?.primaryColor}
              size="lg"
            />
            <div>
              <p className="text-lg font-semibold text-white">{away?.name}</p>
              <p className="text-[10px] uppercase tracking-[0.18em] text-[var(--muted)]">
                Away · {playersFor(state.match.awayTeamId).length} in XI
              </p>
            </div>
          </div>
        </div>
        <div className="mt-5 grid gap-2 border-t border-[var(--border)] pt-4 text-[11px] text-[var(--muted)] sm:grid-cols-4">
          <span className="flex items-center gap-1.5">
            <Lock className="size-3" /> Rules lock at start
          </span>
          <span className="flex items-center gap-1.5">
            <Users className="size-3" /> {state.match.maxWickets} wickets
          </span>
          <span className="flex items-center gap-1.5">
            <CircleDot className="size-3" />{" "}
            {state.match.oversPerInnings ? `${state.match.oversPerInnings} overs` : "Unlimited overs"}
          </span>
          <span className="flex items-center gap-1.5">
            <Radio className="size-3" /> Public live view
          </span>
        </div>
      </div>

      <div className="grid gap-4 xl:grid-cols-[1fr_1.4fr]">
        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-sm">
                <Trophy className="size-4 text-[var(--primary)]" /> Toss
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <Label>Who won the toss?</Label>
                <div className="grid grid-cols-2 gap-2">
                  {[home, away].filter(Boolean).map((team) => (
                    <button
                      key={team!.teamId}
                      type="button"
                      onClick={() => setTossWinnerTeamId(team!.teamId)}
                      className={cn(
                        "flex items-center gap-2 rounded-xl border px-3 py-2.5 text-left transition",
                        tossWinnerTeamId === team!.teamId
                          ? "border-[var(--primary)]/45 bg-[var(--primary)]/[0.08]"
                          : "border-[var(--border)] bg-white/[0.02] hover:border-[var(--border-strong)]",
                      )}
                    >
                      <TeamMark
                        name={team!.name}
                        shortName={team!.shortName}
                        primaryColor={team!.primaryColor}
                        size="sm"
                      />
                      <span className="truncate text-xs font-semibold text-white">
                        {team!.name}
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <Label>Decision</Label>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      { value: "bat", label: "Bat first" },
                      { value: "field", label: "Field first" },
                    ] as const
                  ).map((option) => (
                    <button
                      key={option.value}
                      type="button"
                      onClick={() => setDecision(option.value)}
                      className={cn(
                        "rounded-xl border px-3 py-2.5 text-xs font-semibold transition",
                        decision === option.value
                          ? "border-[var(--primary)]/45 bg-[var(--primary)]/[0.08] text-[var(--primary)]"
                          : "border-[var(--border)] text-[var(--muted)] hover:border-[var(--border-strong)]",
                      )}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
              </div>

              <Separator />

              <div className="rounded-xl border border-[var(--border)] bg-white/[0.02] p-3">
                <p className="eyebrow">Innings 1</p>
                <p className="mt-2 text-sm font-semibold text-white">
                  {battingTeam?.name ?? "—"} bat
                </p>
                <p className="mt-0.5 text-[11px] text-[var(--muted)]">
                  {bowlingTeam?.name ?? "—"} in the field
                </p>
              </div>
            </CardContent>
          </Card>

          <div className="rounded-xl border border-[var(--border)] bg-white/[0.02] p-4">
            <p className="eyebrow">Public board</p>
            <p className="mt-2 break-all text-[11px] text-[var(--muted)]">{publicUrl}</p>
            <p className="mt-2 text-[10px] leading-relaxed text-[var(--muted)]">
              Anyone with this link can follow the match read-only. It polls every two
              seconds.
            </p>
          </div>
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="text-sm">Opening line-up</CardTitle>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="space-y-2">
              <Label>Striker · {battingTeam?.shortName}</Label>
              <div className="grid gap-1.5 sm:grid-cols-2">
                {battingXI.map((player) => (
                  <PlayerOption
                    key={player.playerId}
                    name={player.name}
                    sub={player.role.replaceAll("_", " ")}
                    selected={effectiveStrikerId === player.playerId}
                    onClick={() => {
                      setStrikerId(player.playerId);
                      if (nonStrikerId === player.playerId) {
                        setNonStrikerId(
                          battingXI.find((p) => p.playerId !== player.playerId)?.playerId ?? "",
                        );
                      }
                    }}
                  />
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <Label>Non-striker</Label>
              <div className="grid gap-1.5 sm:grid-cols-2">
                {battingXI.map((player) => (
                  <PlayerOption
                    key={player.playerId}
                    name={player.name}
                    sub={player.role.replaceAll("_", " ")}
                    selected={effectiveNonStrikerId === player.playerId}
                    disabled={effectiveStrikerId === player.playerId}
                    onClick={() => setNonStrikerId(player.playerId)}
                  />
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <Label>Opening bowler · {bowlingTeam?.shortName}</Label>
              <div className="grid gap-1.5 sm:grid-cols-2">
                {bowlingXI.map((player) => (
                  <PlayerOption
                    key={player.playerId}
                    name={player.name}
                    sub={player.bowlingStyle.replaceAll("_", " ")}
                    selected={effectiveBowlerId === player.playerId}
                    onClick={() => setBowlerId(player.playerId)}
                  />
                ))}
              </div>
            </div>

            <div className="flex flex-col-reverse gap-2 border-t border-[var(--border)] pt-4 sm:flex-row sm:justify-end">
              <Button asChild variant="ghost">
                <Link href={`/matches/${state.match.id}/edit`}>Edit match</Link>
              </Button>
              <Button onClick={start} disabled={!canStart || submitting} size="lg">
                {submitting ? <Loader2 className="animate-spin" /> : <CircleDot />}
                {submitting ? "Starting…" : "Start match"}
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
