import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Activity, ArrowLeft, CheckCircle2, ShieldCheck } from "lucide-react";
import { RegisterForm } from "@/components/auth/register-form";
import { getCurrentUserForPage } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Create account" };

const benefits = [
  "A private workspace for your teams, players and matches",
  "Ball-by-ball scoring with undo, corrections and an audit trail",
  "Persistent match history you can reopen on any device",
];

export default async function RegisterPage() {
  const user = await getCurrentUserForPage();
  if (user) redirect("/dashboard");

  return (
    <div className="flex min-h-screen flex-col page-glow">
      <header className="mx-auto flex w-full max-w-5xl items-center justify-between px-5 py-5 sm:px-8">
        <Link href="/login" className="flex items-center gap-3">
          <span className="flex size-10 items-center justify-center rounded-xl bg-[var(--primary)] text-[var(--primary-foreground)]">
            <Activity className="size-5" strokeWidth={2.5} />
          </span>
          <div>
            <p className="text-sm font-bold tracking-[0.2em] text-white">CREASE</p>
            <p className="text-[9px] uppercase tracking-[0.25em] text-[var(--muted)]">
              Match control
            </p>
          </div>
        </Link>
        <Link
          href="/login"
          className="flex min-h-11 items-center gap-1.5 text-xs font-semibold text-[var(--muted)] transition hover:text-white"
        >
          <ArrowLeft className="size-3.5" /> Sign in
        </Link>
      </header>

      <main className="mx-auto flex w-full max-w-5xl flex-1 items-center px-5 pb-10 sm:px-8">
        <div className="grid w-full gap-8 lg:grid-cols-[1fr_420px] lg:items-center">
          <section className="hidden space-y-6 lg:block">
            <p className="eyebrow text-[var(--primary)]">Your scorebox</p>
            <h1 className="text-balance text-5xl font-semibold leading-[1.05] tracking-tight text-white">
              Score your season.
              <br />
              <span className="text-[var(--primary)]">Keep every ball.</span>
            </h1>
            <p className="max-w-md text-[15px] leading-relaxed text-[var(--muted)]">
              Create a free account and get a private cricket workspace. No invitation
              or club administrator required.
            </p>
            <ul className="space-y-3">
              {benefits.map((benefit) => (
                <li key={benefit} className="flex items-start gap-2.5 text-sm text-[#c6d3e6]">
                  <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-[var(--primary)]" />
                  {benefit}
                </li>
              ))}
            </ul>
            <p className="flex items-start gap-2 text-[11px] leading-relaxed text-[var(--muted)]">
              <ShieldCheck className="mt-0.5 size-3.5 shrink-0 text-[var(--success)]" />
              Passwords are hashed with bcrypt. Sessions use secure, HTTP-only cookies.
              Email verification will be added when an email provider is configured.
            </p>
          </section>

          <section className="surface w-full rounded-3xl p-5 sm:p-7">
            <div className="mb-5 space-y-1.5">
              <p className="eyebrow">New account</p>
              <h2 className="text-2xl font-semibold tracking-tight text-white">
                Create your workspace
              </h2>
              <p className="text-xs leading-relaxed text-[var(--muted)]">
                Your teams, players and matches stay private to this account.
              </p>
            </div>
            <RegisterForm />
          </section>
        </div>
      </main>
    </div>
  );
}
