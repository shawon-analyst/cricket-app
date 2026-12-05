"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Activity, RefreshCw, ShieldCheck, WifiOff } from "lucide-react";
import { Button } from "@/components/ui/button";

export function ConnectionErrorScreen() {
  const router = useRouter();
  const [retrying, setRetrying] = React.useState(false);

  function retry() {
    setRetrying(true);
    // Re-runs the server component. If the database is back, it redirects to
    // the workspace; otherwise this screen is rendered again.
    router.refresh();
    window.setTimeout(() => setRetrying(false), 8_000);
  }

  return (
    <div className="grid min-h-screen page-glow lg:grid-cols-[1.1fr_0.9fr]">
      <section className="relative hidden overflow-hidden border-r border-[var(--border)] p-10 lg:flex lg:flex-col lg:justify-between xl:p-14">
        <div className="flex items-center gap-3">
          <span className="flex size-10 items-center justify-center rounded-xl bg-[var(--primary)] text-[var(--primary-foreground)] shadow-[0_0_40px_-8px_rgba(200,255,77,0.8)]">
            <Activity className="size-5" strokeWidth={2.5} />
          </span>
          <div>
            <p className="text-sm font-bold tracking-[0.2em] text-white">CREASE</p>
            <p className="text-[9px] uppercase tracking-[0.25em] text-[var(--muted)]">
              Match control
            </p>
          </div>
        </div>

        <div className="max-w-xl space-y-6 py-16">
          <p className="eyebrow text-[var(--warning)]">Connection interrupted</p>
          <h1 className="text-balance text-5xl font-semibold leading-[1.05] tracking-tight text-white xl:text-6xl">
            The scorebox
            <br />
            is still here.
            <br />
            <span className="text-[var(--primary)]">We just lost the line.</span>
          </h1>
          <p className="max-w-md text-[15px] leading-relaxed text-[var(--muted)]">
            Your session, teams, matches and every recorded delivery are safe.
            We never switch to a local database or discard a session during an
            outage.
          </p>
        </div>

        <div className="rounded-2xl border border-white/[0.07] bg-[#080d16] p-5">
          <div className="flex items-center gap-2 text-[10px] uppercase tracking-[0.18em] text-[var(--muted)]">
            <ShieldCheck className="size-3.5 text-[var(--success)]" />
            Data integrity protected
          </div>
          <p className="mt-3 text-[11px] leading-relaxed text-[var(--muted)]">
            The delivery log remains the single source of truth. Nothing is
            written until the database confirms it.
          </p>
        </div>
      </section>

      <section className="flex items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-md space-y-6">
          <div className="lg:hidden">
            <div className="flex items-center gap-3">
              <span className="flex size-10 items-center justify-center rounded-xl bg-[var(--primary)] text-[var(--primary-foreground)]">
                <Activity className="size-5" strokeWidth={2.5} />
              </span>
              <div>
                <p className="text-sm font-bold tracking-[0.2em] text-white">CREASE</p>
                <p className="text-[9px] uppercase tracking-[0.25em] text-[var(--muted)]">
                  Match control
                </p>
              </div>
            </div>
          </div>

          <div className="flex size-14 items-center justify-center rounded-2xl border border-[var(--warning)]/25 bg-[var(--warning)]/10 text-[var(--warning)]">
            <WifiOff className="size-7" />
          </div>

          <div className="space-y-2">
            <p className="eyebrow text-[var(--warning)]">Temporary outage</p>
            <h2 className="text-2xl font-semibold tracking-tight text-white">
              We can&apos;t reach your workspace right now.
            </h2>
            <p className="text-sm leading-relaxed text-[var(--muted)]">
              The scoring database did not respond in time. Your session is
              still active and no match data has been changed.
            </p>
          </div>

          <Button
            type="button"
            size="lg"
            className="w-full"
            disabled={retrying}
            onClick={retry}
          >
            <RefreshCw className={retrying ? "animate-spin" : undefined} />
            {retrying ? "Reconnecting…" : "Retry connection"}
          </Button>

          <div className="rounded-2xl border border-[var(--border)] bg-white/[0.02] p-4">
            <p className="flex items-start gap-2.5 text-xs leading-relaxed text-[var(--muted)]">
              <ShieldCheck className="mt-0.5 size-4 shrink-0 text-[var(--success)]" />
              Your sign-in cookie is preserved. If the connection keeps failing,
              check your network and try again in a moment.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
