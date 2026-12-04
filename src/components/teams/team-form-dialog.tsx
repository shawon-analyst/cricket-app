"use client";

import * as React from "react";
import { useForm, useWatch } from "react-hook-form";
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
import { apiFetch, errorMessage } from "@/lib/client-api";
import type { teams } from "@/lib/db/schema";

type TeamRow = typeof teams.$inferSelect;

const schema = z.object({
  name: z.string().trim().min(2, "Enter the team name.").max(80),
  shortName: z
    .string()
    .trim()
    .min(2, "Use at least two characters.")
    .max(8, "Use no more than eight characters."),
  primaryColor: z.string().regex(/^#[0-9a-fA-F]{6}$/, "Use a six-digit hex colour."),
  secondaryColor: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/, "Use a six-digit hex colour."),
  logoUrl: z.string().trim().max(500),
});

type FormValues = z.infer<typeof schema>;

export function TeamFormDialog({
  open,
  onOpenChange,
  team,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  team?: TeamRow | null;
  onSaved?: () => void;
}) {
  const [submitting, setSubmitting] = React.useState(false);
  const {
    register,
    handleSubmit,
    reset,
    control,
    formState: { errors },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      name: "",
      shortName: "",
      primaryColor: "#C8FF4D",
      secondaryColor: "#111C2E",
      logoUrl: "",
    },
  });

  const primaryColor =
    useWatch({ control, name: "primaryColor" }) ?? "#C8FF4D";
  const secondaryColor =
    useWatch({ control, name: "secondaryColor" }) ?? "#111C2E";

  React.useEffect(() => {
    if (!open) return;
    reset({
      name: team?.name ?? "",
      shortName: team?.shortName ?? "",
      primaryColor: team?.primaryColor ?? "#C8FF4D",
      secondaryColor: team?.secondaryColor ?? "#111C2E",
      logoUrl: team?.logoUrl ?? "",
    });
  }, [open, team, reset]);

  async function onSubmit(values: FormValues) {
    setSubmitting(true);
    try {
      const body = { ...values, logoUrl: values.logoUrl || undefined };
      if (team) {
        await apiFetch(`/api/teams/${team.id}`, {
          method: "PATCH",
          body: JSON.stringify(body),
        });
        toast.success("Team updated.");
      } else {
        await apiFetch("/api/teams", {
          method: "POST",
          body: JSON.stringify(body),
        });
        toast.success("Team created.");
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
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{team ? "Edit team" : "Create a team"}</DialogTitle>
          <DialogDescription>
            Team colours are used across scorecards and the public live board.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
          <div className="space-y-1.5">
            <Label htmlFor="team-name">Team name</Label>
            <Input
              id="team-name"
              placeholder="e.g. Northside Cricket Club"
              aria-invalid={Boolean(errors.name)}
              {...register("name")}
            />
            {errors.name ? (
              <p className="text-xs text-[var(--danger)]">{errors.name.message}</p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="short-name">Short name</Label>
            <Input
              id="short-name"
              placeholder="NCC"
              maxLength={8}
              aria-invalid={Boolean(errors.shortName)}
              {...register("shortName")}
            />
            {errors.shortName ? (
              <p className="text-xs text-[var(--danger)]">{errors.shortName.message}</p>
            ) : null}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="primary-color">Primary colour</Label>
              <div className="flex items-center gap-2">
                <span
                  className="size-9 shrink-0 rounded-lg border border-white/10"
                  style={{ background: primaryColor }}
                />
                <Input id="primary-color" {...register("primaryColor")} />
              </div>
              {errors.primaryColor ? (
                <p className="text-xs text-[var(--danger)]">
                  {errors.primaryColor.message}
                </p>
              ) : null}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="secondary-color">Secondary colour</Label>
              <div className="flex items-center gap-2">
                <span
                  className="size-9 shrink-0 rounded-lg border border-white/10"
                  style={{ background: secondaryColor }}
                />
                <Input id="secondary-color" {...register("secondaryColor")} />
              </div>
              {errors.secondaryColor ? (
                <p className="text-xs text-[var(--danger)]">
                  {errors.secondaryColor.message}
                </p>
              ) : null}
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="logo-url">Logo URL (optional)</Label>
            <Input
              id="logo-url"
              placeholder="https://…"
              {...register("logoUrl")}
            />
          </div>

          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? <Loader2 className="animate-spin" /> : <Save />}
              {team ? "Save team" : "Create team"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
