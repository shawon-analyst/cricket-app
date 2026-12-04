import * as React from "react";
import { cn } from "@/lib/utils";

const Textarea = React.forwardRef<
  HTMLTextAreaElement,
  React.ComponentProps<"textarea">
>(({ className, ...props }, ref) => (
  <textarea
    className={cn(
      "flex min-h-24 w-full rounded-xl border border-[var(--border-strong)] bg-[#080d16] px-3.5 py-3 text-sm text-[var(--foreground)] transition placeholder:text-[#5b6880] focus-visible:outline-none focus-visible:border-[var(--primary)]/70 focus-visible:ring-2 focus-visible:ring-[var(--primary)]/15 disabled:cursor-not-allowed disabled:opacity-50",
      className,
    )}
    ref={ref}
    {...props}
  />
));
Textarea.displayName = "Textarea";

export { Textarea };
