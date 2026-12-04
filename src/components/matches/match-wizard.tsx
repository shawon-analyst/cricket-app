"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CircleAlert,
  Loader2,
  Minus,
  Plus,
  Sparkles,
  Trophy,
} from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import {
  FORMAT_META,
  presetFor,
  type MatchFormat,
} from "@/cricket-engine";
import { apiFetch, errorMessage } from "@/lib/client-api";
import { cn } from "@/lib/utils";

const STEPS = ["Teams", "Match", "Toss", "Start"] as const;
const MIN_PLAYERS = 2;
const MAX_PLAYERS = 11;

function todayIso() {
  const now = new Date();
  const offset = now.getTimezoneOffset() * 60_000;
  return new Date(now.getTime() - offset).toISOString().slice(0, 10);
}

function defaultOvers(format: MatchFormat): number | null {
  return presetFor(format).oversPerInnings;
}

interface SideState {
  name: string;
  count: number;
  players: string[];
}

function makeSide(count = 11): SideState {
  return { name: "", count, players: Array.from({ length: count }, () => "") };
}

function resizeSide(side: SideState, count: number): SideState {
  const next = Math.min(MAX_PLAYERS, Math.max(MIN_PLAYERS, count));
  const players = Array.from({ length: next }, (_, index) => side.players[index] ?? "");
  return { ...side, count: next, players };
}

function sideProblems(side: SideState, label: string): string[] {
  const problems: string[] = [];
  if (side.name.trim().length < 2) problems.push(`Enter a name for ${label}.`);
  if (side.players.some((name) => name.trim().length < 2)) {
    problems.push(`${label} has an empty player name.`);
  }
  const names = side.players.map((name) => name.trim().toLowerCase());
  if (new Set(names).size !== names.length) {
    problems.push(`${label} has duplicate player names.`);
  }
  return problems;
}

function SideEditor({
  side,
  label,
  accent,
  onChange,
}: {
  side: SideState;
  label: string;
  accent: string;
  onChange: (next: SideState) => void;
}) {
  return (
    <section className="space-y-4 rounded-2xl border border-[var(--border)] bg-white/[0.02] p-4">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <span
            className="size-2.5 rounded-full"
            style={{ backgroundColor: accent }}
            aria-hidden
          />
          <p className="text-sm font-semibold text-white">{label}</p>
        </div>
        <Badge variant="outline">{side.count} players</Badge>
      </div>

      <div className="space-y-2">
        <Label htmlFor={`${label}-name`}>Team name</Label>
        <Input
          id={`${label}-name`}
          value={side.name}
          placeholder={label === "Team A" ? "e.g. Riverside CC" : "e.g. Northside XI"}
          className="h-12 text-base"
          onChange={(event) => onChange({ ...side, name: event.target.value })}
        />
      </div>

      <div className="flex items-center justify-between gap-3">
        <Label>Playing players</Label>
        <div className="flex items-center gap-1">
          <Button
            type="button"
            variant="secondary"
            size="icon"
            aria-label={`Remove a player from ${label}`}
            disabled={side.count <= MIN_PLAYERS}
            onClick={() => onChange(resizeSide(side, side.count - 1))}
          >
            <Minus />
          </Button>
          <span className="num w-10 text-center text-base font-semibold text-white">
            {side.count}
          </span>
          <Button
            type="button"
            variant="secondary"
            size="icon"
            aria-label={`Add a player to ${label}`}
            disabled={side.count >= MAX_PLAYERS}
            onClick={() => onChange(resizeSide(side, side.count + 1))}
          >
            <Plus />
          </Button>
        </div>
      </div>
      <p className="text-[11px] leading-relaxed text-[var(--muted)]">
        {side.count} players means a maximum of{" "}
        <span className="font-semibold text-[var(--primary)]">{side.count - 1} wickets</span>.
      </p>

      <div className="grid gap-2 sm:grid-cols-2">
        {side.players.map((player, index) => (
          <div key={index} className="relative">
            <span className="pointer-events-none absolute left-3 top-1/2 w-5 -translate-y-1/2 text-[11px] font-semibold text-[#5b6880]">
              {index + 1}
            </span>
            <Input
              value={player}
              placeholder={`Player ${index + 1}`}
              autoComplete="off"
              className="h-11 pl-9"
              aria-label={`${label} player ${index + 1}`}
              onChange={(event) => {
                const players = side.players.slice();
                players[index] = event.target.value;
                onChange({ ...side, players });
              }}
            />
          </div>
        ))}
      </div>
    </section>
  );
}

interface CustomState {
  ballsPerOver: number;
  totalInnings: number;
  maxWicketsMode: "auto" | "manual";
  homeMaxWickets: number | null;
  awayMaxWickets: number | null;
  widePenalty: number;
  noBallPenalty: number;
  widesCountAsLegalBall: boolean;
  noBallsCountAsLegalBall: boolean;
  freeHitAfterNoBall: boolean;
  byesEnabled: boolean;
  legByesEnabled: boolean;
  penaltyRunsEnabled: boolean;
  runOutEnabled: boolean;
  maxOversPerBowler: number | null;
  allowConsecutiveOvers: boolean;
  powerplayEnabled: boolean;
  powerplayOvers: number | null;
  declarationEnabled: boolean;
  followOnEnabled: boolean;
  followOnLead: number;
  allowRetiredHurt: boolean;
  orderEnabled: boolean;
  inningsOrder: Array<"home" | "away">;
}

