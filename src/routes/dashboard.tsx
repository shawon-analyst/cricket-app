import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import {
  ArrowRight,
  CheckCircle2,
  CircleDot,
  Plus,
  Shield,
  Target,
  Trophy,
  Users,
  Wand2,
  Zap,
} from "lucide-react";

import { EmptyState } from "@/components/empty-state";
import { MatchCard } from "@/components/matches/match-card";
import { PageHeader } from "@/components/page-header";
import { TeamMark } from "@/components/team-mark";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { FullScreenLoader, useRefreshSignal, useSession } from "@/components/auth/session-provider";
import { formatDate } from "@/lib/utils";
import { dashboardMetrics } from "@/services/match-list";

export function DashboardPage() {
  const { user } = useSession();
  const refreshKey = useRefreshSignal();
  const { data: metrics, isLoading } = useQuery({
    queryKey: ["dashboard", user?.id, refreshKey],
    queryFn: () => dashboardMetrics(user!),
    enabled: Boolean(user),
  });

  if (!user) return null;
  if (isLoading || !metrics) return <FullScreenLoader label="Loading your workspace…" />;

  const firstName = user.name.split(" ")[0];

  const live = metrics.matches.filter((m) =>
    ["live", "paused", "innings_break"].includes(m.match.status),
  );
  const upcoming = metrics.matches.filter((m) =>
    ["draft", "scheduled"].includes(m.match.status),
  );
  const finished = metrics.matches.filter((m) =>
    ["completed", "abandoned"].includes(m.match.status),
  );

  const stats = [
    {
      label: "Matches",
      value: metrics.matches.length,
      icon: Trophy,
      accent: "text-white",
      note: `${metrics.upcoming} upcoming`,
    },
    {
      label: "Live now",
      value: metrics.live,
      icon: CircleDot,
      accent: "text-[var(--danger)]",
      note: "matches in progress",
    },
    {
      label: "Completed",
      value: metrics.completed,
      icon: CheckCircle2,
      accent: "text-[var(--success)]",
      note: "results recorded",
    },
    {
      label: "Teams",
      value: metrics.teams,
      icon: Shield,
      accent: "text-[var(--info)]",
      note: `${metrics.players} players`,
    },
    {
      label: "Runs scored",
      value: metrics.runs,
      icon: Zap,
      accent: "text-[var(--primary)]",
      note: "across your matches",
    },
    {
      label: "Wickets",
      value: metrics.wickets,
      icon: Target,
      accent: "text-[#ff9aa3]",
      note: "recorded dismissals",
    },
  ];

  const setupSteps = [
    { done: metrics.teams > 0, label: "Create your first team", href: "/teams" },
    { done: metrics.players > 0, label: "Add players and roles", href: "/players" },
    { done: metrics.matches.length > 0, label: "Schedule a match", href: "/matches/new" },
  ];
  const setupDone = setupSteps.every((step) => step.done);

  return (
    <div className="space-y-8">
      <PageHeader
        eyebrow="Match control"
        title={`Good to see you, ${firstName}`}
        description="Run the scorebox, publish a live scoreboard and keep every result auditable."
        actions={
          <>
            <Button asChild variant="secondary">
              <Link href="/matches">
                <Trophy /> All matches
              </Link>
            </Button>
            <Button asChild>
              <Link href="/matches/new">
                <Plus /> New match
              </Link>
            </Button>
          </>
        }
      />

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-6">
        {stats.map((stat) => {
          const Icon = stat.icon;
          return (
            <Card key={stat.label} className="overflow-hidden">
              <CardContent className="flex items-start justify-between p-4 sm:p-5">
                <div>
                  <p className="eyebrow">{stat.label}</p>
                  <p className="num mt-2 text-2xl font-semibold text-white sm:text-3xl">
                    {stat.value}
                  </p>
                  <p className="mt-1 text-[10px] text-[var(--muted)] sm:text-[11px]">
                    {stat.note}
                  </p>
                </div>
                <span className="hidden size-9 items-center justify-center rounded-xl border border-white/[0.06] bg-white/[0.03] sm:flex">
                  <Icon className={`size-4 ${stat.accent}`} />
                </span>
              </CardContent>
            </Card>
          );
        })}
      </section>

      {!setupDone ? (
        <section className="surface relative overflow-hidden rounded-2xl p-5 sm:p-6">
          <div className="absolute -right-16 -top-16 size-48 rounded-full bg-[var(--primary)]/10 blur-3xl" />
          <div className="relative flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
            <div className="space-y-1.5">
              <p className="eyebrow flex items-center gap-2 text-[var(--primary)]">
                <Wand2 className="size-3" /> Get match ready
              </p>
              <h2 className="text-lg font-semibold text-white">
                Three steps to your first live scorecard
              </h2>
            </div>
            <div className="grid flex-1 gap-2 sm:grid-cols-3 lg:max-w-2xl">
              {setupSteps.map((step, index) => (
                <Link
                  key={step.label}
                  href={step.href}
                  className="flex items-center gap-2.5 rounded-xl border border-white/[0.07] bg-[#080d16]/70 p-3 text-xs font-medium transition hover:border-[var(--primary)]/30 hover:bg-white/[0.04]"
                >
                  <span
                    className={`flex size-6 shrink-0 items-center justify-center rounded-full text-[10px] font-bold ${
                      step.done
                        ? "bg-[var(--success)]/15 text-[var(--success)]"
                        : "bg-white/[0.06] text-[var(--muted)]"
                    }`}
                  >
                    {step.done ? <CheckCircle2 className="size-3.5" /> : index + 1}
                  </span>
                  <span className={step.done ? "text-[var(--muted)] line-through" : "text-white"}>
                    {step.label}
                  </span>
                </Link>
              ))}
            </div>
          </div>
        </section>
      ) : null}

      <section className="grid gap-6 xl:grid-cols-[1.45fr_1fr]">
        <div className="space-y-4">
          <div className="flex items-end justify-between">
            <div>
              <p className="eyebrow">On the field</p>
              <h2 className="mt-1 text-lg font-semibold text-white">Live & upcoming</h2>
            </div>
            <Button asChild variant="ghost" size="sm">
              <Link href="/matches">
                View all <ArrowRight />
              </Link>
            </Button>
          </div>

          {live.length + upcoming.length === 0 ? (
            <EmptyState
              icon={<Trophy className="size-5" />}
              title="No matches on the board"
              description="Create a fixture, pick the squads and start scoring ball by ball."
              action={
                <Button asChild size="sm">
                  <Link href="/matches/new">
                    <Plus /> Create a match
                  </Link>
                </Button>
              }
            />
          ) : (
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-1 2xl:grid-cols-2">
              {[...live, ...upcoming].slice(0, 4).map((row) => (
                <MatchCard key={row.match.id} row={row} featured={row.match.status === "live"} />
              ))}
            </div>
          )}
        </div>

        <div className="space-y-4">
          <div className="flex items-end justify-between">
            <div>
              <p className="eyebrow">History</p>
              <h2 className="mt-1 text-lg font-semibold text-white">Recent results</h2>
            </div>
            <Badge variant="outline">{finished.length}</Badge>
          </div>

          <Card>
            <CardContent className="p-0">
              {finished.length === 0 ? (
                <p className="px-5 py-10 text-center text-sm text-[var(--muted)]">
                  Completed matches and their scorecards will appear here.
                </p>
              ) : (
                <ul className="divide-y divide-[var(--border)]">
                  {finished.slice(0, 6).map((row) => (
                    <li key={row.match.id}>
                      <Link
                        href={`/matches/${row.match.id}/scorecard`}
                        className="flex items-center gap-3 px-4 py-3 transition hover:bg-white/[0.03]"
                      >
                        <div className="flex -space-x-2">
                          <TeamMark
                            name={row.home?.name ?? "Home"}
                            shortName={row.home?.shortName}
                            primaryColor={row.home?.primaryColor}
                            size="sm"
                          />
                          <TeamMark
                            name={row.away?.name ?? "Away"}
                            shortName={row.away?.shortName}
                            primaryColor={row.away?.primaryColor}
                            size="sm"
                          />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-semibold text-white">
                            {row.home?.shortName ?? "Home"} vs {row.away?.shortName ?? "Away"}
                          </p>
                          <p className="mt-0.5 truncate text-[10px] text-[var(--muted)]">
                            {row.match.resultText ?? formatDate(row.match.matchDate)}
                          </p>
                        </div>
                        <ArrowRight className="size-3.5 shrink-0 text-[var(--muted)]" />
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>

          <div className="grid grid-cols-2 gap-3">
            <Link
              href="/teams"
              className="surface-flat group flex flex-col gap-2 rounded-2xl p-4 transition hover:border-[var(--border-strong)]"
            >
              <Shield className="size-4 text-[var(--info)]" />
              <span className="text-sm font-semibold text-white">Teams</span>
              <span className="text-[11px] text-[var(--muted)]">
                {metrics.teams} registered · manage squads
              </span>
            </Link>
            <Link
              href="/players"
              className="surface-flat group flex flex-col gap-2 rounded-2xl p-4 transition hover:border-[var(--border-strong)]"
            >
              <Users className="size-4 text-[var(--primary)]" />
              <span className="text-sm font-semibold text-white">Players</span>
              <span className="text-[11px] text-[var(--muted)]">
                {metrics.players} active · career stats
              </span>
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
