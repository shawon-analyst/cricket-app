import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.12em]",
  {
    variants: {
      variant: {
        default: "border-white/10 bg-white/[0.06] text-[#c6d3e6]",
        outline: "border-[var(--border-strong)] bg-transparent text-[var(--muted)]",
        live: "border-[var(--danger)]/40 bg-[var(--danger)]/12 text-[#ff8d98]",
        success: "border-[var(--success)]/35 bg-[var(--success)]/10 text-[var(--success)]",
        warning: "border-[var(--warning)]/35 bg-[var(--warning)]/10 text-[var(--warning)]",
        info: "border-[var(--info)]/35 bg-[var(--info)]/10 text-[var(--info)]",
        primary: "border-[var(--primary)]/35 bg-[var(--primary)]/10 text-[var(--primary)]",
      },
    },
    defaultVariants: { variant: "default" },
  },
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}

export { badgeVariants };
