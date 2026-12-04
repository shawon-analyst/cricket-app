import { cn, initials } from "@/lib/utils";

interface TeamMarkProps {
  name: string;
  shortName?: string;
  primaryColor?: string | null;
  size?: "sm" | "md" | "lg" | "xl";
  className?: string;
}

const sizes = {
  sm: "size-8 text-[10px] rounded-lg",
  md: "size-10 text-xs rounded-xl",
  lg: "size-14 text-base rounded-2xl",
  xl: "size-20 text-xl rounded-[1.4rem]",
};

export function TeamMark({
  name,
  shortName,
  primaryColor,
  size = "md",
  className,
}: TeamMarkProps) {
  const color = primaryColor || "#C8FF4D";
  return (
    <span
      className={cn(
        "relative inline-flex shrink-0 items-center justify-center overflow-hidden border border-white/10 font-bold uppercase tracking-wide",
        sizes[size],
        className,
      )}
      style={{
        background: `linear-gradient(150deg, ${color}2e, #0b111c 70%)`,
        color,
      }}
      aria-hidden
    >
      <span className="relative z-10">{shortName?.slice(0, 3) || initials(name)}</span>
      <span
        className="absolute -bottom-4 -right-3 size-10 rounded-full opacity-25 blur-md"
        style={{ background: color }}
      />
    </span>
  );
}
