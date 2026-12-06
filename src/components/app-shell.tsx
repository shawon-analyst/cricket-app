"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Activity,
  ChevronDown,
  History,
  LayoutDashboard,
  ListOrdered,
  LogOut,
  Menu,
  PlusCircle,
  Settings,
  Shield,
  Trophy,
  UserRound,
  Users,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { cn, initials } from "@/lib/utils";
import type { SessionUser } from "@/lib/auth/session";
import { isCloudAuthEnabled } from "@/lib/cloud/config";
import { signOutOfCloud } from "@/lib/cloud/identity";

const NAV = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/matches", label: "Matches", icon: Trophy },
  { href: "/teams", label: "Teams", icon: Shield },
  { href: "/players", label: "Players", icon: Users },
  { href: "/settings", label: "Settings", icon: Settings },
];

const BOTTOM_NAV = [
  { href: "/dashboard", label: "Home", icon: LayoutDashboard },
  { href: "/matches/new", label: "New match", icon: PlusCircle },
  { href: "/matches", label: "History", icon: History },
  { href: "/settings", label: "Profile", icon: UserRound },
];

function isBottomActive(pathname: string, href: string) {
  if (href === "/matches") {
    return pathname.startsWith("/matches") && !pathname.startsWith("/matches/new");
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}

function isActive(pathname: string, href: string) {
  if (href === "/dashboard") return pathname === "/dashboard";
  return pathname === href || pathname.startsWith(`${href}/`);
}

function Brand() {
  return (
    <Link href="/dashboard" className="flex items-center gap-2.5">
      <span className="relative flex size-9 items-center justify-center rounded-xl bg-[var(--primary)] text-[var(--primary-foreground)] shadow-[0_0_30px_-8px_rgba(200,255,77,0.7)]">
        <Activity className="size-5" strokeWidth={2.5} />
      </span>
      <span className="leading-none">
        <span className="block text-[15px] font-bold tracking-[0.16em] text-white">
          CREASE
        </span>
        <span className="mt-1 block text-[9px] font-medium uppercase tracking-[0.22em] text-[var(--muted)]">
          Match Control
        </span>
      </span>
    </Link>
  );
}

function NavItems({ pathname, onNavigate }: { pathname: string; onNavigate?: () => void }) {
  return (
    <nav className="space-y-1">
      {NAV.map((item) => {
        const active = isActive(pathname, item.href);
        const Icon = item.icon;
        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={onNavigate}
            className={cn(
              "group flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition",
              active
                ? "bg-[var(--primary)]/[0.09] text-white ring-1 ring-inset ring-[var(--primary)]/25"
                : "text-[var(--muted)] hover:bg-white/[0.04] hover:text-white",
            )}
          >
            <Icon
              className={cn(
                "size-4 transition",
                active ? "text-[var(--primary)]" : "text-[#6f7f98] group-hover:text-white",
              )}
            />
            {item.label}
            {active ? (
              <span className="ml-auto size-1.5 rounded-full bg-[var(--primary)]" />
            ) : null}
          </Link>
        );
      })}
    </nav>
  );
}

