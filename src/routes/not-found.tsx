import Link from "next/link";
import { Activity, ArrowLeft, SearchX } from "lucide-react";

import { Button } from "@/components/ui/button";

export function NotFoundPage() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-6 page-glow px-6 text-center">
      <span className="flex size-12 items-center justify-center rounded-2xl bg-[var(--primary)] text-[var(--primary-foreground)]">
        <Activity className="size-6" strokeWidth={2.5} />
      </span>
      <span className="flex size-16 items-center justify-center rounded-2xl border border-[var(--border)] bg-white/[0.03] text-[var(--muted)]">
        <SearchX className="size-7" />
      </span>
      <div className="space-y-2">
        <p className="eyebrow text-[var(--warning)]">Not found</p>
        <h1 className="text-2xl font-semibold tracking-tight text-white">
          This page isn&apos;t on the scoreboard.
        </h1>
        <p className="max-w-sm text-sm leading-relaxed text-[var(--muted)]">
          The link may be out of date, or the match belongs to another account.
        </p>
      </div>
      <Button asChild>
        <Link href="/dashboard">
          <ArrowLeft /> Back to dashboard
        </Link>
      </Button>
    </div>
  );
}
