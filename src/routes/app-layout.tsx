import { Outlet } from "react-router-dom";

import { RequireUser, useSession } from "@/components/auth/session-provider";
import { AppShell } from "@/components/app-shell";

export function AppLayout() {
  return (
    <RequireUser>
      <AppShellWithUser />
    </RequireUser>
  );
}

function AppShellWithUser() {
  const { user } = useSession();
  if (!user) return null;
  return (
    <AppShell user={user}>
      <Outlet />
    </AppShell>
  );
}
