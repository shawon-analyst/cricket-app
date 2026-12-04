"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Pencil, Plus, Shield, Trash2, Users } from "lucide-react";
import { toast } from "sonner";
import { EmptyState } from "@/components/empty-state";
import { TeamFormDialog } from "@/components/teams/team-form-dialog";
import { TeamMark } from "@/components/team-mark";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { apiFetch, errorMessage } from "@/lib/client-api";
import type { players, teams } from "@/lib/db/schema";

type TeamRow = typeof teams.$inferSelect;
type PlayerRow = typeof players.$inferSelect;

export interface TeamWithPlayers extends TeamRow {
  players: PlayerRow[];
}

export function TeamsBoard({
  teams,
  userId,
}: {
  teams: TeamWithPlayers[];
  userId: string;
}) {
  const router = useRouter();
  const [formOpen, setFormOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<TeamRow | null>(null);
  const [deleting, setDeleting] = React.useState<TeamRow | null>(null);
  const [busy, setBusy] = React.useState(false);

  function openCreate() {
    setEditing(null);
    setFormOpen(true);
  }

  function openEdit(team: TeamRow) {
    setEditing(team);
    setFormOpen(true);
  }

  async function remove() {
    if (!deleting) return;
    setBusy(true);
    try {
      await apiFetch(`/api/teams/${deleting.id}`, { method: "DELETE" });
      toast.success("Team deleted.");
      setDeleting(null);
      router.refresh();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs text-[var(--muted)]">
          {teams.length} team{teams.length === 1 ? "" : "s"} ·{" "}
          {teams.reduce((total, team) => total + team.players.length, 0)} active players
        </p>
        <Button onClick={openCreate}>
          <Plus /> Add team
        </Button>
      </div>

      {teams.length === 0 ? (
        <EmptyState
          icon={<Shield className="size-5" />}
          title="No teams yet"
          description="Create your first club or side, then add players to its squad."
          action={
            <Button size="sm" onClick={openCreate}>
              <Plus /> Create team
            </Button>
          }
        />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {teams.map((team) => {
            const manage = team.createdBy === userId;
            return (
              <article
                key={team.id}
                className="surface group relative overflow-hidden rounded-2xl p-5 transition hover:border-[var(--border-strong)]"
              >
                <span
                  className="absolute -right-10 -top-10 size-32 rounded-full opacity-20 blur-3xl"
                  style={{ background: team.primaryColor }}
                />
                <div className="relative flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <TeamMark
                      name={team.name}
                      shortName={team.shortName}
                      primaryColor={team.primaryColor}
                      size="lg"
                    />
                    <div className="min-w-0">
                      <h3 className="truncate text-base font-semibold text-white">
                        {team.name}
                      </h3>
                      <p className="text-[10px] uppercase tracking-[0.18em] text-[var(--muted)]">
                        {team.shortName}
                      </p>
                    </div>
                  </div>
                  <div className="flex shrink-0 gap-1">
                    {manage ? (
                      <>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          onClick={() => openEdit(team)}
                          aria-label={`Edit ${team.name}`}
                        >
                          <Pencil />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          onClick={() => setDeleting(team)}
                          aria-label={`Delete ${team.name}`}
                        >
                          <Trash2 />
                        </Button>
                      </>
                    ) : null}
                  </div>
                </div>

                <div className="relative mt-5 flex items-center justify-between gap-3 border-t border-[var(--border)] pt-3">
                  <span className="flex items-center gap-1.5 text-xs text-[var(--muted)]">
                    <Users className="size-3.5" /> {team.players.length} registered
                  </span>
                  <div className="flex items-center gap-1.5">
                    <span
                      className="size-2.5 rounded-full border border-white/20"
                      style={{ background: team.primaryColor }}
                    />
                    <span
                      className="size-2.5 rounded-full border border-white/20"
                      style={{ background: team.secondaryColor }}
                    />
                    <Badge variant="outline">{team.shortName}</Badge>
                  </div>
                </div>

                {team.players.length > 0 ? (
                  <p className="relative mt-3 truncate text-[11px] leading-relaxed text-[var(--muted)]">
                    {team.players
                      .slice(0, 5)
                      .map((player) => player.fullName)
                      .join(" · ")}
                    {team.players.length > 5
                      ? ` +${team.players.length - 5} more`
                      : ""}
                  </p>
                ) : (
                  <p className="relative mt-3 text-[11px] text-[var(--muted)]">
                    No players yet — add them from the Players page.
                  </p>
                )}
              </article>
            );
          })}
        </div>
      )}

      <TeamFormDialog
        open={formOpen}
        onOpenChange={setFormOpen}
        team={editing}
        onSaved={() => router.refresh()}
      />

      <AlertDialog
        open={Boolean(deleting)}
        onOpenChange={(open) => {
          if (!open) setDeleting(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {deleting?.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              A team attached to any match cannot be deleted — archive the match or keep
              the team for historical records.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={busy}
              onClick={(event) => {
                event.preventDefault();
                void remove();
              }}
            >
              {busy ? "Deleting…" : "Delete team"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