export function AppShell({
  user,
  children,
}: {
  user: SessionUser;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [signingOut, setSigningOut] = React.useState(false);
  const showBottomNav = !/\/live(\/|$)/.test(pathname);

  async function signOut() {
    setSigningOut(true);
    try {
      if (isCloudAuthEnabled()) {
        await signOutOfCloud();
      } else {
        await fetch("/api/auth/logout", { method: "POST" });
      }
      router.replace("/login");
      router.refresh();
    } catch {
      toast.error("Could not sign out. Try again.");
      setSigningOut(false);
    }
  }

  const sidebar = (
    <div className="flex h-full flex-col gap-8 p-5">
      <Brand />
      <div className="flex-1">
        <p className="eyebrow mb-3 px-3">Workspace</p>
        <NavItems pathname={pathname} onNavigate={() => setOpen(false)} />
        <div className="mt-8 rounded-2xl border border-[var(--border)] bg-[linear-gradient(160deg,rgba(200,255,77,0.08),transparent)] p-4">
          <p className="flex items-center gap-2 text-xs font-semibold text-white">
            <ListOrdered className="size-3.5 text-[var(--primary)]" />
            Ball-by-ball model
          </p>
          <p className="mt-2 text-[11px] leading-relaxed text-[var(--muted)]">
            Every score is rebuilt from the delivery log. Undo, correct and audit without
            losing history.
          </p>
        </div>
      </div>

      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button className="flex w-full items-center gap-3 rounded-xl border border-[var(--border)] bg-white/[0.03] p-2.5 text-left transition hover:bg-white/[0.06]">
            <Avatar className="size-8">
              <AvatarFallback>{initials(user.name)}</AvatarFallback>
            </Avatar>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-xs font-semibold text-white">
                {user.name}
              </span>
              <span className="block truncate text-[10px] uppercase tracking-widest text-[var(--muted)]">
                {user.role}
              </span>
            </span>
            <ChevronDown className="size-3.5 text-[var(--muted)]" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56">
          <DropdownMenuLabel>{user.email}</DropdownMenuLabel>
          <DropdownMenuSeparator />
          <DropdownMenuItem asChild>
            <Link href="/settings">
              <Settings /> Settings
            </Link>
          </DropdownMenuItem>
          <DropdownMenuItem
            disabled={signingOut}
            onSelect={(event) => {
              event.preventDefault();
              void signOut();
            }}
          >
            <LogOut /> {signingOut ? "Signing out…" : "Sign out"}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );

  return (
    <div className="min-h-screen page-glow">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 border-r border-[var(--border)] bg-[#070c14]/80 backdrop-blur-xl lg:block">
        {sidebar}
      </aside>

      {open ? (
        <div className="fixed inset-0 z-40 lg:hidden">
          <button
            aria-label="Close navigation"
            className="absolute inset-0 bg-black/70 backdrop-blur-sm"
            onClick={() => setOpen(false)}
          />
          <aside className="absolute inset-y-0 left-0 w-72 border-r border-[var(--border-strong)] bg-[#070c14] shadow-2xl">
            <button
              className="absolute right-3 top-3 rounded-lg p-2 text-[var(--muted)] hover:bg-white/5"
              onClick={() => setOpen(false)}
              aria-label="Close menu"
            >
              <X className="size-4" />
            </button>
            {sidebar}
          </aside>
        </div>
      ) : null}

      <div className="lg:pl-64">
        <header className="sticky top-0 z-20 flex h-14 items-center gap-3 border-b border-[var(--border)] bg-[#06090f]/80 px-4 backdrop-blur-xl lg:hidden">
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={() => setOpen(true)}
            aria-label="Open navigation"
          >
            <Menu />
          </Button>
          <Brand />
        </header>
        <main
          className={cn(
            "mx-auto w-full max-w-[1400px] px-4 py-6 sm:px-6 lg:px-8 lg:py-10",
            showBottomNav ? "pb-28 lg:pb-10" : "pb-10",
          )}
        >
          {children}
        </main>
      </div>

      {showBottomNav ? (
        <nav
          aria-label="Primary"
          className="fixed inset-x-0 bottom-0 z-30 border-t border-[var(--border)] bg-[#06090f]/95 backdrop-blur-xl lg:hidden"
          style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
        >
          <ul className="mx-auto grid max-w-md grid-cols-4">
            {BOTTOM_NAV.map((item) => {
              const active = isBottomActive(pathname, item.href);
              const Icon = item.icon;
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "flex min-h-16 flex-col items-center justify-center gap-1 px-1 text-[10px] font-medium transition",
                      active
                        ? "text-[var(--primary)]"
                        : "text-[var(--muted)] hover:text-white",
                    )}
                  >
                    <span
                      className={cn(
                        "flex size-9 items-center justify-center rounded-xl transition",
                        active ? "bg-[var(--primary)]/[0.12]" : "",
                      )}
                    >
                      <Icon className="size-[18px]" />
                    </span>
                    {item.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      ) : null}
    </div>
  );
}
