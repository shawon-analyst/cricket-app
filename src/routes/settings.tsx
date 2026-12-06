import Link from "next/link";
import {
  Activity,
  BookOpen,
  CircleAlert,
  Database,
  HardDrive,
  KeyRound,
  Radio,
  ShieldCheck,
  Sparkles,
} from "lucide-react";

import { useSession } from "@/components/auth/session-provider";
import { AccountSecurity } from "@/components/settings/account-security";
import { CloudSyncPanel } from "@/components/settings/cloud-sync";
import { DataManagement } from "@/components/settings/data-management";
import { PageHeader } from "@/components/page-header";
import { SignOutButton } from "@/components/settings/sign-out-button";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { databaseIsNative, databaseTarget } from "@/lib/db";

export function SettingsPage() {
  const { user } = useSession();
  if (!user) return null;

  const native = databaseIsNative();

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Workspace"
        title="Settings"
        description="Account, storage and the scoring model this workspace runs on."
      />

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-sm">
              <KeyRound className="size-4 text-[var(--primary)]" /> Account
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center gap-3">
              <span className="flex size-12 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.04] text-sm font-bold text-[var(--primary)]">
                {user.name
                  .split(" ")
                  .slice(0, 2)
                  .map((part) => part[0])
                  .join("")
                  .toUpperCase()}
              </span>
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-white">{user.name}</p>
                <p className="truncate text-xs text-[var(--muted)]">{user.email}</p>
              </div>
              <Badge variant={user.role === "admin" ? "primary" : "outline"} className="ml-auto">
                {user.role}
              </Badge>
            </div>
            <Separator />
            <div className="space-y-2 text-xs leading-relaxed text-[var(--muted)]">
              <p className="flex items-start gap-2">
                <ShieldCheck className="mt-0.5 size-3.5 shrink-0 text-[var(--success)]" />
                Passwords are hashed with Argon2id. Sessions are stored in the local
                database and expire after thirty days. Every scoring action is audited
                against this account.
              </p>
              <p className="flex items-start gap-2">
                <CircleAlert className="mt-0.5 size-3.5 shrink-0 text-[var(--info)]" />
                Multiple accounts can sign in on this device. Each one has a completely
                separate workspace of teams, players and matches.
              </p>
            </div>
            <div className="flex justify-end">
              <SignOutButton />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-sm">
              <Database className="size-4 text-[var(--info)]" /> Storage
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            <div className="flex items-center justify-between gap-3">
              <span className="text-[var(--muted)]">Database</span>
              <span className="font-semibold text-white">{databaseTarget()}</span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-[var(--muted)]">Engine</span>
              <span className="font-semibold text-white">
                {native ? "Native SQLite" : "SQLite preview"}
              </span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-[var(--muted)]">Schema prefix</span>
              <code className="rounded-md border border-white/[0.06] bg-white/[0.03] px-2 py-0.5 text-[11px] text-[#c6d3e6]">
                cricket_
              </code>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-[var(--muted)]">Delivery model</span>
              <span className="font-semibold text-white">Event-sourced</span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-[var(--muted)]">Live refresh</span>
              <span className="font-semibold text-white">2-second polling</span>
            </div>
            <Separator />
            <p className="flex items-start gap-2 leading-relaxed text-[var(--muted)]">
              <HardDrive className="mt-0.5 size-3.5 shrink-0 text-[var(--success)]" />
              All data is written to <code>crease.db</code> on this device. No request
              ever leaves the application.
            </p>
          </CardContent>
        </Card>

        <CloudSyncPanel />
        <DataManagement />
        <AccountSecurity />

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-sm">
              <Activity className="size-4 text-[var(--primary)]" /> Scoring model
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2.5 text-xs leading-relaxed text-[var(--muted)]">
            <p className="flex items-start gap-2">
              <Sparkles className="mt-0.5 size-3.5 shrink-0 text-[var(--primary)]" />
              Every aggregate — score, extras, strike, bowler figures, fall of wickets —
              is rebuilt from stored deliveries. Corrections never leave stale numbers.
            </p>
            <p className="flex items-start gap-2">
              <Radio className="mt-0.5 size-3.5 shrink-0 text-[var(--info)]" />
              T10, T20, ODI, Test and custom formats are supported with configurable
              innings, overs, wickets, declarations and follow-on.
            </p>
            <p className="flex items-start gap-2">
              <BookOpen className="mt-0.5 size-3.5 shrink-0 text-[var(--warning)]" />
              The full Laws mapping and known limitations are documented in{" "}
              <code>CRICKET_RULES.md</code>.
            </p>
            <div className="flex flex-wrap gap-2 pt-2">
              <Button asChild variant="secondary" size="sm">
                <Link href="/matches">Open matches</Link>
              </Button>
              <Button asChild variant="ghost" size="sm">
                <Link href="/players">Player registry</Link>
              </Button>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-sm">
              <CircleAlert className="size-4 text-[var(--warning)]" /> Known limits
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-xs leading-relaxed text-[var(--muted)]">
            <p>· DLS / revised targets are not calculated automatically.</p>
            <p>
              · Super overs are recorded as an enabled competition rule but are not
              simulated by the innings engine.
            </p>
            <p>
              · A Test draw or time-limited finish is recorded manually through the
              result action.
            </p>
            <p>
              · Ball tracking, wagon wheels and field placement are outside the current
              scope.
            </p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
