"use client";

import * as React from "react";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Loader2, Save } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { apiFetch, errorMessage } from "@/lib/client-api";
import type { players } from "@/lib/db/schema";

type PlayerRow = typeof players.$inferSelect;

const schema = z.object({
  fullName: z.string().trim().min(2, "Enter the player's full name.").max(120),
  teamId: z.string(),
  role: z.enum(["batter", "bowler", "all_rounder", "wicketkeeper"]),
  battingStyle: z.enum(["right_hand", "left_hand"]),
  bowlingStyle: z.enum([
    "right_arm_fast",
    "right_arm_medium",
    "right_arm_off_spin",
    "right_arm_leg_spin",
    "left_arm_fast",
    "left_arm_medium",
    "left_arm_orthodox",
    "left_arm_wrist_spin",
    "none",
  ]),
  battingOrder: z.number().int().min(0).max(30),
  jerseyNumber: z.string().trim().max(5),
  isCaptain: z.boolean(),
  isWicketkeeper: z.boolean(),
  isActive: z.boolean(),
});

type FormValues = z.infer<typeof schema>;

const ROLES = [
  ["batter", "Batter"],
  ["bowler", "Bowler"],
  ["all_rounder", "All-rounder"],
  ["wicketkeeper", "Wicketkeeper"],
] as const;

const BOWLING_STYLES = [
  ["none", "Does not bowl"],
  ["right_arm_fast", "Right-arm fast"],
  ["right_arm_medium", "Right-arm medium"],
  ["right_arm_off_spin", "Right-arm off spin"],
  ["right_arm_leg_spin", "Right-arm leg spin"],
  ["left_arm_fast", "Left-arm fast"],
  ["left_arm_medium", "Left-arm medium"],
  ["left_arm_orthodox", "Left-arm orthodox"],
  ["left_arm_wrist_spin", "Left-arm wrist spin"],
] as const;

export function PlayerFormDialog({
  open,
  onOpenChange,
  player,
  teams,
  defaultTeamId,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  player?: PlayerRow | null;
  teams: { id: string; name: string }[];
  defaultTeamId?: string;
  onSaved?: () => void;
}) {
  const [submitting, setSubmitting] = React.useState(false);
  const {
    register,
    handleSubmit,
    control,
    reset,
    formState: { errors },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      fullName: "",
      teamId: "none",
      role: "batter",
      battingStyle: "right_hand",
      bowlingStyle: "none",
      battingOrder: 0,
      jerseyNumber: "",
      isCaptain: false,
      isWicketkeeper: false,
      isActive: true,
    },
  });

  React.useEffect(() => {
    if (!open) return;
    reset({
      fullName: player?.fullName ?? "",
      teamId: player?.teamId ?? defaultTeamId ?? "none",
      role: player?.role ?? "batter",
      battingStyle: player?.battingStyle ?? "right_hand",
      bowlingStyle: player?.bowlingStyle ?? "none",
      battingOrder: player?.battingOrder ?? 0,
      jerseyNumber: player?.jerseyNumber ?? "",
      isCaptain: player?.isCaptain ?? false,
      isWicketkeeper: player?.isWicketkeeper ?? false,
      isActive: player?.isActive ?? true,
    });
  }, [open, player, defaultTeamId, reset]);

  async function onSubmit(values: FormValues) {
    setSubmitting(true);
    try {
      const body = {
        ...values,
        teamId: values.teamId === "none" ? null : values.teamId,
        jerseyNumber: values.jerseyNumber || undefined,
      };
      if (player) {
        await apiFetch(`/api/players/${player.id}`, {
          method: "PATCH",
          body: JSON.stringify(body),
        });
        toast.success("Player updated.");
      } else {
        await apiFetch("/api/players", {
          method: "POST",
          body: JSON.stringify(body),
        });
        toast.success("Player added.");
      }
      onOpenChange(false);
      onSaved?.();
    } catch (error) {
      toast.error(errorMessage(error));
      setSubmitting(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>{player ? "Edit player" : "Add a player"}</DialogTitle>
          <DialogDescription>
            Players keep the same ID across matches, so career stats follow them even
            when they change teams.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="player-name">Full name</Label>
              <Input
                id="player-name"
                placeholder="e.g. Ayesha Rahman"
                aria-invalid={Boolean(errors.fullName)}
                {...register("fullName")}
              />
              {errors.fullName ? (
                <p className="text-xs text-[var(--danger)]">{errors.fullName.message}</p>
              ) : null}
            </div>

            <div className="space-y-1.5">
              <Label>Team</Label>
              <Controller
                control={control}
                name="teamId"
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">Free agent</SelectItem>
                      {teams.map((team) => (
                        <SelectItem key={team.id} value={team.id}>
                          {team.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
            </div>

            <div className="space-y-1.5">
              <Label>Role</Label>
              <Controller
                control={control}
                name="role"
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {ROLES.map(([value, label]) => (
                        <SelectItem key={value} value={value}>
                          {label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
            </div>

            <div className="space-y-1.5">
              <Label>Batting style</Label>
              <Controller
                control={control}
                name="battingStyle"
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="right_hand">Right-handed</SelectItem>
                      <SelectItem value="left_hand">Left-handed</SelectItem>
                    </SelectContent>
                  </Select>
                )}
              />
            </div>

            <div className="space-y-1.5">
              <Label>Bowling style</Label>
              <Controller
                control={control}
                name="bowlingStyle"
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {BOWLING_STYLES.map(([value, label]) => (
                        <SelectItem key={value} value={value}>
                          {label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="jersey">Jersey number</Label>
              <Input
                id="jersey"
                placeholder="18"
                maxLength={5}
                {...register("jerseyNumber")}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="order">Batting order</Label>
              <Input
                id="order"
                type="number"
                min={0}
                max={30}
                {...register("battingOrder", { valueAsNumber: true })}
              />
              <p className="text-[10px] text-[var(--muted)]">
                Lower numbers bat higher. Zero means unassigned.
              </p>
            </div>
          </div>

          <div className="grid gap-2 sm:grid-cols-3">
            {(
              [
                ["isCaptain", "Captain"],
                ["isWicketkeeper", "Wicketkeeper"],
                ["isActive", "Active"],
              ] as const
            ).map(([field, label]) => (
              <Controller
                key={field}
                control={control}
                name={field}
                render={({ field: controller }) => (
                  <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-[var(--border)] bg-white/[0.02] px-3 py-2.5">
                    <span className="text-xs font-medium text-white">{label}</span>
                    <Switch
                      checked={controller.value}
                      onCheckedChange={controller.onChange}
                    />
                  </label>
                )}
              />
            ))}
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="ghost"
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? <Loader2 className="animate-spin" /> : <Save />}
              {player ? "Save player" : "Add player"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
