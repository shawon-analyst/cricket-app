"use client";

import { RouteError } from "@/components/route-error";

export default function RootError({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  return (
    <div className="page-glow flex min-h-screen items-center justify-center p-6">
      <RouteError error={error} retry={retry} />
    </div>
  );
}
