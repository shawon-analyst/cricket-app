"use client";

import * as React from "react";
import Link from "next/link";
import { AlertTriangle, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";

export function RouteError({
  error,
  retry,
  title = "We couldn't load this page.",
  description = "The server hit an unexpected problem. Your session and saved data are unchanged.",
}: {
  error: unknown;
  retry: () => void;
  title?: string;
  description?: string;
}) {
  React.useEffect(() => {
    console.error("[route-error]", error);
  }, [error]);

  return (
    <div className="flex min-h-[60vh] items-center justify-center">
      <div className="surface w-full max-w-lg space-y-5 rounded-3xl p-8 text-center">
        <span className="mx-auto flex size-14 items-center justify-center rounded-2xl border border-[var(--danger)]/25 bg-[var(--danger)]/10 text-[var(--danger)]">
          <AlertTriangle className="size-7" />
        </span>
        <div className="space-y-2">
          <h2 className="text-xl font-semibold tracking-tight text-white">{title}</h2>
          <p className="text-sm leading-relaxed text-[var(--muted)]">{description}</p>
        </div>
        <div className="flex flex-col justify-center gap-2 sm:flex-row">
          <Button type="button" onClick={retry}>
            <RefreshCw /> Try again
          </Button>
          <Button asChild variant="secondary">
            <Link href="/dashboard">Back to dashboard</Link>
          </Button>
        </div>
      </div>
    </div>
  );
}
