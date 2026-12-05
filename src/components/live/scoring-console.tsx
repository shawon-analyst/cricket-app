"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import {
  ArrowRightLeft,
  Ban,
  ChevronDown,
  CircleAlert,
  CircleDot,
  Flag,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Settings2,
  StickyNote,
  Trophy,
  UserRoundPlus,
} from "lucide-react";
import { toast } from "sonner";
import { LiveBoard, deliveryChip } from "@/components/live/live-board";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  allowedWicketTypes,
  WICKET_LABELS,
  type InningsComputation,
  type WicketType,
} from "@/cricket-engine";
import { apiFetch, errorMessage } from "@/lib/client-api";
import { backupAfterMatch } from "@/lib/native/backup";
import { cn, formatDateTime, oversText, randomKey, titleCase } from "@/lib/utils";
import type { InningsStateDTO, MatchState } from "@/services/match-state";
import type { DeliveryRow, MatchPlayerRow } from "@/lib/db/types";

/* -------------------------------------------------------------------------- */
/*                                  Helpers                                   */
/* -------------------------------------------------------------------------- */

type RequestFn = (
  path: string,
  options?: { method?: "POST" | "PATCH"; body?: unknown; success?: string },
) => Promise<boolean>;

function playerName(players: MatchPlayerRow[], id?: string | null): string {
  if (!id) return "—";
  return players.find((player) => player.playerId === id)?.name ?? id;
}

function playingXi(players: MatchPlayerRow[], teamId: string): MatchPlayerRow[] {
  return players
    .filter(
      (player) =>
        player.teamId === teamId &&
        player.isPlayingXI &&
        !player.isSubstitute &&
        player.isActive,
    )
    .sort(
      (a, b) => a.battingOrder - b.battingOrder || a.name.localeCompare(b.name),
    );
}

