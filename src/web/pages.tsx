"use client";

import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, Navigate, useLocation, useParams } from "react-router-dom";
import {
  Activity,
  ArrowRight,
  CalendarDays,
  Cloud,
  Loader2,
  LogOut,
  MapPin,
  ShieldCheck,
  Trophy,
  Users,
} from "lucide-react";
import { toast } from "sonner";

import { PublicLive } from "@/components/live/public-live";
import { StatusPill } from "@/components/status-pill";
import { TeamMark } from "@/components/team-mark";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { errorMessage } from "@/lib/client-api";
import {
  cloudDashboard,
  cloudMatch,
  cloudPublicMatch,
} from "@/lib/cloud/client";
import type { MatchListRow } from "@/services/match-list";
import { formatDate, oversText } from "@/lib/utils";
import { useWebSession } from "./session";

function Brand() {
  return (
    <Link to="/dashboard" className="flex items-center gap-3">
      <span className="flex size-10 items-center justify-center rounded-xl bg-[var(--primary)] text-[var(--primary-foreground)] shadow-[0_0_40px_-8px_rgba(200,255,77,0.8)]">
        <Activity className="size-5" strokeWidth={2.5} />
      </span>
      <div>
        <p className="text-sm font-bold tracking-[0.2em] text-white">CREASE</p>
        <p className="text-[9px] uppercase tracking-[0.25em] text-[var(--muted)]">
          Cloud scorebox
        </p>
      </div>
    </Link>
  );
}

