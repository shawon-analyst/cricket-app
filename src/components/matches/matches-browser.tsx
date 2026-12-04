"use client";

import * as React from "react";
import Link from "next/link";
import { Plus, Search, Trophy } from "lucide-react";
import { MatchCard } from "@/components/matches/match-card";
import { EmptyState } from "@/components/empty-state";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { MatchListRow } from "@/services/match-list";

const FILTERS = [
  { id: "all", label: "All" },
  { id: "live", label: "Live" },
  { id: "upcoming", label: "Upcoming" },
  { id: "completed", label: "Completed" },
  { id: "archived", label: "Archived" },
] as const;

function matchesFilter(row: MatchListRow, filter: (typeof FILTERS)[number]["id"]) {
  const status = row.match.status;
  if (filter === "all") return status !== "archived";
  if (filter === "live") return ["live", "paused", "innings_break"].includes(status);
  if (filter === "upcoming") return ["draft", "scheduled"].includes(status);
  if (filter === "completed") return ["completed", "abandoned"].includes(status);
  return status === "archived";
}

export function MatchesBrowser({ rows }: { rows: MatchListRow[] }) {
  const [filter, setFilter] = React.useState<(typeof FILTERS)[number]["id"]>("all");
  const [query, setQuery] = React.useState("");

  const filtered = rows.filter((row) => {
    if (!matchesFilter(row, filter)) return false;
    if (!query.trim()) return true;
    const needle = query.trim().toLowerCase();
    return [
      row.match.title,
      row.match.venue,
      row.match.tournamentName ?? "",
      row.home?.name ?? "",
      row.away?.name ?? "",
    ]
      .join(" ")
      .toLowerCase()
      .includes(needle);
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <Tabs value={filter} onValueChange={(value) => setFilter(value as typeof filter)}>
          <TabsList className="flex-wrap">
            {FILTERS.map((item) => {
              const count = rows.filter((row) => matchesFilter(row, item.id)).length;
              return (
                <TabsTrigger key={item.id} value={item.id}>
                  {item.label}
                  <span className="ml-1 text-[10px] opacity-60">{count}</span>
                </TabsTrigger>
              );
            })}
          </TabsList>
        </Tabs>
        <div className="relative w-full lg:max-w-xs">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-[#5b6880]" />
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search fixtures, teams, venues…"
            className="pl-10"
            aria-label="Search matches"
          />
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={<Trophy className="size-5" />}
          title={query ? "No matches match your search" : "Nothing here yet"}
          description={
            query
              ? "Try a different team name, venue or tournament."
              : "Create a fixture and the scoring desk will be ready for the first ball."
          }
          action={
            <Button asChild size="sm">
              <Link href="/matches/new">
                <Plus /> New match
              </Link>
            </Button>
          }
        />
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((row) => (
            <MatchCard key={row.match.id} row={row} />
          ))}
        </div>
      )}
    </div>
  );
}
