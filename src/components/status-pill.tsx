import { Badge } from "@/components/ui/badge";
import { statusLabel } from "@/lib/utils";

export function StatusPill({ status }: { status: string }) {
  const variant =
    status === "live"
      ? "live"
      : status === "completed"
        ? "success"
        : status === "abandoned"
          ? "warning"
          : status === "archived"
            ? "outline"
            : status === "paused" || status === "innings_break"
              ? "info"
              : "default";
  return (
    <Badge variant={variant}>
      {status === "live" ? <span className="live-dot" /> : null}
      {statusLabel(status)}
    </Badge>
  );
}
