"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  Pencil,
  Plus,
  Search,
  Trash2,
  UserRound,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { PlayerFormDialog } from "@/components/players/player-form-dialog";
import { EmptyState } from "@/components/empty-state";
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
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { apiFetch, errorMessage } from "@/lib/client-api";
import { initials, titleCase } from "@/lib/utils";
import type { players, teams } from "@/lib/db/schema";
import type { CareerStats } from "@/services/player-stats";

type PlayerRow = typeof players.$inferSelect;
type TeamRow = typeof teams.$inferSelect;

export interface PlayerListItem {
  player: PlayerRow;
  team: TeamRow | null;
}

function StatValue({ value }: { value: number | string | null }) {
  return (
    <span className="num text-xs text-[#c6d3e6]">
      {value === null || value === "" ? "—" : value}
    </span>
  );
}

export function PlayersBrowser({
  rows,
  stats,
  teams,
  userId,
}: {
  rows: PlayerListItem[];
  stats: Record<string, CareerStats>;
  teams: { id: string; name: string; shortName: string; primaryColor: string; createdBy: string | null }[];
  userId: string;
}) {
  const router = useRouter();
  const [query, setQuery] = React.useState("");
  const [teamFilter, setTeamFilter] = React.useState("all");
  const [showInactive, setShowInactive] = React.useState(false);
  const [formOpen, setFormOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<PlayerRow | null>(null);
  const [deleting, setDeleting] = React.useState<PlayerRow | null>(null);
  const [busy, setBusy] = React.useState(false);

  const filtered = rows.filter(({ player, team }) => {
    if (!showInactive && !player.isActive) return false;
    if (teamFilter !== "all") {
      if (teamFilter === "free" && player.teamId) return false;
      if (teamFilter !== "free" && player.teamId !== teamFilter) return false;
    }
    if (!query.trim()) return true;
    const needle = query.trim().toLowerCase();
    return [player.fullName, player.role, team?.name ?? ""]
      .join(" ")
      .toLowerCase()
      .includes(needle);
  });

  function openCreate() {
    setEditing(null);
    setFormOpen(true);
  }

  function openEdit(player: PlayerRow) {
    setEditing(player);
    setFormOpen(true);
  }

  async function remove() {
    if (!deleting) return;
    setBusy(true);
    try {
      const result = await apiFetch<{ softDeleted: boolean }>(
        `/api/players/${deleting.id}`,
        { method: "DELETE" },
      );
      toast.success(
        result.softDeleted
          ? "Player deactivated — match history is preserved."
          : "Player deleted.",
      );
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
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-1 flex-col gap-2 sm:flex-row">
          <div className="relative flex-1 sm:max-w-xs">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-[#5b6880]" />
            <Input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search players…"
              className="pl-10"
              aria-label="Search players"
            />
          </div>
          <Select value={teamFilter} onValueChange={setTeamFilter}>
            <SelectTrigger className="sm:w-52">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All teams</SelectItem>
              <SelectItem value="free">Free agents</SelectItem>
              {teams.map((team) => (
                <SelectItem key={team.id} value={team.id}>
                  {team.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button
            variant={showInactive ? "secondary" : "ghost"}
            onClick={() => setShowInactive((value) => !value)}
          >
            <Users /> {showInactive ? "Showing inactive" : "Active only"}
          </Button>
        </div>
        <Button onClick={openCreate}>
          <Plus /> Add player
        </Button>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={<UserRound className="size-5" />}
          title={query ? "No players match your search" : "No players registered"}
          description={
            query
              ? "Try a different name, role or team."
              : "Add players once and select them in every match squad."
          }
          action={
            <Button size="sm" onClick={openCreate}>
              <Plus /> Add player
            </Button>
          }
        />
      ) : (
        <Card className="overflow-hidden">
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[900px] text-left text-sm">
                <thead>
                  <tr className="border-b border-[var(--border)] text-[10px] uppercase tracking-[0.14em] text-[var(--muted)]">
                    <th className="px-4 py-3 font-semibold">Player</th>
                    <th className="px-3 py-3 font-semibold">Team</th>
                    <th className="px-3 py-3 text-right font-semibold">M</th>
                    <th className="px-3 py-3 text-right font-semibold">Runs</th>
                    <th className="px-3 py-3 text-right font-semibold">HS</th>
                    <th className="px-3 py-3 text-right font-semibold">Avg</th>
                    <th className="px-3 py-3 text-right font-semibold">SR</th>
                    <th className="px-3 py-3 text-right font-semibold">Wkts</th>
                    <th className="px-3 py-3 text-right font-semibold">Econ</th>
                    <th className="px-4 py-3 text-right font-semibold"> </th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map(({ player, team }) => {
                    const career = stats[player.id];
                    const manage = player.createdBy === userId;
                    return (
                      <tr
                        key={player.id}
                        className="border-b border-white/[0.04] transition last:border-0 hover:bg-white/[0.02]"
                      >
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2.5">
                            <span className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/[0.04] text-[10px] font-bold text-[var(--primary)]">
                              {initials(player.fullName)}
                            </span>
                            <div className="min-w-0">
                              <p className="flex items-center gap-1.5 truncate font-medium text-white">
                                {player.fullName}
                                {!player.isActive ? (
                                  <Badge variant="outline">Inactive</Badge>
                                ) : null}
                              </p>
                              <p className="text-[10px] uppercase tracking-wider text-[var(--muted)]">
                                {titleCase(player.role)}
                                {player.isCaptain ? " · C" : ""}
                                {player.isWicketkeeper ? " · WK" : ""}
                                {player.jerseyNumber
                                  ? ` · #${player.jerseyNumber}`
                                  : ""}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="px-3 py-3">
                          {team ? (
                            <span className="flex items-center gap-2 text-xs text-[#c6d3e6]">
                              <TeamMark
                                name={team.name}
                                shortName={team.shortName}
                                primaryColor={team.primaryColor}
                                size="sm"
                              />
                              <span className="truncate">{team.shortName}</span>
                            </span>
                          ) : (
                            <span className="text-xs text-[var(--muted)]">Free agent</span>
                          )}
                        </td>
                        <td className="num px-3 py-3 text-right text-xs text-[#c6d3e6]">
                          {career?.matches ?? 0}
                        </td>
                        <td className="num px-3 py-3 text-right text-xs font-semibold text-white">
                          {career?.batting.runs ?? 0}
                        </td>
                        <td className="px-3 py-3 text-right">
                          <StatValue value={career?.batting.highestScore ?? 0} />
                        </td>
                        <td className="px-3 py-3 text-right">
                          <StatValue
                            value={
                              career?.batting.average === null ||
                              career?.batting.average === undefined
                                ? null
                                : career.batting.average.toFixed(2)
                            }
                          />
                        </td>
                        <td className="px-3 py-3 text-right">
                          <StatValue
                            value={
                              career
                                ? career.batting.strikeRate.toFixed(2)
                                : null
                            }
                          />
                        </td>
                        <td className="num px-3 py-3 text-right text-xs font-semibold text-[var(--primary)]">
                          {career?.bowling.wickets ?? 0}
                        </td>
                        <td className="px-3 py-3 text-right">
                          <StatValue
                            value={
                              career?.bowling.economy === null ||
                              career?.bowling.economy === undefined
                                ? null
                                : career.bowling.economy.toFixed(2)
                            }
                          />
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center justify-end gap-1">
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              onClick={() => openEdit(player)}
                              aria-label={`Edit ${player.fullName}`}
                            >
                              <Pencil />
                            </Button>
                            {manage ? (
                              <Button
                                variant="ghost"
                                size="icon-sm"
                                onClick={() => setDeleting(player)}
                                aria-label={`Delete ${player.fullName}`}
                              >
                                <Trash2 />
                              </Button>
                            ) : null}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      )}

      <PlayerFormDialog
        open={formOpen}
        onOpenChange={setFormOpen}
        player={editing}
        teams={teams}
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
            <AlertDialogTitle>
              Delete {deleting?.fullName ?? "this player"}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              Players used in a match are deactivated instead of deleted, so historical
              scorecards stay intact.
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
              {busy ? "Removing…" : "Delete player"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
