"use client";

import * as React from "react";
import { FileJson } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  exportMatchFile,
  nativeStorageAvailable,
} from "@/lib/native/backup";

/** Native-only portable match export. */
export function ExportMatchJsonButton({
  matchId,
  shareCode,
}: {
  matchId: string;
  shareCode: string;
}) {
  const [busy, setBusy] = React.useState(false);
  if (!nativeStorageAvailable()) return null;

  async function run() {
    setBusy(true);
    try {
      const path = await exportMatchFile(
        matchId,
        `crease-match-${shareCode}.json`,
      );
      if (path) toast.success("Match exported.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Button type="button" variant="outline" onClick={() => void run()} disabled={busy}>
      <FileJson /> {busy ? "Exporting…" : "JSON"}
    </Button>
  );
}