function makeCustomState(): CustomState {
  const preset = presetFor("CUSTOM");
  return {
    ballsPerOver: preset.ballsPerOver,
    totalInnings: 2,
    maxWicketsMode: "auto",
    homeMaxWickets: null,
    awayMaxWickets: null,
    widePenalty: preset.widePenalty,
    noBallPenalty: preset.noBallPenalty,
    widesCountAsLegalBall: preset.widesCountAsLegalBall,
    noBallsCountAsLegalBall: preset.noBallsCountAsLegalBall,
    freeHitAfterNoBall: preset.freeHitAfterNoBall,
    byesEnabled: preset.byesEnabled,
    legByesEnabled: preset.legByesEnabled,
    penaltyRunsEnabled: preset.penaltyRunsEnabled,
    runOutEnabled: preset.runOutEnabled,
    maxOversPerBowler: preset.maxOversPerBowler,
    allowConsecutiveOvers: preset.allowConsecutiveOvers,
    powerplayEnabled: preset.powerplayEnabled,
    powerplayOvers: preset.powerplayOvers,
    declarationEnabled: preset.declarationEnabled,
    followOnEnabled: preset.followOnEnabled,
    followOnLead: preset.followOnLead,
    allowRetiredHurt: preset.allowRetiredHurt,
    orderEnabled: false,
    inningsOrder: ["home", "away"],
  };
}

function resizeOrder(order: Array<"home" | "away">, total: number): Array<"home" | "away"> {
  return Array.from(
    { length: total },
    (_, index) => order[index] ?? (index % 2 === 0 ? "home" : "away"),
  );
}

function FieldError({ message }: { message?: string }) {
  if (!message) return null;
  return (
    <p className="flex items-start gap-1.5 text-[11px] leading-relaxed text-[#ff9aa3]">
      <CircleAlert className="mt-0.5 size-3 shrink-0" /> {message}
    </p>
  );
}

function ToggleRow({
  label,
  hint,
  checked,
  onChange,
}: {
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <label className="flex cursor-pointer items-start justify-between gap-3 rounded-xl border border-[var(--border)] bg-white/[0.02] p-3">
      <span className="space-y-0.5">
        <span className="block text-xs font-semibold text-white">{label}</span>
        {hint ? (
          <span className="block text-[10px] leading-relaxed text-[var(--muted)]">
            {hint}
          </span>
        ) : null}
      </span>
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        className="mt-0.5 size-4 shrink-0 accent-[var(--primary)]"
      />
    </label>
  );
}