function NumberInput({
  value,
  onChange,
  min = 0,
  max = 20,
  label,
  hint,
}: {
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  label: string;
  hint?: string;
}) {
  return (
    <div className="space-y-1.5">
      <Label className="text-[11px]">{label}</Label>
      <Input
        type="number"
        inputMode="numeric"
        min={min}
        max={max}
        value={value}
        onChange={(event) => {
          const raw = Number(event.target.value);
          if (Number.isNaN(raw)) return;
          onChange(Math.max(min, Math.min(max, Math.trunc(raw))));
        }}
        className="h-9"
      />
      {hint ? <p className="text-[10px] text-[var(--muted)]">{hint}</p> : null}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*                                Extras dialog                               */
/* -------------------------------------------------------------------------- */

type ExtraMode = "wide" | "no-ball" | "bye" | "leg-bye" | "penalty";

const EXTRA_MODES: { id: ExtraMode; label: string; hint: string }[] = [
  { id: "wide", label: "Wide", hint: "One penalty run plus anything run." },
  { id: "no-ball", label: "No-ball", hint: "Penalty plus runs off the bat." },
  { id: "bye", label: "Byes", hint: "Runs not off the bat or body." },
  { id: "leg-bye", label: "Leg byes", hint: "Runs off the body." },
  { id: "penalty", label: "Penalty", hint: "5-run penalty added to the total." },
];

function ExtrasDialog({
  onClose,
  state,
  busy,
  request,
}: {
  onClose: () => void;
  state: MatchState;
  busy: boolean;
  request: RequestFn;
}) {
  const rules = state.match.rules;
  const [mode, setMode] = React.useState<ExtraMode>("wide");
  const [runs, setRuns] = React.useState(0);
  const [batRuns, setBatRuns] = React.useState(0);

  function chooseMode(next: ExtraMode) {
    setMode(next);
    setRuns(0);
    setBatRuns(0);
  }

  async function submit() {
    const boundaryRuns = batRuns === 4 || batRuns === 6 ? batRuns : 0;
    const payload =
      mode === "wide"
        ? {
            batterRuns: 0,
            boundaryRuns: 0,
            wideRuns: rules.widePenalty + runs,
            noBallRuns: 0,
            byeRuns: 0,
            legByeRuns: 0,
            penaltyRuns: 0,
            wicket: null,
            idempotencyKey: randomKey("extra"),
          }
        : mode === "no-ball"
          ? {
              batterRuns: batRuns,
              boundaryRuns,
              wideRuns: 0,
              noBallRuns: rules.noBallPenalty + runs,
              byeRuns: 0,
              legByeRuns: 0,
              penaltyRuns: 0,
              wicket: null,
              idempotencyKey: randomKey("extra"),
            }
          : mode === "bye"
            ? {
                batterRuns: 0,
                boundaryRuns: 0,
                wideRuns: 0,
                noBallRuns: 0,
                byeRuns: Math.max(1, runs),
                legByeRuns: 0,
                penaltyRuns: 0,
                wicket: null,
                idempotencyKey: randomKey("extra"),
              }
            : mode === "leg-bye"
              ? {
                  batterRuns: 0,
                  boundaryRuns: 0,
                  wideRuns: 0,
                  noBallRuns: 0,
                  byeRuns: 0,
                  legByeRuns: Math.max(1, runs),
                  penaltyRuns: 0,
                  wicket: null,
                  idempotencyKey: randomKey("extra"),
                }
              : {
                  batterRuns: 0,
                  boundaryRuns: 0,
                  wideRuns: 0,
                  noBallRuns: 0,
                  byeRuns: 0,
                  legByeRuns: 0,
                  penaltyRuns: Math.max(1, runs),
                  wicket: null,
                  idempotencyKey: randomKey("extra"),
                };

    const okay = await request("/deliveries", {
      body: payload,
      success:
        mode === "penalty"
          ? `${payload.penaltyRuns} penalty runs added.`
          : "Delivery recorded.",
    });
    if (okay) onClose();
  }

  return (
    <Dialog open onOpenChange={(value) => (!value ? onClose() : undefined)}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Record extras</DialogTitle>
          <DialogDescription>
            Extras are recorded against the striker and current bowler.
          </DialogDescription>
        </DialogHeader>

        <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
          {EXTRA_MODES.map((option) => (
            <button
              key={option.id}
              type="button"
              onClick={() => chooseMode(option.id)}
              className={cn(
                "rounded-xl border px-3 py-2 text-left text-xs font-semibold transition",
                mode === option.id
                  ? "border-[var(--primary)]/45 bg-[var(--primary)]/[0.08] text-white"
                  : "border-[var(--border)] bg-white/[0.02] text-[var(--muted)] hover:border-[var(--border-strong)]",
              )}
            >
              {option.label}
            </button>
          ))}
        </div>
        <p className="text-[11px] leading-relaxed text-[var(--muted)]">
          {EXTRA_MODES.find((option) => option.id === mode)?.hint}
        </p>

        <div className="grid grid-cols-2 gap-3">
          {mode === "no-ball" ? (
            <NumberInput
              label="Runs off the bat"
              value={batRuns}
              onChange={setBatRuns}
              max={6}
              hint="4 and 6 are counted as boundaries."
            />
          ) : null}
          <NumberInput
            label={
              mode === "wide"
                ? "Additional runs run"
                : mode === "no-ball"
                  ? "Additional no-ball runs"
                  : mode === "penalty"
                    ? "Penalty runs"
                    : "Runs completed"
            }
            value={runs}
            onChange={setRuns}
            max={mode === "penalty" ? 10 : 6}
          />
        </div>

        <div className="rounded-xl border border-[var(--border)] bg-white/[0.02] p-3 text-xs text-[var(--muted)]">
          <span className="font-semibold text-white">Total added: </span>
          {mode === "wide"
            ? rules.widePenalty + runs
            : mode === "no-ball"
              ? rules.noBallPenalty + runs + batRuns
              : Math.max(1, runs)}{" "}
          run{(mode === "wide" ? rules.widePenalty + runs : mode === "no-ball" ? rules.noBallPenalty + runs + batRuns : Math.max(1, runs)) === 1 ? "" : "s"}
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={busy}>
            {busy ? <Loader2 className="animate-spin" /> : null}
            Record delivery
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* -------------------------------------------------------------------------- */
/*                                Wicket dialog                               */
/* -------------------------------------------------------------------------- */

type WicketDeliveryKind = "fair" | "wide" | "no-ball";

function WicketDialog({
  onClose,
  state,
  busy,
  request,
}: {
  onClose: () => void;
  state: MatchState;
  busy: boolean;
  request: RequestFn;
}) {
  const current = state.currentInnings;
  const computation = current?.computation;
  const rules = state.match.rules;
  const strikerId = computation?.strikerId ?? "";
  const nonStrikerId = computation?.nonStrikerId ?? "";
  const bowlingXi = React.useMemo(
    () => (current ? playingXi(state.players, current.bowlingTeamId) : []),
    [current, state.players],
  );
  const availableBatters = React.useMemo(
    () =>
      (computation?.batting ?? []).filter(
        (line) =>
          line.playerId !== strikerId &&
          line.playerId !== nonStrikerId &&
          line.status !== "out" &&
          line.status !== "retired_hurt",
      ),
    [computation?.batting, strikerId, nonStrikerId],
  );

  const [kind, setKind] = React.useState<WicketDeliveryKind>("fair");
  const [typeState, setType] = React.useState<WicketType>("bowled");
  const [dismissedPlayerId, setDismissedPlayerId] = React.useState(strikerId);
  const [fielderId, setFielderId] = React.useState("none");
  const [incomingBatterId, setIncomingBatterId] = React.useState("none");
  const [runs, setRuns] = React.useState(0);
  const [wideExtra, setWideExtra] = React.useState(0);
  const [notes, setNotes] = React.useState("");

  const allowed = React.useMemo(
    () =>
      allowedWicketTypes({
        wide: kind === "wide",
        noBall: kind === "no-ball",
        freeHit: computation?.freeHit ?? false,
      }),
    [kind, computation?.freeHit],
  );

  const type = allowed.has(typeState) ? typeState : "run_out";
  const isRetirement = type === "retired_hurt" || type === "retired_out";
  const needsFielder = type === "caught" || type === "stumped";
  const dismissedId = ["run_out", "retired_hurt", "retired_out"].includes(type)
    ? dismissedPlayerId
    : strikerId;
  const effectiveFielderId = type === "caught_and_bowled" ? "none" : fielderId;

  const dismissable = [
    { id: strikerId, label: "Striker" },
    { id: nonStrikerId, label: "Non-striker" },
  ].filter((option) => option.id);

  async function submit() {
    if (needsFielder && effectiveFielderId === "none") {
      toast.error("Select the fielder for this dismissal.");
      return;
    }
    if (isRetirement && incomingBatterId === "none") {
      toast.error("Select the batter replacing the retired player.");
      return;
    }
    const body = {
      batterRuns: kind === "no-ball" ? runs : type === "run_out" ? runs : 0,
      boundaryRuns: 0,
      wideRuns: kind === "wide" ? rules.widePenalty + wideExtra : 0,
      noBallRuns: kind === "no-ball" ? rules.noBallPenalty : 0,
      byeRuns: 0,
      legByeRuns: 0,
      penaltyRuns: 0,
      wicket: {
        type,
        dismissedPlayerId: dismissedId,
        fielderId:
          type === "caught_and_bowled"
            ? computation?.bowlerId ?? null
            : effectiveFielderId === "none"
              ? null
              : effectiveFielderId,
        incomingBatterId:
          incomingBatterId === "none" ? null : incomingBatterId,
        notes: notes.trim() || null,
      },
      idempotencyKey: randomKey("wicket"),
    };
    const okay = await request("/deliveries", {
      body,
      success: `${WICKET_LABELS[type]} recorded.`,
    });
    if (okay) onClose();
  }

  return (
    <Dialog open onOpenChange={(value) => (!value ? onClose() : undefined)}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>Record a wicket</DialogTitle>
          <DialogDescription>
            Wickets are checked against the Laws: no-ball and free-hit restrictions
            are enforced before the ball is written.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-1.5">
            {(
              [
                { id: "fair", label: "Fair delivery" },
                { id: "wide", label: "Off a wide" },
                { id: "no-ball", label: "Off a no-ball" },
              ] as const
            ).map((option) => (
              <button
                key={option.id}
                type="button"
                onClick={() => {
                  setKind(option.id);
                  setRuns(0);
                  setWideExtra(0);
                }}
                className={cn(
                  "rounded-xl border px-2 py-2 text-[11px] font-semibold transition",
                  kind === option.id
                    ? "border-[var(--primary)]/45 bg-[var(--primary)]/[0.08] text-white"
                    : "border-[var(--border)] text-[var(--muted)] hover:border-[var(--border-strong)]",
                )}
              >
                {option.label}
              </button>
            ))}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label className="text-[11px]">Dismissal</Label>
              <Select
                value={type}
                onValueChange={(value) => setType(value as WicketType)}
              >
                <SelectTrigger className="h-9">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(Object.keys(WICKET_LABELS) as WicketType[])
                    .filter((option) => allowed.has(option))
                    .map((option) => (
                      <SelectItem key={option} value={option}>
                        {WICKET_LABELS[option]}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label className="text-[11px]">Batter dismissed</Label>
              <Select
                value={dismissedId}
                onValueChange={setDismissedPlayerId}
                disabled={
                  !["run_out", "retired_hurt", "retired_out"].includes(type)
                }
              >
                <SelectTrigger className="h-9">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {dismissable.map((option) => (
                    <SelectItem key={option.id} value={option.id}>
                      {playerName(state.players, option.id)} · {option.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {needsFielder ? (
              <div className="space-y-1.5">
                <Label className="text-[11px]">
                  {type === "stumped" ? "Wicketkeeper" : "Fielder"}
                </Label>
                <Select value={effectiveFielderId} onValueChange={setFielderId}>
                  <SelectTrigger className="h-9">
                    <SelectValue placeholder="Select fielder" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">No fielder</SelectItem>
                    {bowlingXi.map((player) => (
                      <SelectItem key={player.playerId} value={player.playerId}>
                        {player.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            ) : null}

            <div className="space-y-1.5">
              <Label className="text-[11px]">Incoming batter</Label>
              <Select
                value={incomingBatterId}
                onValueChange={setIncomingBatterId}
              >
                <SelectTrigger className="h-9">
                  <SelectValue placeholder="Select batter" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">
                    No replacement (innings ends)
                  </SelectItem>
                  {availableBatters.map((line) => (
                    <SelectItem key={line.playerId} value={line.playerId}>
                      {playerName(state.players, line.playerId)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {kind === "fair" && type === "run_out" ? (
            <NumberInput
              label="Runs completed before the run out"
              value={runs}
              onChange={setRuns}
              max={6}
            />
          ) : null}
          {kind === "no-ball" ? (
            <NumberInput
              label="Runs off the bat"
              value={runs}
              onChange={setRuns}
              max={6}
            />
          ) : null}
          {kind === "wide" ? (
            <NumberInput
              label="Additional runs run"
              value={wideExtra}
              onChange={setWideExtra}
              max={6}
            />
          ) : null}

          <div className="space-y-1.5">
            <Label className="text-[11px]">Notes (optional)</Label>
            <Input
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              placeholder="e.g. Slip catch, low and to the left"
              className="h-9"
            />
          </div>

          {isRetirement ? (
            <p className="rounded-xl border border-[var(--warning)]/25 bg-[var(--warning)]/[0.06] p-3 text-[11px] leading-relaxed text-[var(--warning)]">
              A retirement is logged as a between-deliveries event: no ball is
              counted, and no runs can be attached.
            </p>
          ) : null}

          {computation?.freeHit ? (
            <p className="rounded-xl border border-[var(--warning)]/25 bg-[var(--warning)]/[0.06] p-3 text-[11px] leading-relaxed text-[var(--warning)]">
              Free hit in progress — only run out, obstruction and hitting the ball
              twice are available.
            </p>
          ) : null}
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="destructive" onClick={submit} disabled={busy}>
            {busy ? <Loader2 className="animate-spin" /> : <CircleDot />}
            Record wicket
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* -------------------------------------------------------------------------- */
/*                            Player change dialog                            */
/* -------------------------------------------------------------------------- */

function PlayerChangeDialog({
  onClose,
  state,
  busy,
  request,
}: {
  onClose: () => void;
  state: MatchState;
  busy: boolean;
  request: RequestFn;
}) {
  const current = state.currentInnings;
  const computation = current?.computation;
  const battingXi = React.useMemo(
    () => (current ? playingXi(state.players, current.battingTeamId) : []),
    [current, state.players],
  );
  const bowlingXi = React.useMemo(
    () => (current ? playingXi(state.players, current.bowlingTeamId) : []),
    [current, state.players],
  );

  const [strikerId, setStrikerId] = React.useState(
    computation?.strikerId ?? "",
  );
  const [nonStrikerId, setNonStrikerId] = React.useState(
    computation?.nonStrikerId ?? "",
  );
  const [bowlerId, setBowlerId] = React.useState(computation?.bowlerId ?? "");
  const [reason, setReason] = React.useState("");

  async function submit() {
    const body: Record<string, string> = {};
    if (strikerId && strikerId !== computation?.strikerId) body.strikerId = strikerId;
    if (nonStrikerId && nonStrikerId !== computation?.nonStrikerId)
      body.nonStrikerId = nonStrikerId;
    if (bowlerId && bowlerId !== computation?.bowlerId) body.bowlerId = bowlerId;
    if (reason.trim()) body.reason = reason.trim();
    if (Object.keys(body).length === 0) {
      toast.error("Change at least one player.");
      return;
    }
    const okay = await request("/players", {
      body,
      success: "Players updated.",
    });
    if (okay) onClose();
  }

  return (
    <Dialog open onOpenChange={(value) => (!value ? onClose() : undefined)}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Change players</DialogTitle>
          <DialogDescription>
            Swap ends, bring in a new batter or name the next bowler. The change is
            recorded in the match log.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label className="text-[11px]">Striker</Label>
            <Select value={strikerId} onValueChange={setStrikerId}>
              <SelectTrigger>
                <SelectValue placeholder="Select striker" />
              </SelectTrigger>
              <SelectContent>
                {battingXi.map((player) => (
                  <SelectItem key={player.playerId} value={player.playerId}>
                    {player.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label className="text-[11px]">Non-striker</Label>
            <Select value={nonStrikerId} onValueChange={setNonStrikerId}>
              <SelectTrigger>
                <SelectValue placeholder="Select non-striker" />
              </SelectTrigger>
              <SelectContent>
                {battingXi.map((player) => (
                  <SelectItem key={player.playerId} value={player.playerId}>
                    {player.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label className="text-[11px]">Bowler</Label>
            <Select value={bowlerId} onValueChange={setBowlerId}>
              <SelectTrigger>
                <SelectValue placeholder="Select bowler" />
              </SelectTrigger>
              <SelectContent>
                {bowlingXi.map((player) => (
                  <SelectItem key={player.playerId} value={player.playerId}>
                    {player.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label className="text-[11px]">Reason (optional)</Label>
            <Input
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              placeholder="e.g. New over from the Pavilion End"
            />
          </div>
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={busy}>
            {busy ? <Loader2 className="animate-spin" /> : <ArrowRightLeft />}
            Apply changes
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* -------------------------------------------------------------------------- */
/*                            Correction dialog                               */
/* -------------------------------------------------------------------------- */

function CorrectionDialog({
  delivery,
  onClose,
  busy,
  request,
}: {
  delivery: DeliveryRow;
  onClose: () => void;
  busy: boolean;
  request: RequestFn;
}) {
  const [batterRuns, setBatterRuns] = React.useState(delivery.batterRuns);
  const [wideRuns, setWideRuns] = React.useState(delivery.wideRuns);
  const [noBallRuns, setNoBallRuns] = React.useState(delivery.noBallRuns);
  const [byeRuns, setByeRuns] = React.useState(delivery.byeRuns);
  const [legByeRuns, setLegByeRuns] = React.useState(delivery.legByeRuns);
  const [penaltyRuns, setPenaltyRuns] = React.useState(delivery.penaltyRuns);
  const [reason, setReason] = React.useState("");

  async function submit() {
    if (reason.trim().length < 5) {
      toast.error("A correction reason of at least 5 characters is required.");
      return;
    }
    const boundaryRuns =
      batterRuns === 4 || batterRuns === 6 ? batterRuns : 0;
    const okay = await request(`/deliveries/${delivery.id}`, {
      method: "PATCH",
      body: {
        batterRuns,
        boundaryRuns,
        wideRuns,
        noBallRuns,
        byeRuns,
        legByeRuns,
        penaltyRuns,
        reason: reason.trim(),
      },
      success: `Ball ${delivery.sequence} corrected.`,
    });
    if (okay) onClose();
  }

  return (
    <Dialog open onOpenChange={(value) => (!value ? onClose() : undefined)}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            Correct ball {delivery?.sequence ?? ""}
          </DialogTitle>
          <DialogDescription>
            The whole match is rebuilt from the delivery log after a correction, so
            the scorecard can never drift.
          </DialogDescription>
        </DialogHeader>

        <div className="grid grid-cols-2 gap-3">
          <NumberInput
            label="Batter runs"
            value={batterRuns}
            onChange={setBatterRuns}
            max={6}
            hint="4 and 6 update the boundary count."
          />
          <NumberInput label="Wides" value={wideRuns} onChange={setWideRuns} />
          <NumberInput
            label="No-ball runs"
            value={noBallRuns}
            onChange={setNoBallRuns}
          />
          <NumberInput label="Byes" value={byeRuns} onChange={setByeRuns} />
          <NumberInput
            label="Leg byes"
            value={legByeRuns}
            onChange={setLegByeRuns}
          />
          <NumberInput
            label="Penalty"
            value={penaltyRuns}
            onChange={setPenaltyRuns}
            max={10}
          />
        </div>

        <div className="space-y-1.5">
          <Label className="text-[11px]">Reason for correction</Label>
          <Input
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            placeholder="e.g. Scorer recorded four instead of six"
          />
          <p className="text-[10px] text-[var(--muted)]">
            Required and written to the audit trail. Wicket details are preserved.
          </p>
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={busy}>
            {busy ? <Loader2 className="animate-spin" /> : <StickyNote />}
            Apply correction
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* -------------------------------------------------------------------------- */
/*                              Innings control                               */
/* -------------------------------------------------------------------------- */

function EndInningsDialog({
  onClose,
  state,
  busy,
  request,
}: {
  onClose: () => void;
  state: MatchState;
  busy: boolean;
  request: RequestFn;
}) {
  const [reason, setReason] = React.useState<
    "declaration" | "forfeiture" | "manual"
  >("manual");
  const [note, setNote] = React.useState("");

  async function submit() {
    const okay = await request("/innings/end", {
      body: { reason, note: note.trim() || undefined },
      success: "Innings closed.",
    });
    if (okay) onClose();
  }

  return (
    <Dialog open onOpenChange={(value) => (!value ? onClose() : undefined)}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Close the innings</DialogTitle>
          <DialogDescription>
            Use declaration or forfeiture for Law 14 / 13 outcomes. A manual close is
            an administrative end of innings.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label className="text-[11px]">Reason</Label>
            <Select
              value={reason}
              onValueChange={(value) =>
                setReason(value as "declaration" | "forfeiture" | "manual")
              }
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="manual">Manual close</SelectItem>
                <SelectItem value="declaration" disabled={!state.match.rules.declarationEnabled}>
                  Declaration
                </SelectItem>
                <SelectItem value="forfeiture">Forfeiture</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label className="text-[11px]">Note (optional)</Label>
            <Input
              value={note}
              onChange={(event) => setNote(event.target.value)}
              placeholder="e.g. Rain stopped play"
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="destructive" onClick={submit} disabled={busy}>
            {busy ? <Loader2 className="animate-spin" /> : <Flag />}
            Close innings
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ResultDialog({
  onClose,
  state,
  busy,
  request,
}: {
  onClose: () => void;
  state: MatchState;
  busy: boolean;
  request: RequestFn;
}) {
  const [type, setType] = React.useState<"draw" | "abandoned" | "tie" | "win">(
    "abandoned",
  );
  const [winnerTeamId, setWinnerTeamId] = React.useState("");
  const [note, setNote] = React.useState("");

  async function submit() {
    if (note.trim().length < 3) {
      toast.error("Add a short note explaining the result.");
      return;
    }
    if (type === "win" && !winnerTeamId) {
      toast.error("Select the winning team.");
      return;
    }
    const okay = await request("/result", {
      body: {
        type,
        winnerTeamId: type === "win" ? winnerTeamId : undefined,
        note: note.trim(),
      },
      success: "Result recorded.",
    });
    if (okay) onClose();
  }

  return (
    <Dialog open onOpenChange={(value) => (!value ? onClose() : undefined)}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Record a result</DialogTitle>
          <DialogDescription>
            Use this for draws, ties, abandonments or a result awarded outside the
            automatic engine.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label className="text-[11px]">Result</Label>
            <Select
              value={type}
              onValueChange={(value) =>
                setType(value as "draw" | "abandoned" | "tie" | "win")
              }
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="abandoned">Abandoned</SelectItem>
                <SelectItem value="draw">Draw</SelectItem>
                <SelectItem value="tie">Tie</SelectItem>
                <SelectItem value="win">Win (awarded)</SelectItem>
              </SelectContent>
            </Select>
          </div>
          {type === "win" ? (
            <div className="space-y-1.5">
              <Label className="text-[11px]">Winner</Label>
              <Select value={winnerTeamId} onValueChange={setWinnerTeamId}>
                <SelectTrigger>
                  <SelectValue placeholder="Select team" />
                </SelectTrigger>
                <SelectContent>
                  {state.teams.map((team) => (
                    <SelectItem key={team.teamId} value={team.teamId}>
                      {team.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ) : null}
          <div className="space-y-1.5">
            <Label className="text-[11px]">Note</Label>
            <Input
              value={note}
              onChange={(event) => setNote(event.target.value)}
              placeholder="e.g. Rain — no further play possible"
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={busy}>
            {busy ? <Loader2 className="animate-spin" /> : <Trophy />}
            Record result
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* -------------------------------------------------------------------------- */
/*                             Next innings panel                             */
/* -------------------------------------------------------------------------- */

function NextInningsPanel({
  state,
  busy,
  request,
}: {
  state: MatchState;
  busy: boolean;
  request: RequestFn;
}) {
  const setup = state.nextInnings;
  const battingXi = React.useMemo(
    () => (setup.battingTeamId ? playingXi(state.players, setup.battingTeamId) : []),
    [setup.battingTeamId, state.players],
  );
  const bowlingXi = React.useMemo(
    () => (setup.bowlingTeamId ? playingXi(state.players, setup.bowlingTeamId) : []),
    [setup.bowlingTeamId, state.players],
  );
  const battingTeam = state.teams.find((team) => team.teamId === setup.battingTeamId);
  const bowlingTeam = state.teams.find((team) => team.teamId === setup.bowlingTeamId);

  const [strikerId, setStrikerId] = React.useState("");
  const [nonStrikerId, setNonStrikerId] = React.useState("");
  const [bowlerId, setBowlerId] = React.useState("");

  const resolvedStrikerId = battingXi.some((p) => p.playerId === strikerId)
    ? strikerId
    : (battingXi[0]?.playerId ?? "");
  const resolvedNonStrikerId =
    battingXi.some((p) => p.playerId === nonStrikerId) &&
    nonStrikerId !== resolvedStrikerId
      ? nonStrikerId
      : (battingXi.find((p) => p.playerId !== resolvedStrikerId)?.playerId ??
        "");
  const resolvedBowlerId = bowlingXi.some((p) => p.playerId === bowlerId)
    ? bowlerId
    : (bowlingXi[0]?.playerId ?? "");

  if (!setup.battingTeamId || !setup.bowlingTeamId) return null;

  async function start() {
    if (
      !resolvedStrikerId ||
      !resolvedNonStrikerId ||
      resolvedStrikerId === resolvedNonStrikerId ||
      !resolvedBowlerId
    ) {
      toast.error("Select two different opening batters and a bowler.");
      return;
    }
    await request("/innings/start", {
      body: {
        strikerId: resolvedStrikerId,
        nonStrikerId: resolvedNonStrikerId,
        bowlerId: resolvedBowlerId,
      },
      success: `Innings ${setup.inningsNumber} started.`,
    });
  }

  return (
    <div className="space-y-4">
      {state.followOn.eligible && !state.match.followOnEnforced ? (
        <Card className="overflow-hidden border-[var(--warning)]/25">
          <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="eyebrow text-[var(--warning)]">Follow-on available</p>
              <p className="mt-1 text-sm font-semibold text-white">
                {state.teams.find((t) => t.teamId === state.followOn.leaderTeamId)?.name}{" "}
                lead by {state.followOn.lead} runs
              </p>
              <p className="mt-1 text-[11px] leading-relaxed text-[var(--muted)]">
                The required lead is {state.followOn.requiredLead}. Enforcing makes the
                trailing side bat again immediately.
              </p>
            </div>
            <div className="flex gap-2">
              <Button
                variant="secondary"
                disabled={busy}
                onClick={() =>
                  request("/follow-on", {
                    body: { enforce: true },
                    success: "Follow-on enforced.",
                  })
                }
              >
                Enforce follow-on
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : null}

      {state.match.followOnEnforced ? (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-[var(--warning)]/25 bg-[var(--warning)]/[0.06] px-4 py-3">
          <p className="text-xs text-[var(--warning)]">Follow-on is enforced.</p>
          <Button
            variant="ghost"
            size="sm"
            disabled={busy}
            onClick={() =>
              request("/follow-on", {
                body: { enforce: false },
                success: "Follow-on withdrawn.",
              })
            }
          >
            Withdraw
          </Button>
        </div>
      ) : null}

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="eyebrow">Innings {setup.inningsNumber}</p>
              <CardTitle className="mt-1 text-base">
                {battingTeam?.name} to bat
                {setup.target ? (
                  <span className="ml-2 text-xs font-normal text-[var(--muted)]">
                    target {setup.target}
                  </span>
                ) : null}
              </CardTitle>
            </div>
            <Badge variant="info">
              {bowlingTeam?.shortName ?? "Fielding side"} in the field
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label className="text-[11px]">Striker</Label>
              <Select value={resolvedStrikerId} onValueChange={setStrikerId}>
                <SelectTrigger>
                  <SelectValue placeholder="Select striker" />
                </SelectTrigger>
                <SelectContent>
                  {battingXi.map((player) => (
                    <SelectItem key={player.playerId} value={player.playerId}>
                      {player.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label className="text-[11px]">Non-striker</Label>
              <Select value={resolvedNonStrikerId} onValueChange={setNonStrikerId}>
                <SelectTrigger>
                  <SelectValue placeholder="Select non-striker" />
                </SelectTrigger>
                <SelectContent>
                  {battingXi.map((player) => (
                    <SelectItem key={player.playerId} value={player.playerId}>
                      {player.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label className="text-[11px]">Opening bowler</Label>
              <Select value={resolvedBowlerId} onValueChange={setBowlerId}>
                <SelectTrigger>
                  <SelectValue placeholder="Select bowler" />
                </SelectTrigger>
                <SelectContent>
                  {bowlingXi.map((player) => (
                    <SelectItem key={player.playerId} value={player.playerId}>
                      {player.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="flex justify-end">
            <Button onClick={start} disabled={busy}>
              {busy ? <Loader2 className="animate-spin" /> : <SegmentedStartIcon />}
              Start innings {setup.inningsNumber}
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

function SegmentedStartIcon() {
  return <Play className="size-4" />;
}

/* -------------------------------------------------------------------------- */
/*                          Over-complete / next bowler                       */
/* -------------------------------------------------------------------------- */

function OverStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0 rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-2">
      <p className="text-[9px] uppercase tracking-[0.16em] text-[var(--muted)]">
        {label}
      </p>
      <p className="mt-1 truncate text-xs font-semibold text-white">{value}</p>
    </div>
  );
}

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

function OverCompletePanel({
  state,
  current,
  computation,
  busy,
  request,
  canWrite,
  onStartNextOver,
}: {
  state: MatchState;
  current: InningsStateDTO;
  computation: InningsComputation;
  busy: boolean;
  request: RequestFn;
  canWrite: boolean;
  onStartNextOver: () => void;
}) {
  const rules = state.match.rules;
  const ballsPerOver = state.match.ballsPerOver;
  const overNumber = Math.max(
    1,
    Math.floor(computation.legalBalls / ballsPerOver),
  );
  const lastOver =
    computation.overSummaries.find((over) => over.overNumber === overNumber) ??
    computation.overSummaries.at(-1);
  const previousBowlerId =
    computation.lastOverBowlerId ?? lastOver?.bowlerId ?? null;
  const previousBowler = computation.bowling.find(
    (line) => line.playerId === previousBowlerId,
  );
  const previousBowlerName = playerName(state.players, previousBowlerId);
  const battingTeam = state.teams.find(
    (team) => team.teamId === current.battingTeamId,
  );
  const bowlingTeam = state.teams.find(
    (team) => team.teamId === current.bowlingTeamId,
  );
  const bowlingXi = playingXi(state.players, current.bowlingTeamId);
  const nextOverNumber = computation.nextOverNumber ?? overNumber + 1;
  const awaitingBowler = computation.awaitingNextBowler;
  const selectedBowlerId = computation.bowlerId;
  const selectedBowlerName = playerName(state.players, selectedBowlerId);
  const overBalls = computation.scoredDeliveries.filter(
    (delivery) => delivery.overNumber === overNumber,
  );
  const canStart = canWrite && !busy && !awaitingBowler && Boolean(selectedBowlerId);

  const overlay = (
    <div
      className="fixed inset-0 z-[70] flex items-end justify-center bg-black/75 backdrop-blur-sm sm:items-center sm:p-4"
      role="presentation"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="over-complete-title"
        className="surface max-h-[100dvh] w-full max-w-2xl overflow-y-auto overscroll-contain rounded-t-3xl border-[var(--info)]/30 shadow-2xl sm:max-h-[92vh] sm:rounded-3xl"
      >
        <div className="sticky top-0 z-10 border-b border-[var(--border)] bg-[linear-gradient(120deg,rgba(56,189,248,0.16),rgba(11,17,28,0.96))] p-4 backdrop-blur sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="eyebrow text-[var(--info)]">
                Over {overNumber} complete · Innings {current.inningsNumber}
              </p>
              <p
                id="over-complete-title"
                className="mt-1 text-xl font-semibold tracking-tight text-white sm:text-2xl"
              >
                OVER COMPLETED
              </p>
              <p className="mt-1 text-[11px] leading-relaxed text-[var(--muted)]">
                {battingTeam?.shortName ?? "Batting side"} batting ·{" "}
                {bowlingTeam?.name ?? "Bowling side"} bowling
              </p>
            </div>
            <Badge variant="info">Next: over {nextOverNumber}</Badge>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
            <OverStat label="Over runs" value={String(lastOver?.runs ?? 0)} />
            <OverStat label="Wickets" value={String(lastOver?.wickets ?? 0)} />
            <OverStat label="Previous bowler" value={previousBowlerName} />
            <OverStat
              label="Figures"
              value={`${oversText(previousBowler?.legalBalls ?? 0, ballsPerOver)}-${previousBowler?.maidens ?? 0}-${previousBowler?.runs ?? 0}-${previousBowler?.wickets ?? 0}`}
            />
          </div>

          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            <OverStat
              label="On strike"
              value={playerName(state.players, computation.strikerId)}
            />
            <OverStat
              label="Non-striker"
              value={playerName(state.players, computation.nonStrikerId)}
            />
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            <span className="eyebrow mr-1">This over</span>
            {overBalls.length === 0 ? (
              <span className="rounded-md border border-dashed border-white/10 px-2 py-1 text-[10px] text-[var(--muted)]">
                No balls recorded
              </span>
            ) : (
              overBalls.map((delivery) => {
                const chip = deliveryChip(delivery);
                return (
                  <span
                    key={delivery.delivery.sequence}
                    title={`Ball ${delivery.ballInOver}`}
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

        <div className="p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="eyebrow text-[var(--info)]">Select next bowler</p>
              <p className="mt-1 text-[11px] leading-relaxed text-[var(--muted)]">
                Tap a bowler from {bowlingTeam?.name ?? "the fielding side"} to bowl
                over {nextOverNumber}.
              </p>
            </div>
            {selectedBowlerId && !awaitingBowler ? (
              <Badge variant="success">{selectedBowlerName} selected</Badge>
            ) : null}
          </div>

          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            {bowlingXi.map((bowler) => {
              const line = computation.bowling.find(
                (entry) => entry.playerId === bowler.playerId,
              );
              const isPrevious = bowler.playerId === previousBowlerId;
              const quotaReached =
                rules.maxOversPerBowler !== null &&
                (line?.legalBalls ?? 0) >=
                  rules.maxOversPerBowler * ballsPerOver;
              const consecutiveBlocked =
                isPrevious && !rules.allowConsecutiveOvers;
              const selected = selectedBowlerId === bowler.playerId;
              const disabled =
                !canWrite ||
                busy ||
                (!selected && (consecutiveBlocked || quotaReached));

              return (
                <button
                  key={bowler.playerId}
                  type="button"
                  aria-pressed={selected}
                  disabled={disabled}
                  onClick={() => {
                    if (selected) return;
                    void request("/players", {
                      body: { bowlerId: bowler.playerId },
                      success: `${bowler.name} will bowl over ${nextOverNumber}.`,
                    });
                  }}
                  className={cn(
                    "flex min-h-[84px] w-full items-center gap-3 rounded-2xl border px-3.5 py-3 text-left transition",
                    selected
                      ? "border-[var(--primary)]/60 bg-[var(--primary)]/[0.12] shadow-[0_0_0_1px_rgba(200,255,77,0.15)]"
                      : "border-[var(--border)] bg-white/[0.02] hover:border-[var(--border-strong)] hover:bg-white/[0.04]",
                    disabled && "cursor-not-allowed opacity-45",
                  )}
                >
                  <span
                    className={cn(
                      "flex size-10 shrink-0 items-center justify-center rounded-full border text-[11px] font-bold",
                      selected
                        ? "border-[var(--primary)]/40 bg-[var(--primary)]/15 text-[var(--primary)]"
                        : "border-white/10 bg-white/[0.05] text-[#c6d3e6]",
                    )}
                    aria-hidden
                  >
                    {initials(bowler.name)}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center justify-between gap-2">
                      <span className="truncate text-sm font-semibold text-white">
                        {bowler.name}
                      </span>
                      {selected ? (
                        <Badge variant="success">Selected</Badge>
                      ) : isPrevious ? (
                        <Badge variant="outline">Last over</Badge>
                      ) : quotaReached ? (
                        <Badge variant="warning">Quota</Badge>
                      ) : null}
                    </span>
                    <span className="num mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-[var(--muted)]">
                      <span>
                        Overs{" "}
                        <span className="text-[#c6d3e6]">
                          {oversText(line?.legalBalls ?? 0, ballsPerOver)}
                        </span>
                      </span>
                      <span>
                        Runs <span className="text-[#c6d3e6]">{line?.runs ?? 0}</span>
                      </span>
                      <span>
                        Wkts <span className="text-[#c6d3e6]">{line?.wickets ?? 0}</span>
                      </span>
                      <span>
                        Econ{" "}
                        <span className="text-[#c6d3e6]">
                          {(line?.economy ?? 0).toFixed(2)}
                        </span>
                      </span>
                    </span>
                    {consecutiveBlocked ? (
                      <span className="mt-1 block text-[10px] text-[var(--warning)]">
                        Cannot bowl consecutive overs
                      </span>
                    ) : null}
                  </span>
                </button>
              );
            })}
          </div>

          {!canWrite ? (
            <p className="mt-4 rounded-xl border border-[var(--border)] bg-white/[0.02] p-3 text-[11px] text-[var(--muted)]">
              You have read-only access. A scorer must select the next bowler.
            </p>
          ) : (
            <div className="mt-4 space-y-3">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-[11px] leading-relaxed text-[var(--muted)]">
                  {awaitingBowler
                    ? `Select a bowler to unlock the first ball of over ${nextOverNumber}.`
                    : `${selectedBowlerName} is ready. Start the over when the field is set.`}
                </p>
                <Button
                  onClick={onStartNextOver}
                  disabled={!canStart}
                  size="lg"
                  className="w-full sm:w-auto"
                >
                  <Play /> START NEXT OVER
                </Button>
              </div>
              {awaitingBowler ? (
                <p className="rounded-xl border border-[var(--warning)]/25 bg-[var(--warning)]/[0.06] p-3 text-[11px] leading-relaxed text-[var(--warning)]">
                  A new bowler is required before the next over can begin.
                </p>
              ) : null}
            </div>
          )}
        </div>
      </div>
    </div>
  );

  if (typeof document === "undefined") return overlay;
  return createPortal(overlay, document.body);
}

/* -------------------------------------------------------------------------- */
/*                              Scoring console                               */
/* -------------------------------------------------------------------------- */

const RUNS = [0, 1, 2, 3, 4, 5, 6] as const;

export function ScoringConsole({
  initialState,
  canWrite = true,
}: {
  initialState: MatchState;
  canWrite?: boolean;
}) {
  const matchId = initialState.match.id;
  const [state, setState] = React.useState(initialState);
  const [busy, setBusy] = React.useState(false);
  const [connected, setConnected] = React.useState(true);
  const [extrasOpen, setExtrasOpen] = React.useState(false);
  const [wicketOpen, setWicketOpen] = React.useState(false);
  const [playersOpen, setPlayersOpen] = React.useState(false);
  const [endOpen, setEndOpen] = React.useState(false);
  const [resultOpen, setResultOpen] = React.useState(false);
  const [correctionOpen, setCorrectionOpen] = React.useState(false);
  const [startedOver, setStartedOver] = React.useState<number | null>(null);
  const [selectedDelivery, setSelectedDelivery] =
    React.useState<DeliveryRow | null>(null);

  const applyState = React.useCallback((incoming: MatchState) => {
    setState((previous) =>
      incoming.match.revision >= previous.match.revision ? incoming : previous,
    );
  }, []);

  const refresh = React.useCallback(async () => {
    try {
      const result = await apiFetch<{ state: MatchState }>(
        `/api/matches/${matchId}`,
      );
      applyState(result.state);
      setConnected(true);
    } catch {
      setConnected(false);
    }
  }, [applyState, matchId]);

  React.useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void refresh();
    }, 2000);
    return () => window.clearInterval(timer);
  }, [refresh]);

  React.useEffect(() => {
    if (state.match.status === "completed") {
      void backupAfterMatch(state.match.id);
    }
  }, [state.match.id, state.match.status]);

  const request = React.useCallback<RequestFn>(
    async (path, options) => {
      setBusy(true);
      try {
        const result = await apiFetch<{ state?: MatchState }>(
          `/api/matches/${matchId}${path}`,
          {
            method: options?.method ?? "POST",
            body:
              options?.body === undefined
                ? undefined
                : JSON.stringify(options.body),
          },
        );
        if (result.state) {
          applyState(result.state);
        } else {
          await refresh();
        }
        setConnected(true);
        if (options?.success) toast.success(options.success);
        return true;
      } catch (error) {
        toast.error(errorMessage(error));
        return false;
      } finally {
        setBusy(false);
      }
    },
    [applyState, matchId, refresh],
  );

  async function scoreRuns(runs: number) {
    await request("/deliveries", {
      body: {
        batterRuns: runs,
        boundaryRuns: runs === 4 || runs === 6 ? runs : 0,
        wideRuns: 0,
        noBallRuns: 0,
        byeRuns: 0,
        legByeRuns: 0,
        penaltyRuns: 0,
        wicket: null,
        idempotencyKey: randomKey("run"),
      },
      success: runs === 4 ? "Four!" : runs === 6 ? "Six!" : undefined,
    });
  }

  const current = state.currentInnings;
  const computation = current?.computation;
  const battingTeam = current
    ? state.teams.find((team) => team.teamId === current.battingTeamId)
    : null;
  const latestInnings = state.innings.at(-1) ?? null;
  const recentBalls = React.useMemo(() => {
    const source = current ?? latestInnings;
    if (!source) return [];
    return source.computation.scoredDeliveries
      .filter((delivery) => delivery.delivery.id)
      .slice(-18)
      .reverse();
  }, [current, latestInnings]);

  const overComplete = Boolean(
    computation?.overComplete && !computation.isComplete,
  );
  const awaitingNextBatter = Boolean(
    computation?.awaitingNextBatter && !computation.isComplete,
  );
  const completedOverNumber = Math.max(
    1,
    Math.floor((computation?.legalBalls ?? 0) / state.match.ballsPerOver),
  );
  const nextOverStarted =
    overComplete && startedOver === completedOverNumber;
  const showOverPanel = Boolean(
    canWrite && current && computation && overComplete && !nextOverStarted,
  );

  const canScore =
    canWrite &&
    Boolean(current) &&
    Boolean(computation) &&
    !computation?.isComplete &&
    state.match.status !== "paused" &&
    !computation?.awaitingNextBowler &&
    !computation?.awaitingNextBatter &&
    !showOverPanel &&
    Boolean(computation?.strikerId) &&
    Boolean(computation?.nonStrikerId) &&
    Boolean(computation?.bowlerId);

  const matchOver =
    state.match.status === "completed" || state.match.status === "abandoned";

  return (
    <div className="space-y-4">
      <LiveBoard
        state={state}
        connected={connected}
        onChangeBowler={() => setPlayersOpen(true)}
        actions={
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="secondary" size="sm">
                <Settings2 /> Match actions <ChevronDown />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuLabel>Match control</DropdownMenuLabel>
              <DropdownMenuSeparator />
              {canWrite ? (
                <>
                  {state.match.status === "live" || state.match.status === "paused" ? (
                    <DropdownMenuItem
                      disabled={busy}
                      onSelect={() =>
                        void request("/pause", {
                          body: { paused: state.match.status === "live" },
                          success:
                            state.match.status === "live"
                              ? "Match paused."
                              : "Match resumed.",
                        })
                      }
                    >
                      {state.match.status === "live" ? <Pause /> : <Play />}
                      {state.match.status === "live" ? "Pause match" : "Resume match"}
                    </DropdownMenuItem>
                  ) : null}
                  {current && !current.computation.isComplete ? (
                    <DropdownMenuItem
                      onSelect={() => setEndOpen(true)}
                      disabled={busy}
                    >
                      <Flag /> Close innings
                    </DropdownMenuItem>
                  ) : null}
                  {!matchOver ? (
                    <DropdownMenuItem onSelect={() => setResultOpen(true)}>
                      <Trophy /> Record result
                    </DropdownMenuItem>
                  ) : null}
                  {state.match.status === "completed" ||
                  state.match.status === "abandoned" ? (
                    <DropdownMenuItem
                      disabled={busy}
                      onSelect={() =>
                        void request("/archive", {
                          body: { archived: true },
                          success: "Match archived.",
                        })
                      }
                    >
                      <Ban /> Archive match
                    </DropdownMenuItem>
                  ) : null}
                  {state.match.status === "completed" ? (
                    <DropdownMenuItem
                      disabled={busy}
                      onSelect={() =>
                        void request("/reopen", { success: "Match reopened." })
                      }
                    >
                      <RotateCcw /> Reopen match
                    </DropdownMenuItem>
                  ) : null}
                  <DropdownMenuSeparator />
                </>
              ) : null}
              <DropdownMenuItem asChild>
                <Link href={`/matches/${matchId}/scorecard`}>
                  <Trophy /> Full scorecard
                </Link>
              </DropdownMenuItem>
              <DropdownMenuItem asChild>
                <Link href={`/live/${state.match.shareCode}`} target="_blank">
                  <CircleDot /> Public board
                </Link>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        }
      />

      {!canWrite ? (
        <div className="rounded-xl border border-[var(--border)] bg-white/[0.02] px-4 py-3 text-xs text-[var(--muted)]">
          You have read-only access to this match. Scoring controls are disabled.
        </div>
      ) : null}

      {state.match.status === "paused" ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--warning)]/30 bg-[var(--warning)]/[0.07] px-4 py-3">
          <p className="flex items-center gap-2 text-xs font-semibold text-[var(--warning)]">
            <Pause className="size-3.5" /> Scoring is paused. No delivery can be
            recorded until the match resumes.
          </p>
          <Button
            size="sm"
            variant="secondary"
            disabled={busy}
            onClick={() =>
              request("/pause", {
                body: { paused: false },
                success: "Match resumed.",
              })
            }
          >
            <Play /> Resume
          </Button>
        </div>
      ) : null}

      {current && awaitingNextBatter ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--warning)]/30 bg-[var(--warning)]/[0.07] px-4 py-3">
          <p className="flex items-center gap-2 text-xs font-semibold text-[var(--warning)]">
            <CircleAlert className="size-3.5" /> A wicket has vacated an end.
            Select the next batter to continue.
          </p>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => setPlayersOpen(true)}
            disabled={busy}
          >
            <UserRoundPlus /> Select batter
          </Button>
        </div>
      ) : null}

      {showOverPanel && current && computation ? (
        <OverCompletePanel
          state={state}
          current={current}
          computation={computation}
          busy={busy}
          request={request}
          canWrite={canWrite}
          onStartNextOver={() => setStartedOver(completedOverNumber)}
        />
      ) : null}

      {state.match.resultText && !computation ? (
        <div className="surface rounded-2xl border-[var(--primary)]/25 bg-[linear-gradient(120deg,rgba(200,255,77,0.12),rgba(11,17,28,0.6))] p-5">
          <p className="eyebrow text-[var(--primary)]">Result</p>
          <p className="mt-2 text-xl font-semibold text-white">
            {state.match.resultText}
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button asChild variant="secondary" size="sm">
              <Link href={`/matches/${matchId}/scorecard`}>
                <Trophy /> View scorecard
              </Link>
            </Button>
            <Button asChild variant="ghost" size="sm">
              <Link href={`/live/${state.match.shareCode}`} target="_blank">
                Public board
              </Link>
            </Button>
          </div>
        </div>
      ) : null}

      {computation && current && !computation.isComplete ? (
        <div className="grid gap-4 xl:grid-cols-[1.55fr_1fr]">
          <Card className="overflow-hidden">
            <CardHeader className="border-b border-[var(--border)]">
              <div className="flex items-center justify-between gap-3">
                <CardTitle className="text-sm">Score a delivery</CardTitle>
                <Badge variant="outline">
                  {battingTeam?.shortName} batting
                </Badge>
              </div>
            </CardHeader>
            <CardContent className="space-y-4 p-4">
              <div className="grid grid-cols-4 gap-2 sm:grid-cols-7">
                {RUNS.map((runs) => (
                  <button
                    key={runs}
                    type="button"
                    disabled={!canScore || busy}
                    onClick={() => void scoreRuns(runs)}
                    className={cn(
                      "group relative flex h-16 flex-col items-center justify-center rounded-2xl border text-lg font-bold transition disabled:cursor-not-allowed disabled:opacity-40",
                      runs === 4 || runs === 6
                        ? "border-[var(--primary)]/35 bg-[var(--primary)]/[0.08] text-[var(--primary)] hover:bg-[var(--primary)]/[0.16]"
                        : runs === 0
                          ? "border-white/10 bg-white/[0.03] text-[var(--muted)] hover:bg-white/[0.06]"
                          : "border-white/10 bg-white/[0.04] text-white hover:border-white/20 hover:bg-white/[0.08]",
                    )}
                  >
                    <span className="num text-2xl leading-none">{runs}</span>
                    <span className="mt-1 text-[9px] font-medium uppercase tracking-widest opacity-60">
                      {runs === 0 ? "dot" : runs === 4 ? "four" : runs === 6 ? "six" : "runs"}
                    </span>
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <Button
                  variant="secondary"
                  disabled={!canScore || busy}
                  onClick={() => setExtrasOpen(true)}
                >
                  Extras
                </Button>
                <Button
                  variant="destructive"
                  disabled={!canScore || busy}
                  onClick={() => setWicketOpen(true)}
                >
                  <CircleDot /> Wicket
                </Button>
                <Button
                  variant="subtle"
                  disabled={busy || !current}
                  onClick={() => setPlayersOpen(true)}
                >
                  <ArrowRightLeft /> Players
                </Button>
                <Button
                  variant="outline"
                  disabled={busy || state.latestDeliveries.length === 0}
                  onClick={() => {
                    const last = state.latestDeliveries.at(-1);
                    if (!last) return;
                    setSelectedDelivery(last);
                    setCorrectionOpen(true);
                  }}
                >
                  <StickyNote /> Correct
                </Button>
              </div>

              <div className="flex flex-wrap items-center gap-2 border-t border-[var(--border)] pt-3">
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={busy || !latestInnings}
                  onClick={() =>
                    request("/undo", {
                      body: { note: "Undo last ball" },
                      success: "Last ball voided.",
                    })
                  }
                >
                  <RotateCcw /> Undo
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={busy || !latestInnings}
                  onClick={() =>
                    request("/redo", { success: "Ball restored." })
                  }
                >
                  <RotateCw /> Redo
                </Button>
                <span className="text-[10px] text-[var(--muted)]">
                  Undo voids the latest delivery; the audit log keeps the history.
                </span>
              </div>

              {!canScore ? (
                <p className="rounded-xl border border-[var(--warning)]/25 bg-[var(--warning)]/[0.06] p-3 text-[11px] leading-relaxed text-[var(--warning)]">
                  {computation.awaitingNextBatter
                    ? "Select the next batter before scoring."
                    : computation.awaitingNextBowler
                      ? "Select the next bowler before scoring."
                      : overComplete
                        ? "Start the next over when the field is ready."
                        : "Scoring is unavailable until the striker, non-striker and bowler are set."}
                </p>
              ) : null}
            </CardContent>
          </Card>

          <div className="space-y-4">
            <Card>
              <CardHeader className="border-b border-[var(--border)]">
                <CardTitle className="text-sm">Recent deliveries</CardTitle>
              </CardHeader>
              <CardContent className="p-3">
                {recentBalls.length === 0 ? (
                  <p className="px-2 py-6 text-center text-xs text-[var(--muted)]">
                    No balls recorded in this innings yet.
                  </p>
                ) : (
                  <ul className="space-y-1">
                    {recentBalls.map((scored) => {
                      const chip = deliveryChip(scored);
                      const row = state.latestDeliveries.find(
                        (delivery) => delivery.id === scored.delivery.id,
                      );
                      return (
                        <li key={scored.delivery.id ?? scored.delivery.sequence}>
                          <button
                            type="button"
                            disabled={!row || busy}
                            onClick={() => {
                              if (!row) return;
                              setSelectedDelivery(row);
                              setCorrectionOpen(true);
                            }}
                            className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left transition hover:bg-white/[0.04] disabled:cursor-default"
                          >
                            <span className="num w-9 shrink-0 text-[10px] text-[var(--muted)]">
                              {scored.overNumber}.{scored.ballInOver}
                            </span>
                            <span
                              className={cn(
                                "num flex h-6 min-w-6 items-center justify-center rounded border px-1 text-[10px] font-bold",
                                chip.tone,
                              )}
                            >
                              {chip.label}
                            </span>
                            <span className="min-w-0 flex-1 truncate text-[11px] text-[#c6d3e6]">
                              {playerName(state.players, scored.delivery.strikerId)}
                            </span>
                            <span className="num shrink-0 text-[10px] text-[var(--muted)]">
                              {scored.runs} run{scored.runs === 1 ? "" : "s"}
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
                <p className="mt-2 border-t border-white/[0.05] px-2 pt-2 text-[10px] leading-relaxed text-[var(--muted)]">
                  Tap a ball from the current innings to correct it with a reason.
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="border-b border-[var(--border)]">
                <CardTitle className="text-sm">Match log</CardTitle>
              </CardHeader>
              <CardContent className="max-h-72 space-y-2 overflow-y-auto p-3">
                {state.events.length === 0 ? (
                  <p className="px-2 py-4 text-center text-xs text-[var(--muted)]">
                    Events will appear as the match progresses.
                  </p>
                ) : (
                  state.events.slice(0, 12).map((event) => (
                    <div
                      key={event.id}
                      className="rounded-lg border border-white/[0.05] bg-white/[0.02] px-2.5 py-2"
                    >
                      <p className="text-[11px] leading-snug text-[#c6d3e6]">
                        {event.message}
                      </p>
                      <p className="mt-1 text-[9px] uppercase tracking-widest text-[var(--muted)]">
                        {titleCase(event.type)} · {formatDateTime(event.createdAt)}
                      </p>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      ) : null}

      {!matchOver &&
      state.match.status !== "archived" &&
      (!current ||
        computation?.isComplete) &&
      state.match.status !== "paused" ? (
        <NextInningsPanel state={state} busy={busy} request={request} />
      ) : null}

      {!current && !matchOver && state.match.status === "paused" ? (
        <p className="rounded-xl border border-[var(--border)] bg-white/[0.02] px-4 py-6 text-center text-xs text-[var(--muted)]">
          The match is paused. Resume it from the match actions menu to continue.
        </p>
      ) : null}

      {state.match.status === "archived" ? (
        <p className="rounded-xl border border-[var(--border)] bg-white/[0.02] px-4 py-6 text-center text-xs text-[var(--muted)]">
          This match is archived and read-only. Reopen it from the archive to make
          changes.
        </p>
      ) : null}

      {extrasOpen ? (
        <ExtrasDialog
          onClose={() => setExtrasOpen(false)}
          state={state}
          busy={busy}
          request={request}
        />
      ) : null}
      {wicketOpen ? (
        <WicketDialog
          onClose={() => setWicketOpen(false)}
          state={state}
          busy={busy}
          request={request}
        />
      ) : null}
      {playersOpen ? (
        <PlayerChangeDialog
          onClose={() => setPlayersOpen(false)}
          state={state}
          busy={busy}
          request={request}
        />
      ) : null}
      {endOpen ? (
        <EndInningsDialog
          onClose={() => setEndOpen(false)}
          state={state}
          busy={busy}
          request={request}
        />
      ) : null}
      {resultOpen ? (
        <ResultDialog
          onClose={() => setResultOpen(false)}
          state={state}
          busy={busy}
          request={request}
        />
      ) : null}
      {correctionOpen && selectedDelivery ? (
        <CorrectionDialog
          delivery={selectedDelivery}
          onClose={() => setCorrectionOpen(false)}
          busy={busy}
          request={request}
        />
      ) : null}
    </div>
  );
}
