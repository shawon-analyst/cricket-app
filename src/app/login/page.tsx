import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Activity, BarChart3, Radio, ShieldCheck, Zap } from "lucide-react";
import { LoginForm } from "@/components/auth/login-form";
import { getCurrentUserForPage } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Sign in" };

const features = [
  {
    icon: Radio,
    title: "Live, ball-by-ball",
    body: "A public scoreboard that updates within two seconds of every delivery.",
  },
  {
    icon: ShieldCheck,
    title: "Correctable by design",
    body: "Undo, restore and amend any ball with a full audit trail behind it.",
  },
  {
    icon: BarChart3,
    title: "Real scorecards",
    body: "Batting, bowling, fall of wickets and partnerships derived from events.",
  },
];

export default async function LoginPage() {
  const user = await getCurrentUserForPage();
  if (user) redirect("/dashboard");

  return (
    <div className="grid min-h-screen page-glow lg:grid-cols-[1.15fr_0.85fr]">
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
          <p className="eyebrow text-[var(--primary)]">Built for the scorebox</p>
          <h1 className="text-balance text-5xl font-semibold leading-[1.05] tracking-tight text-white xl:text-6xl">
            Every ball.
            <br />
            Every wicket.
            <br />
            <span className="text-[var(--primary)]">One source of truth.</span>
          </h1>
          <p className="max-w-md text-[15px] leading-relaxed text-[var(--muted)]">
            A production-grade scoring desk for clubs and leagues. The delivery log is
            the scorecard — nothing is estimated, nothing drifts.
          </p>

          <div className="grid gap-3 pt-4 sm:grid-cols-3">
            {features.map((feature) => {
              const Icon = feature.icon;
              return (
                <div
                  key={feature.title}
                  className="rounded-2xl border border-white/[0.07] bg-white/[0.03] p-4"
                >
                  <Icon className="size-4 text-[var(--primary)]" />
                  <p className="mt-3 text-xs font-semibold text-white">{feature.title}</p>
                  <p className="mt-1 text-[11px] leading-relaxed text-[var(--muted)]">
                    {feature.body}
                  </p>
                </div>
              );
            })}
          </div>
        </div>

        <div className="relative overflow-hidden rounded-2xl border border-white/[0.07] bg-[#080d16] p-5">
          <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-[var(--primary)]/60 to-transparent" />
          <div className="flex items-center justify-between text-[10px] uppercase tracking-[0.18em] text-[var(--muted)]">
            <span className="flex items-center gap-2">
              <span className="live-dot" /> Live engine
            </span>
            <span>Delivery event model</span>
          </div>
          <div className="mt-4 grid grid-cols-4 gap-2 text-center">
            {["Extras", "Free hits", "Declarations", "Follow-on"].map((label) => (
              <div
                key={label}
                className="rounded-lg border border-white/[0.06] bg-white/[0.02] px-2 py-2.5 text-[10px] font-medium text-[#c6d3e6]"
              >
                {label}
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="flex items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-sm space-y-8">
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

          <div className="space-y-2">
            <p className="eyebrow flex items-center gap-2">
              <Zap className="size-3 text-[var(--primary)]" /> Welcome back
            </p>
            <h2 className="text-2xl font-semibold tracking-tight text-white">
              Sign in to your scorebox
            </h2>
            <p className="text-sm leading-relaxed text-[var(--muted)]">
              Your teams, matches and scorecards are private to your account.
            </p>
          </div>

          <LoginForm />
        </div>
      </section>
    </div>
  );
}