export function MatchWizard() {
  const router = useRouter();
  const [step, setStep] = React.useState(0);
  const [submitting, setSubmitting] = React.useState(false);

  const [home, setHome] = React.useState<SideState>(() => makeSide());
  const [away, setAway] = React.useState<SideState>(() => makeSide());

  const [format, setFormat] = React.useState<MatchFormat>("T20");
  const [overs, setOvers] = React.useState<number | null>(20);
  const [inningsPerTeam, setInningsPerTeam] = React.useState(1);
  const [custom, setCustom] = React.useState<CustomState>(makeCustomState);
  const [matchDate, setMatchDate] = React.useState(todayIso());
  const [venue, setVenue] = React.useState("");
  const [title, setTitle] = React.useState("");

  const [tossWinner, setTossWinner] = React.useState<"home" | "away">("home");
  const [tossDecision, setTossDecision] = React.useState<"bat" | "field">("bat");

  function chooseFormat(next: MatchFormat) {
    setFormat(next);
    setOvers(defaultOvers(next));
    setInningsPerTeam(presetFor(next).inningsPerTeam);
    if (next === "CUSTOM") setCustom(makeCustomState());
  }

  const homeCap = Math.max(1, home.count - 1);
  const awayCap = Math.max(1, away.count - 1);
  const maxWickets = Math.max(homeCap, awayCap);

  function updateCustom(patch: Partial<CustomState>) {
    setCustom((current) => ({ ...current, ...patch }));
  }

  function setTotalInnings(total: number) {
    const safe = Number.isFinite(total) ? Math.max(1, Math.min(8, Math.round(total))) : 1;
    setCustom((current) => ({
      ...current,
      totalInnings: safe,
      inningsOrder: resizeOrder(current.inningsOrder, safe),
    }));
  }

  const teamProblems = [
    ...sideProblems(home, "Team A"),
    ...sideProblems(away, "Team B"),
    ...(home.name.trim().toLowerCase() === away.name.trim().toLowerCase() &&
    home.name.trim().length >= 2
      ? ["The two teams need different names."]
      : []),
  ];

  const customProblems = (() => {
    if (format !== "CUSTOM") return [] as Array<{ field: string; message: string }>;
    const list: Array<{ field: string; message: string }> = [];
    if (overs !== null && (!Number.isInteger(overs) || overs < 1)) {
      list.push({ field: "overs", message: "Overs must be a positive whole number." });
    }
    if (
      !Number.isInteger(custom.ballsPerOver) ||
      custom.ballsPerOver < 1 ||
      custom.ballsPerOver > 12
    ) {
      list.push({
        field: "ballsPerOver",
        message: "Balls per over must be a whole number between 1 and 12.",
      });
    }
    if (
      !Number.isInteger(custom.totalInnings) ||
      custom.totalInnings < 1 ||
      custom.totalInnings > 8
    ) {
      list.push({
        field: "totalInnings",
        message: "Total innings must be a whole number between 1 and 8.",
      });
    }
    if (custom.maxWicketsMode === "manual") {
      const homeValue = custom.homeMaxWickets ?? homeCap;
      const awayValue = custom.awayMaxWickets ?? awayCap;
      if (!Number.isInteger(homeValue) || homeValue < 1 || homeValue > homeCap) {
        list.push({
          field: "homeMaxWickets",
          message: `Team A maximum wickets cannot exceed ${homeCap} for ${home.count} players.`,
        });
      }
      if (!Number.isInteger(awayValue) || awayValue < 1 || awayValue > awayCap) {
        list.push({
          field: "awayMaxWickets",
          message: `Team B maximum wickets cannot exceed ${awayCap} for ${away.count} players.`,
        });
      }
    }
    if (custom.powerplayEnabled) {
      if (
        custom.powerplayOvers === null ||
        !Number.isInteger(custom.powerplayOvers) ||
        custom.powerplayOvers < 1
      ) {
        list.push({
          field: "powerplayOvers",
          message: "Powerplay overs must be a positive whole number.",
        });
      } else if (overs !== null && custom.powerplayOvers > overs) {
        list.push({
          field: "powerplayOvers",
          message: "Powerplay overs cannot exceed the innings over limit.",
        });
      }
    }
    if (custom.maxOversPerBowler !== null) {
      if (
        !Number.isInteger(custom.maxOversPerBowler) ||
        custom.maxOversPerBowler < 1
      ) {
        list.push({
          field: "maxOversPerBowler",
          message: "Bowler over quota must be a positive whole number, or unlimited.",
        });
      } else if (overs !== null && custom.maxOversPerBowler > overs) {
        list.push({
          field: "maxOversPerBowler",
          message: "Bowler over quota cannot exceed the innings over limit.",
        });
      }
    }
    if (custom.followOnEnabled && custom.totalInnings < 4) {
      list.push({
        field: "followOnEnabled",
        message: "Follow-on needs at least four total innings.",
      });
    }
    if (custom.declarationEnabled && custom.totalInnings < 4) {
      list.push({
        field: "declarationEnabled",
        message: "Declarations need at least four total innings.",
      });
    }
    if (custom.orderEnabled) {
      const order = custom.inningsOrder;
      if (order.length !== custom.totalInnings) {
        list.push({
          field: "inningsOrder",
          message: `Batting order needs exactly ${custom.totalInnings} innings.`,
        });
      }
      if (custom.totalInnings >= 2 && (!order.includes("home") || !order.includes("away"))) {
        list.push({
          field: "inningsOrder",
          message: "Both teams must bat at least once.",
        });
      }
    }
    return list;
  })();

  const matchProblems = (() => {
    const list: string[] = [];
    if (!/^\d{4}-\d{2}-\d{2}$/.test(matchDate)) list.push("Choose a valid match date.");
    if (overs !== null && (!Number.isInteger(overs) || overs < 1)) {
      list.push("Overs must be a positive whole number, or unlimited.");
    }
    if (format === "CUSTOM") {
      list.push(...customProblems.map((problem) => problem.message));
    } else if (![1, 2].includes(inningsPerTeam)) {
      list.push("Choose one or two innings per team.");
    }
    return Array.from(new Set(list));
  })();

  const customError = (field: string) =>
    customProblems.find((problem) => problem.field === field)?.message;

  const stepProblems =
    step === 0 ? teamProblems : step === 1 ? matchProblems : [];

  const tossWinnerName =
    tossWinner === "home" ? home.name.trim() || "Team A" : away.name.trim() || "Team B";
  const orderedFirstSide =
    format === "CUSTOM" && custom.orderEnabled ? custom.inningsOrder[0] : null;
  const homeBatsFirst = orderedFirstSide
    ? orderedFirstSide === "home"
    : (tossWinner === "home" && tossDecision === "bat") ||
      (tossWinner === "away" && tossDecision === "field");
  const battingFirst = homeBatsFirst
    ? home.name.trim() || "Team A"
    : away.name.trim() || "Team B";
  const fieldingFirst = homeBatsFirst
    ? away.name.trim() || "Team B"
    : home.name.trim() || "Team A";
  const battingSide = homeBatsFirst ? home : away;
  const fieldingSide = homeBatsFirst ? away : home;

  async function submit() {
    if (teamProblems.length > 0) {
      toast.error(teamProblems[0]);
      setStep(0);
      return;
    }
    if (matchProblems.length > 0) {
      toast.error(matchProblems[0]);
      setStep(1);
      return;
    }
    setSubmitting(true);
    try {
      const customPayload =
        format === "CUSTOM"
          ? {
              ...custom,
              maxWickets:
                custom.maxWicketsMode === "manual"
                  ? Math.max(
                      custom.homeMaxWickets ?? homeCap,
                      custom.awayMaxWickets ?? awayCap,
                    )
                  : maxWickets,
              homeMaxWickets:
                custom.maxWicketsMode === "manual"
                  ? custom.homeMaxWickets ?? homeCap
                  : null,
              awayMaxWickets:
                custom.maxWicketsMode === "manual"
                  ? custom.awayMaxWickets ?? awayCap
                  : null,
              inningsOrder: custom.orderEnabled
                ? custom.inningsOrder.slice(0, custom.totalInnings)
                : null,
              inningsPerTeam: Math.max(1, Math.ceil(custom.totalInnings / 2)),
              oversPerInnings: overs,
              orderEnabled: undefined,
            }
          : undefined;

      const result = await apiFetch<{ matchId: string }>("/api/matches/quick", {
        method: "POST",
        body: JSON.stringify({
          home: {
            name: home.name.trim(),
            players: home.players.map((name) => name.trim()),
          },
          away: {
            name: away.name.trim(),
            players: away.players.map((name) => name.trim()),
          },
          title: title.trim() || undefined,
          format,
          matchDate,
          venue: venue.trim() || undefined,
          oversPerInnings: overs,
          inningsPerTeam:
            format === "CUSTOM"
              ? Math.max(1, Math.ceil(custom.totalInnings / 2))
              : inningsPerTeam,
          custom: customPayload,
          tossWinner,
          tossDecision,
        }),
      });
      toast.success("Match started. First ball is ready.");
      router.push(`/matches/${result.matchId}/live`);
      router.refresh();
    } catch (error) {
      toast.error(errorMessage(error));
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-5 pb-24 lg:pb-0">
      <PageHeader
        eyebrow="New fixture"
        title="Start a match"
        description="Name the teams, list the players, pick a format and the toss. That is all it takes."
      />

      <ol className="grid grid-cols-4 gap-1.5">
        {STEPS.map((label, index) => (
          <li key={label}>
            <button
              type="button"
              onClick={() => {
                if (index < step) setStep(index);
              }}
              className={cn(
                "flex w-full items-center justify-center gap-1.5 rounded-xl border px-2 py-2.5 transition",
                index === step
                  ? "border-[var(--primary)]/35 bg-[var(--primary)]/[0.07]"
                  : index < step
                    ? "border-[var(--border)] bg-white/[0.02]"
                    : "border-[var(--border)] bg-transparent opacity-60",
              )}
            >
              <span
                className={cn(
                  "flex size-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold",
                  index === step
                    ? "bg-[var(--primary)] text-[var(--primary-foreground)]"
                    : index < step
                      ? "bg-[var(--success)]/15 text-[var(--success)]"
                      : "bg-white/[0.06] text-[var(--muted)]",
                )}
              >
                {index < step ? <Check className="size-3" /> : index + 1}
              </span>
              <span className="truncate text-[11px] font-semibold text-white sm:text-xs">
                {label}
              </span>
            </button>
          </li>
        ))}
      </ol>

      <Card>
        <CardContent className="p-4 sm:p-6">
          {step === 0 ? (
            <div className="space-y-4">
              <div className="space-y-1">
                <p className="eyebrow">Step 1</p>
                <h2 className="text-lg font-semibold text-white">Teams & players</h2>
                <p className="text-xs leading-relaxed text-[var(--muted)]">
                  Each team is saved to your workspace automatically. Change the player
                  count independently — wickets are calculated from the lineup.
                </p>
              </div>
              <SideEditor
                side={home}
                label="Team A"
                accent="#C8FF4D"
                onChange={setHome}
              />
              <SideEditor
                side={away}
                label="Team B"
                accent="#5CC8FF"
                onChange={setAway}
              />
            </div>
          ) : null}

          {step === 1 ? (
            <div className="space-y-5">
              <div className="space-y-1">
                <p className="eyebrow">Step 2</p>
                <h2 className="text-lg font-semibold text-white">Match configuration</h2>
                <p className="text-xs leading-relaxed text-[var(--muted)]">
                  Presets follow the Laws of Cricket. Everything stays editable.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {FORMAT_META.map((meta) => (
                  <button
                    key={meta.format}
                    type="button"
                    onClick={() => chooseFormat(meta.format)}
                    className={cn(
                      "rounded-xl border p-3 text-left transition",
                      format === meta.format
                        ? "border-[var(--primary)]/40 bg-[var(--primary)]/[0.07]"
                        : "border-[var(--border)] bg-white/[0.02] hover:border-[var(--border-strong)]",
                    )}
                  >
                    <div className="flex items-center justify-between">
                      <span
                        className="text-xs font-bold uppercase tracking-[0.14em]"
                        style={{ color: meta.accent }}
                      >
                        {meta.label}
                      </span>
                      {format === meta.format ? (
                        <Check className="size-3.5 text-[var(--primary)]" />
                      ) : null}
                    </div>
                    <p className="mt-1.5 text-[10px] leading-relaxed text-[var(--muted)]">
                      {meta.description}
                    </p>
                  </button>
                ))}
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="overs">Overs per innings</Label>
                  <Input
                    id="overs"
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={999}
                    value={overs ?? ""}
                    placeholder="Unlimited"
                    className="h-12"
                    onChange={(event) => {
                      const raw = event.target.value;
                      setOvers(raw === "" ? null : Number(raw));
                    }}
                  />
                  <p className="text-[10px] text-[var(--muted)]">
                    Leave empty for an unlimited-overs match.
                  </p>
                  <FieldError message={customError("overs")} />
                </div>
                <div className="space-y-2">
                  <Label>{format === "CUSTOM" ? "Total innings" : "Innings per team"}</Label>
                  {format === "CUSTOM" ? (
                    <>
                      <Input
                        id="total-innings"
                        type="number"
                        inputMode="numeric"
                        min={1}
                        max={8}
                        value={custom.totalInnings}
                        className="h-12"
                        onChange={(event) => setTotalInnings(Number(event.target.value))}
                      />
                      <p className="text-[10px] text-[var(--muted)]">
                        {Math.max(1, Math.ceil(custom.totalInnings / 2))} innings per team,
                        {" "}
                        {custom.totalInnings} scheduled.
                      </p>
                      <FieldError message={customError("totalInnings")} />
                    </>
                  ) : (
                    <>
                      <div className="grid grid-cols-2 gap-2">
                        {[1, 2].map((value) => (
                          <button
                            key={value}
                            type="button"
                            onClick={() => setInningsPerTeam(value)}
                            className={cn(
                              "h-12 rounded-xl border text-xs font-semibold transition",
                              inningsPerTeam === value
                                ? "border-[var(--primary)]/40 bg-[var(--primary)]/[0.08] text-[var(--primary)]"
                                : "border-[var(--border)] text-[var(--muted)] hover:border-[var(--border-strong)]",
                            )}
                          >
                            {value === 1 ? "One" : "Two"}
                          </button>
                        ))}
                      </div>
                      <p className="text-[10px] text-[var(--muted)]">
                        {inningsPerTeam * 2} total innings.
                      </p>
                    </>
                  )}
                </div>
                <div className="space-y-2">
                  <Label htmlFor="date">Match date</Label>
                  <Input
                    id="date"
                    type="date"
                    value={matchDate}
                    className="h-12"
                    onChange={(event) => setMatchDate(event.target.value)}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="venue">Venue (optional)</Label>
                  <Input
                    id="venue"
                    value={venue}
                    placeholder="Ground / city"
                    className="h-12"
                    onChange={(event) => setVenue(event.target.value)}
                  />
                </div>
                <div className="space-y-2 sm:col-span-2">
                  <Label htmlFor="title">Match title (optional)</Label>
                  <Input
                    id="title"
                    value={title}
                    placeholder={
                      home.name && away.name
                        ? `${home.name} vs ${away.name}`
                        : "Generated from the team names"
                    }
                    className="h-12"
                    onChange={(event) => setTitle(event.target.value)}
                  />
                </div>
              </div>

              {format === "CUSTOM" ? (
                <div className="space-y-4 rounded-2xl border border-[#A78BFA]/25 bg-[#A78BFA]/[0.04] p-4">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold text-white">Custom builder</p>
                      <p className="mt-0.5 text-[11px] leading-relaxed text-[var(--muted)]">
                        Every value starts from the Laws of Cricket. Only change what your
                        competition needs.
                      </p>
                    </div>
                    <Badge variant="outline" className="border-[#A78BFA]/40 text-[#c4b5fd]">
                      Flexible
                    </Badge>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-2">
                      <Label htmlFor="balls-per-over">Balls per over</Label>
                      <Input
                        id="balls-per-over"
                        type="number"
                        inputMode="numeric"
                        min={1}
                        max={12}
                        value={custom.ballsPerOver}
                        className="h-11"
                        onChange={(event) =>
                          updateCustom({ ballsPerOver: Number(event.target.value) })
                        }
                      />
                      <FieldError message={customError("ballsPerOver")} />
                    </div>
                    <div className="space-y-2">
                      <Label>Maximum wickets</Label>
                      <div className="grid grid-cols-2 gap-2">
                        {(["auto", "manual"] as const).map((mode) => (
                          <button
                            key={mode}
                            type="button"
                            onClick={() =>
                              updateCustom({
                                maxWicketsMode: mode,
                                homeMaxWickets: mode === "manual" ? homeCap : null,
                                awayMaxWickets: mode === "manual" ? awayCap : null,
                              })
                            }
                            className={cn(
                              "h-11 rounded-xl border text-xs font-semibold capitalize transition",
                              custom.maxWicketsMode === mode
                                ? "border-[#A78BFA]/50 bg-[#A78BFA]/[0.12] text-[#ddd6fe]"
                                : "border-[var(--border)] text-[var(--muted)] hover:border-[var(--border-strong)]",
                            )}
                          >
                            {mode === "auto" ? "Auto (lineup - 1)" : "Manual"}
                          </button>
                        ))}
                      </div>
                    </div>
                    {custom.maxWicketsMode === "manual" ? (
                      <>
                        <div className="space-y-2">
                          <Label htmlFor="home-max-wickets">
                            Team A max wickets (max {homeCap})
                          </Label>
                          <Input
                            id="home-max-wickets"
                            type="number"
                            inputMode="numeric"
                            min={1}
                            max={homeCap}
                            value={custom.homeMaxWickets ?? homeCap}
                            className="h-11"
                            onChange={(event) =>
                              updateCustom({ homeMaxWickets: Number(event.target.value) })
                            }
                          />
                          <FieldError message={customError("homeMaxWickets")} />
                        </div>
                        <div className="space-y-2">
                          <Label htmlFor="away-max-wickets">
                            Team B max wickets (max {awayCap})
                          </Label>
                          <Input
                            id="away-max-wickets"
                            type="number"
                            inputMode="numeric"
                            min={1}
                            max={awayCap}
                            value={custom.awayMaxWickets ?? awayCap}
                            className="h-11"
                            onChange={(event) =>
                              updateCustom({ awayMaxWickets: Number(event.target.value) })
                            }
                          />
                          <FieldError message={customError("awayMaxWickets")} />
                        </div>
                      </>
                    ) : null}
                  </div>

                  <div className="space-y-2">
                    <Label>Scoring rules</Label>
                    <div className="grid gap-2 sm:grid-cols-2">
                      <div className="space-y-1.5">
                        <Label htmlFor="wide-penalty" className="text-[11px] text-[var(--muted)]">
                          Wide penalty runs
                        </Label>
                        <Input
                          id="wide-penalty"
                          type="number"
                          min={1}
                          max={10}
                          value={custom.widePenalty}
                          className="h-10"
                          onChange={(event) =>
                            updateCustom({ widePenalty: Number(event.target.value) })
                          }
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="noball-penalty" className="text-[11px] text-[var(--muted)]">
                          No-ball penalty runs
                        </Label>
                        <Input
                          id="noball-penalty"
                          type="number"
                          min={0}
                          max={10}
                          value={custom.noBallPenalty}
                          className="h-10"
                          onChange={(event) =>
                            updateCustom({ noBallPenalty: Number(event.target.value) })
                          }
                        />
                      </div>
                    </div>
                    <div className="grid gap-2 sm:grid-cols-2">
                      <ToggleRow
                        label="Free hit after a no-ball"
                        checked={custom.freeHitAfterNoBall}
                        onChange={(value) => updateCustom({ freeHitAfterNoBall: value })}
                      />
                      <ToggleRow
                        label="Allow consecutive overs"
                        checked={custom.allowConsecutiveOvers}
                        onChange={(value) => updateCustom({ allowConsecutiveOvers: value })}
                      />
                      <ToggleRow
                        label="Wides count as legal balls"
                        checked={custom.widesCountAsLegalBall}
                        onChange={(value) => updateCustom({ widesCountAsLegalBall: value })}
                      />
                      <ToggleRow
                        label="No-balls count as legal balls"
                        checked={custom.noBallsCountAsLegalBall}
                        onChange={(value) => updateCustom({ noBallsCountAsLegalBall: value })}
                      />
                      <ToggleRow
                        label="Allow byes"
                        checked={custom.byesEnabled}
                        onChange={(value) => updateCustom({ byesEnabled: value })}
                      />
                      <ToggleRow
                        label="Allow leg byes"
                        checked={custom.legByesEnabled}
                        onChange={(value) => updateCustom({ legByesEnabled: value })}
                      />
                      <ToggleRow
                        label="Allow penalty runs"
                        checked={custom.penaltyRunsEnabled}
                        onChange={(value) => updateCustom({ penaltyRunsEnabled: value })}
                      />
                      <ToggleRow
                        label="Allow run outs"
                        checked={custom.runOutEnabled}
                        onChange={(value) => updateCustom({ runOutEnabled: value })}
                      />
                    </div>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="bowler-quota" className="text-[11px] text-[var(--muted)]">
                        Bowler over quota
                      </Label>
                      <Input
                        id="bowler-quota"
                        type="number"
                        min={1}
                        value={custom.maxOversPerBowler ?? ""}
                        placeholder="Unlimited"
                        className="h-10"
                        onChange={(event) =>
                          updateCustom({
                            maxOversPerBowler:
                              event.target.value === "" ? null : Number(event.target.value),
                          })
                        }
                      />
                      <FieldError message={customError("maxOversPerBowler")} />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="follow-on-lead" className="text-[11px] text-[var(--muted)]">
                        Follow-on lead
                      </Label>
                      <Input
                        id="follow-on-lead"
                        type="number"
                        min={1}
                        max={999}
                        value={custom.followOnLead}
                        className="h-10"
                        disabled={!custom.followOnEnabled}
                        onChange={(event) =>
                          updateCustom({ followOnLead: Number(event.target.value) })
                        }
                      />
                    </div>
                  </div>

                  <details className="rounded-xl border border-[var(--border)] bg-white/[0.02] p-3">
                    <summary className="cursor-pointer text-xs font-semibold text-white">
                      Advanced settings
                    </summary>
                    <div className="mt-3 space-y-3">
                      <div className="grid gap-2 sm:grid-cols-2">
                        <ToggleRow
                          label="Powerplay"
                          hint="Shown on the live console; scoring is unchanged."
                          checked={custom.powerplayEnabled}
                          onChange={(value) =>
                            updateCustom({
                              powerplayEnabled: value,
                              powerplayOvers: value ? custom.powerplayOvers ?? 6 : null,
                            })
                          }
                        />
                        <ToggleRow
                          label="Allow declarations"
                          hint="Only valid with four or more innings."
                          checked={custom.declarationEnabled}
                          onChange={(value) => updateCustom({ declarationEnabled: value })}
                        />
                        <ToggleRow
                          label="Allow follow-on"
                          hint="Only valid with four or more innings."
                          checked={custom.followOnEnabled}
                          onChange={(value) => updateCustom({ followOnEnabled: value })}
                        />
                        <ToggleRow
                          label="Allow retired hurt"
                          checked={custom.allowRetiredHurt}
                          onChange={(value) => updateCustom({ allowRetiredHurt: value })}
                        />
                      </div>
                      {custom.powerplayEnabled ? (
                        <div className="space-y-1.5">
                          <Label
                            htmlFor="powerplay-overs"
                            className="text-[11px] text-[var(--muted)]"
                          >
                            Powerplay overs
                          </Label>
                          <Input
                            id="powerplay-overs"
                            type="number"
                            min={1}
                            value={custom.powerplayOvers ?? ""}
                            className="h-10"
                            onChange={(event) =>
                              updateCustom({
                                powerplayOvers:
                                  event.target.value === ""
                                    ? null
                                    : Number(event.target.value),
                              })
                            }
                          />
                          <FieldError message={customError("powerplayOvers")} />
                        </div>
                      ) : null}
                      <FieldError message={customError("followOnEnabled")} />
                      <FieldError message={customError("declarationEnabled")} />

                      <div className="space-y-2">
                        <ToggleRow
                          label="Set batting order"
                          hint="Choose which side bats in each scheduled innings."
                          checked={custom.orderEnabled}
                          onChange={(value) =>
                            updateCustom({
                              orderEnabled: value,
                              inningsOrder: value
                                ? resizeOrder(custom.inningsOrder, custom.totalInnings)
                                : custom.inningsOrder,
                            })
                          }
                        />
                        {custom.orderEnabled ? (
                          <div className="grid gap-2 sm:grid-cols-2">
                            {custom.inningsOrder
                              .slice(0, custom.totalInnings)
                              .map((side, index) => (
                                <div
                                  key={index}
                                  className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-white/[0.02] px-3 py-2"
                                >
                                  <span className="text-[11px] font-semibold text-[var(--muted)]">
                                    Innings {index + 1}
                                  </span>
                                  <div className="grid grid-cols-2 gap-1">
                                    {(["home", "away"] as const).map((value) => (
                                      <button
                                        key={value}
                                        type="button"
                                        onClick={() => {
                                          const inningsOrder = [...custom.inningsOrder];
                                          inningsOrder[index] = value;
                                          updateCustom({ inningsOrder });
                                        }}
                                        className={cn(
                                          "rounded-lg border px-2 py-1 text-[10px] font-semibold transition",
                                          side === value
                                            ? "border-[#A78BFA]/50 bg-[#A78BFA]/[0.12] text-[#ddd6fe]"
                                            : "border-[var(--border)] text-[var(--muted)]",
                                        )}
                                      >
                                        {value === "home" ? "Team A" : "Team B"}
                                      </button>
                                    ))}
                                  </div>
                                </div>
                              ))}
                          </div>
                        ) : null}
                        <FieldError message={customError("inningsOrder")} />
                      </div>
                    </div>
                  </details>
                </div>
              ) : null}

              <div className="rounded-xl border border-[var(--border)] bg-white/[0.02] p-3.5 text-[11px] leading-relaxed text-[var(--muted)]">
                <span className="font-semibold text-white">{format}</span> ·{" "}
                {overs === null ? "unlimited overs" : `${overs} overs`} ·{" "}
                {format === "CUSTOM"
                  ? `${custom.totalInnings} total innings`
                  : `${inningsPerTeam} innings per team`}{" "}
                · maximum{" "}
                <span className="font-semibold text-[var(--primary)]">
                  {format === "CUSTOM" && custom.maxWicketsMode === "manual"
                    ? Math.max(
                        custom.homeMaxWickets ?? homeCap,
                        custom.awayMaxWickets ?? awayCap,
                      )
                    : maxWickets}{" "}
                  wickets
                </span>{" "}
                for the larger lineup.
              </div>
            </div>
          ) : null}

          {step === 2 ? (
            <div className="space-y-5">
              <div className="space-y-1">
                <p className="eyebrow">Step 3</p>
                <h2 className="text-lg font-semibold text-white">Toss</h2>
                <p className="text-xs leading-relaxed text-[var(--muted)]">
                  Record who won the toss and what they chose. Opening batters and the
                  first bowler are selected automatically from the lineups.
                </p>
              </div>

              <div className="space-y-2">
                <Label>Toss winner</Label>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { value: "home" as const, label: home.name.trim() || "Team A" },
                    { value: "away" as const, label: away.name.trim() || "Team B" },
                  ].map((option) => (
                    <button
                      key={option.value}
                      type="button"
                      onClick={() => setTossWinner(option.value)}
                      className={cn(
                        "min-h-14 rounded-xl border px-3 text-sm font-semibold transition",
                        tossWinner === option.value
                          ? "border-[var(--primary)]/45 bg-[var(--primary)]/[0.08] text-white"
                          : "border-[var(--border)] text-[var(--muted)] hover:border-[var(--border-strong)]",
                      )}
                    >
                      <span className="block truncate">{option.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <Label>Decision</Label>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { value: "bat" as const, label: "Bat first" },
                    { value: "field" as const, label: "Field first" },
                  ].map((option) => (
                    <button
                      key={option.value}
                      type="button"
                      onClick={() => setTossDecision(option.value)}
                      className={cn(
                        "min-h-14 rounded-xl border text-sm font-semibold transition",
                        tossDecision === option.value
                          ? "border-[var(--primary)]/45 bg-[var(--primary)]/[0.08] text-white"
                          : "border-[var(--border)] text-[var(--muted)] hover:border-[var(--border-strong)]",
                      )}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
              </div>

              {orderedFirstSide ? (
                <div className="rounded-xl border border-[#A78BFA]/25 bg-[#A78BFA]/[0.06] p-3.5 text-xs leading-relaxed text-[#c6d3e6]">
                  The Custom batting order sets{" "}
                  <span className="font-semibold text-white">{battingFirst}</span> to bat
                  first. The toss is still recorded for the scorecard.
                </div>
              ) : null}

              <div className="rounded-xl border border-[var(--primary)]/20 bg-[var(--primary)]/[0.05] p-3.5 text-xs leading-relaxed text-[#c6d3e6]">
                <span className="font-semibold text-white">{battingFirst}</span> will bat
                first. <span className="font-semibold text-white">{fieldingFirst}</span>{" "}
                will bowl the first over.
              </div>
            </div>
          ) : null}

          {step === 3 ? (
            <div className="space-y-5">
              <div className="space-y-1">
                <p className="eyebrow">Step 4</p>
                <h2 className="text-lg font-semibold text-white">Confirm & start</h2>
                <p className="text-xs leading-relaxed text-[var(--muted)]">
                  Check the details. Confirming creates the teams, players, match and first
                  innings, then opens live scoring.
                </p>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                {[
                  { side: home, label: "Team A", accent: "#C8FF4D" },
                  { side: away, label: "Team B", accent: "#5CC8FF" },
                ].map(({ side, label, accent }) => (
                  <div
                    key={label}
                    className="rounded-xl border border-[var(--border)] bg-white/[0.02] p-4"
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className="size-2.5 rounded-full"
                        style={{ backgroundColor: accent }}
                      />
                      <p className="text-[10px] uppercase tracking-widest text-[var(--muted)]">
                        {label}
                      </p>
                    </div>
                    <p className="mt-1 text-sm font-semibold text-white">{side.name}</p>
                    <p className="mt-0.5 text-[11px] text-[var(--muted)]">
                      {side.count} players · {side.count - 1} wickets
                    </p>
                    <div className="mt-3 flex flex-wrap gap-1">
                      {side.players.map((player, index) => (
                        <span
                          key={`${player}-${index}`}
                          className="rounded-md border border-white/[0.06] bg-white/[0.03] px-1.5 py-1 text-[10px] text-[#c6d3e6]"
                        >
                          {player}
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
                {[
                  { label: "Format", value: format },
                  {
                    label: "Overs",
                    value: overs === null ? "Unlimited" : `${overs} / innings`,
                  },
                  {
                    label: "Innings",
                    value:
                      format === "CUSTOM"
                        ? `${custom.totalInnings} total`
                        : `${inningsPerTeam * 2} total`,
                  },
                  {
                    label: "Max wickets",
                    value: String(
                      format === "CUSTOM" && custom.maxWicketsMode === "manual"
                        ? Math.max(
                            custom.homeMaxWickets ?? homeCap,
                            custom.awayMaxWickets ?? awayCap,
                          )
                        : maxWickets,
                    ),
                  },
                ].map((item) => (
                  <div
                    key={item.label}
                    className="rounded-xl border border-[var(--border)] bg-white/[0.02] p-3"
                  >
                    <p className="text-[10px] uppercase tracking-widest text-[var(--muted)]">
                      {item.label}
                    </p>
                    <p className="mt-1 font-semibold text-white">{item.value}</p>
                  </div>
                ))}
              </div>

              <div className="rounded-xl border border-[var(--border)] bg-white/[0.02] p-4 text-xs leading-relaxed">
                <p className="font-semibold text-white">Toss</p>
                <p className="mt-1 text-[var(--muted)]">
                  {tossWinnerName} won the toss and chose to {tossDecision}.{" "}
                  {battingFirst} bat first.
                </p>
              </div>

              <div className="rounded-xl border border-[var(--primary)]/20 bg-[var(--primary)]/[0.05] p-4 text-xs leading-relaxed text-[#c6d3e6]">
                <p className="flex items-center gap-2 font-semibold text-[var(--primary)]">
                  <Sparkles className="size-3.5" /> Opening line-up
                </p>
                <p className="mt-2 text-[var(--muted)]">
                  {battingFirst}: {battingSide.players[0] || "Player 1"} and{" "}
                  {battingSide.players[1] || "Player 2"} will open.{" "}
                  {fieldingFirst}: {fieldingSide.players[0] || "Player 1"} takes the first
                  over. You can change players from the live console.
                </p>
              </div>

              {teamProblems.length + matchProblems.length > 0 ? (
                <div className="rounded-xl border border-[var(--danger)]/30 bg-[var(--danger)]/[0.06] p-3 text-xs text-[#ff9aa3]">
                  {[...teamProblems, ...matchProblems].map((problem) => (
                    <p key={problem} className="flex items-start gap-2">
                      <CircleAlert className="mt-0.5 size-3.5 shrink-0" /> {problem}
                    </p>
                  ))}
                </div>
              ) : null}
            </div>
          ) : null}

          <div className="mt-6 flex items-center justify-between gap-3 border-t border-[var(--border)] pt-5">
            <Button
              type="button"
              variant="ghost"
              onClick={() => setStep((current) => Math.max(0, current - 1))}
              disabled={step === 0 || submitting}
            >
              <ArrowLeft /> Back
            </Button>
            {step < STEPS.length - 1 ? (
              <Button
                type="button"
                onClick={() => {
                  if (stepProblems.length > 0) {
                    toast.error(stepProblems[0]);
                    return;
                  }
                  setStep((current) => Math.min(STEPS.length - 1, current + 1));
                }}
              >
                Continue <ArrowRight />
              </Button>
            ) : (
              <Button
                type="button"
                onClick={submit}
                disabled={submitting || teamProblems.length + matchProblems.length > 0}
              >
                {submitting ? <Loader2 className="animate-spin" /> : <Trophy />}
                {submitting ? "Starting…" : "Start match"}
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="grid grid-cols-2 gap-3 p-4 text-xs sm:grid-cols-4">
          <div>
            <p className="text-[10px] uppercase tracking-widest text-[var(--muted)]">Teams</p>
            <p className="mt-1 truncate font-semibold text-white">
              {home.name || "Team A"} vs {away.name || "Team B"}
            </p>
          </div>
          <div>
            <p className="text-[10px] uppercase tracking-widest text-[var(--muted)]">Format</p>
            <p className="mt-1 font-semibold text-white">{format}</p>
          </div>
          <div>
            <p className="text-[10px] uppercase tracking-widest text-[var(--muted)]">Squads</p>
            <p className="num mt-1 font-semibold text-white">
              {home.count} / {away.count}
            </p>
          </div>
          <div>
            <p className="text-[10px] uppercase tracking-widest text-[var(--muted)]">Wickets</p>
            <p className="num mt-1 font-semibold text-[var(--primary)]">{maxWickets}</p>
          </div>
          <Separator className="col-span-2 sm:col-span-4" />
          <p className="col-span-2 text-[10px] leading-relaxed text-[var(--muted)] sm:col-span-4">
            Teams and players created here are reused in future matches. Match scorecards
            keep their own snapshots, so later profile edits never rewrite history.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