function Loader({ label = "Loading your scorebox…" }: { label?: string }) {
  return (
    <div className="flex min-h-screen items-center justify-center page-glow">
      <div className="flex flex-col items-center gap-4">
        <span className="size-6 animate-spin rounded-full border-2 border-[var(--primary)]/30 border-t-[var(--primary)]" />
        <p className="text-xs uppercase tracking-[0.2em] text-[var(--muted)]">{label}</p>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*                                   Auth                                     */
/* -------------------------------------------------------------------------- */

export function AuthPage({ mode }: { mode: "login" | "register" }) {
  const { user, loading, signIn, signUp } = useWebSession();
  const location = useLocation();
  const [submitting, setSubmitting] = React.useState(false);
  const [name, setName] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [confirmPassword, setConfirmPassword] = React.useState("");

  if (loading) return <Loader />;
  if (user) {
    const from = (location.state as { from?: string } | null)?.from;
    return <Navigate to={from ?? "/dashboard"} replace />;
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (mode === "register" && password !== confirmPassword) {
      toast.error("Passwords do not match.");
      return;
    }
    setSubmitting(true);
    try {
      if (mode === "login") {
        const account = await signIn({ email, password });
        toast.success(`Welcome back, ${account.name.split(" ")[0]}`);
      } else {
        const account = await signUp({ name, email, password, confirmPassword });
        toast.success(`Welcome, ${account.name.split(" ")[0]}`);
      }
    } catch (error) {
      toast.error(errorMessage(error));
      setSubmitting(false);
    }
  }

  return (
    <div className="grid min-h-screen page-glow lg:grid-cols-[1.1fr_0.9fr]">
      <section className="hidden flex-col justify-between border-r border-[var(--border)] p-10 lg:flex xl:p-14">
        <Brand />
        <div className="max-w-lg space-y-6 py-16">
          <p className="eyebrow text-[var(--primary)]">One account, every device</p>
          <h1 className="text-balance text-5xl font-semibold leading-[1.05] tracking-tight text-white">
            Your season.
            <br />
            <span className="text-[var(--primary)]">On every screen.</span>
          </h1>
          <p className="max-w-md text-[15px] leading-relaxed text-[var(--muted)]">
            Sign in to see your private match history from any device. Score on the
            desktop app offline; the cloud keeps a canonical copy of every delivery.
          </p>
          <ul className="space-y-3 text-sm text-[#c6d3e6]">
            {[
              "Private history — never another scorer's matches",
              "Native app scores offline, then syncs",
              "Same account on Windows, Android and the web",
            ].map((item) => (
              <li key={item} className="flex items-start gap-2.5">
                <ShieldCheck className="mt-0.5 size-4 shrink-0 text-[var(--primary)]" />
                {item}
              </li>
            ))}
          </ul>
        </div>
        <p className="text-[11px] text-[var(--muted)]">
          Passwords are hashed with Argon2id. Sessions use secure HttpOnly cookies.
        </p>
      </section>

      <section className="flex items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-sm space-y-7">
          <div className="lg:hidden">
            <Brand />
          </div>
          <div className="space-y-2">
            <p className="eyebrow flex items-center gap-2">
              <Cloud className="size-3 text-[var(--primary)]" />
              {mode === "login" ? "Welcome back" : "Create your account"}
            </p>
            <h2 className="text-2xl font-semibold tracking-tight text-white">
              {mode === "login" ? "Sign in to CREASE" : "Start your scorebox"}
            </h2>
            <p className="text-sm leading-relaxed text-[var(--muted)]">
              {mode === "login"
                ? "Your teams and matches are private to your account."
                : "One account works on the desktop app, Android and the web."}
            </p>
          </div>

          <form onSubmit={(event) => void submit(event)} className="space-y-4" noValidate>
            {mode === "register" ? (
              <div className="space-y-2">
                <Label htmlFor="name">Full name</Label>
                <Input
                  id="name"
                  autoComplete="name"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  placeholder="Your name"
                  required
                />
              </div>
            ) : null}
            <div className="space-y-2">
              <Label htmlFor="email">Email</Label>
              <Input
                id="email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="scorer@club.com"
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="password">Password</Label>
              <Input
                id="password"
                type="password"
                autoComplete={mode === "login" ? "current-password" : "new-password"}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="••••••••"
                minLength={mode === "register" ? 8 : undefined}
                required
              />
            </div>
            {mode === "register" ? (
              <div className="space-y-2">
                <Label htmlFor="confirmPassword">Confirm password</Label>
                <Input
                  id="confirmPassword"
                  type="password"
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(event) => setConfirmPassword(event.target.value)}
                  placeholder="Repeat your password"
                  minLength={8}
                  required
                />
              </div>
            ) : null}

            <Button type="submit" size="lg" className="w-full" disabled={submitting}>
              {submitting ? (
                <>
                  <Loader2 className="animate-spin" />
                  {mode === "login" ? "Signing in…" : "Creating account…"}
                </>
              ) : (
                <>
                  {mode === "login" ? "Enter match control" : "Create account"}
                  <ArrowRight />
                </>
              )}
            </Button>
          </form>

          <p className="text-center text-xs text-[var(--muted)]">
            {mode === "login" ? (
              <>
                New here?{" "}
                <Link to="/register" className="font-semibold text-[var(--primary)] hover:underline">
                  Create an account
                </Link>
              </>
            ) : (
              <>
                Already have an account?{" "}
                <Link to="/login" className="font-semibold text-[var(--primary)] hover:underline">
                  Sign in
                </Link>
              </>
            )}
          </p>
        </div>
      </section>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*                                  History                                   */
/* -------------------------------------------------------------------------- */

function WebMatchCard({ row }: { row: MatchListRow }) {
  const { match } = row;
  const home = row.home;
  const away = row.away;
  return (
    <Link
      to={`/matches/${match.id}`}
      className="surface group block overflow-hidden rounded-2xl transition hover:border-[var(--border-strong)]"
    >
      <div className="flex items-center justify-between gap-3 border-b border-[var(--border)] px-4 py-3">
        <div className="flex min-w-0 items-center gap-2">
          <StatusPill status={match.status} />
          <span className="truncate text-[10px] uppercase tracking-[0.14em] text-[var(--muted)]">
            {match.format}
            {match.tournamentName ? ` · ${match.tournamentName}` : ""}
          </span>
        </div>
        <ArrowRight className="size-4 text-[var(--muted)] transition group-hover:text-white" />
      </div>
      <div className="space-y-1 p-2">
        {[
          { team: home, innings: row.innings.filter((i) => i.battingTeamId === match.homeTeamId) },
          { team: away, innings: row.innings.filter((i) => i.battingTeamId === match.awayTeamId) },
        ].map(({ team, innings }, index) => (
          <div key={index} className="flex items-center gap-3 rounded-xl px-3 py-2.5">
            <TeamMark
              name={team?.name ?? (index === 0 ? "Home" : "Away")}
              shortName={team?.shortName}
              primaryColor={team?.primaryColor}
              size="md"
            />
            <p className="min-w-0 flex-1 truncate text-sm font-semibold text-white">
              {team?.name ?? (index === 0 ? "Home" : "Away")}
            </p>
            <div className="text-right">
              {innings.length === 0 ? (
                <p className="num text-sm text-[var(--muted)]">—</p>
              ) : (
                innings.map((inn) => (
                  <p key={inn.id} className="num text-sm font-semibold text-white">
                    {inn.totalRuns}
                    <span className="text-[var(--muted)]">/{inn.wickets}</span>
                  </p>
                ))
              )}
            </div>
          </div>
        ))}
      </div>
      {match.resultText ? (
        <p className="border-t border-[var(--border)] bg-[var(--primary)]/[0.05] px-4 py-2.5 text-xs font-medium text-[var(--primary)]">
          {match.resultText}
        </p>
      ) : row.currentInnings ? (
        <p className="border-t border-[var(--border)] px-4 py-2.5 text-[11px] text-[var(--muted)]">
          {row.currentInnings.status === "in_progress" ? "In progress · " : ""}
          {row.currentInnings.totalRuns}/{row.currentInnings.wickets} (
          {oversText(row.currentInnings.legalBalls, match.ballsPerOver)} ov)
        </p>
      ) : null}
      <div className="flex items-center gap-4 border-t border-[var(--border)] px-4 py-2.5 text-[10px] text-[var(--muted)]">
        <span className="flex items-center gap-1.5">
          <CalendarDays className="size-3" />
          {formatDate(match.matchDate)}
        </span>
        <span className="flex min-w-0 items-center gap-1.5">
          <MapPin className="size-3 shrink-0" />
          <span className="truncate">{match.venue}</span>
        </span>
      </div>
    </Link>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-2xl border border-white/[0.07] bg-white/[0.03] p-4">
      <p className="num text-2xl font-semibold text-white">{value}</p>
      <p className="mt-1 text-[10px] uppercase tracking-[0.18em] text-[var(--muted)]">
        {label}
      </p>
    </div>
  );
}

export function HistoryPage() {
  const { user, loading, signOut } = useWebSession();
  const location = useLocation();

  const { data, isLoading, error } = useQuery({
    queryKey: ["cloud-dashboard", user?.id],
    enabled: Boolean(user),
    queryFn: () => cloudDashboard(),
  });

  if (loading) return <Loader />;
  if (!user) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }

  return (
    <div className="min-h-screen page-glow">
      <header className="border-b border-[var(--border)] bg-[#06090f]/80 backdrop-blur-xl">
        <div className="mx-auto flex w-full max-w-5xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <Brand />
          <div className="flex items-center gap-3">
            <div className="hidden text-right sm:block">
              <p className="text-xs font-semibold text-white">{user.name}</p>
              <p className="text-[10px] text-[var(--muted)]">{user.email}</p>
            </div>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                void signOut();
              }}
            >
              <LogOut /> Sign out
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-5xl space-y-6 px-4 py-6 sm:px-6">
        <div className="space-y-1">
          <p className="eyebrow text-[var(--primary)]">Your private history</p>
          <h1 className="text-2xl font-semibold tracking-tight text-white">
            Match control
          </h1>
          <p className="text-sm text-[var(--muted)]">
            Every match you score on any device, in one place.
          </p>
        </div>

        {isLoading ? (
          <div className="flex items-center gap-2 text-xs text-[var(--muted)]">
            <Loader2 className="size-4 animate-spin" /> Loading your matches…
          </div>
        ) : error ? (
          <Card>
            <CardContent className="py-6 text-sm text-[var(--danger)]">
              {errorMessage(error)}
            </CardContent>
          </Card>
        ) : data ? (
          <>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Stat label="Matches" value={data.matches.length} />
              <Stat label="Live" value={data.live} />
              <Stat label="Completed" value={data.completed} />
              <Stat label="Runs scored" value={data.runs} />
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Stat label="Teams" value={data.teams} />
              <Stat label="Players" value={data.players} />
              <Stat label="Wickets" value={data.wickets} />
              <Stat label="Upcoming" value={data.upcoming} />
            </div>

            {data.matches.length === 0 ? (
              <Card>
                <CardContent className="space-y-3 py-10 text-center">
                  <Trophy className="mx-auto size-8 text-[var(--muted)]" />
                  <p className="text-sm font-semibold text-white">No matches yet</p>
                  <p className="mx-auto max-w-sm text-xs leading-relaxed text-[var(--muted)]">
                    Score a match in the CREASE desktop app. It will sync here
                    automatically so you can follow it from any device.
                  </p>
                </CardContent>
              </Card>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                {data.matches.map((row) => (
                  <WebMatchCard key={row.match.id} row={row} />
                ))}
              </div>
            )}
          </>
        ) : null}
      </main>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*                              Match / public                                */
/* -------------------------------------------------------------------------- */

export function OwnMatchPage() {
  const { id } = useParams<{ id: string }>();
  const { user, loading } = useWebSession();
  const location = useLocation();
  const { data, isLoading, error } = useQuery({
    queryKey: ["cloud-match", id],
    enabled: Boolean(user && id),
    queryFn: () => cloudMatch(id!),
  });

  if (loading) return <Loader />;
  if (!user) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }
  if (isLoading) return <Loader label="Loading the match…" />;
  if (error || !data) {
    return (
      <div className="flex min-h-screen items-center justify-center page-glow px-6">
        <Card className="max-w-md">
          <CardHeader>
            <CardTitle>Match unavailable</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4 text-sm text-[var(--muted)]">
            <p>{error ? errorMessage(error) : "This match was not found."}</p>
            <Button asChild variant="secondary" size="sm">
              <Link to="/dashboard">Back to history</Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <PublicLive
      initialState={data}
      shareCode={data.match.shareCode}
      fetchState={() => cloudPublicMatch(data.match.shareCode)}
    />
  );
}

export function PublicMatchPage() {
  const { code } = useParams<{ code: string }>();
  const { data, isLoading } = useQuery({
    queryKey: ["cloud-public", code],
    enabled: Boolean(code),
    queryFn: () => cloudPublicMatch(code!),
  });

  if (isLoading) return <Loader label="Loading the live score…" />;
  if (!data) {
    return (
      <div className="flex min-h-screen items-center justify-center page-glow px-6">
        <Card className="max-w-md">
          <CardHeader>
            <CardTitle>Match not found</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4 text-sm text-[var(--muted)]">
            <p>The share link may have expired or been mistyped.</p>
            <Button asChild variant="secondary" size="sm">
              <Link to="/login">Go to sign in</Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  return <PublicLive initialState={data} shareCode={code!} fetchState={cloudPublicMatch} />;
}

export function WebNotFound() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 page-glow px-6 text-center">
      <Users className="size-8 text-[var(--muted)]" />
      <h1 className="text-xl font-semibold text-white">Page not found</h1>
      <Button asChild variant="secondary" size="sm">
        <Link to="/dashboard">Back to your scorebox</Link>
      </Button>
    </div>
  );
}
