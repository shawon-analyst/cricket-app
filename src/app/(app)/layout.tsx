import { AppShell } from "@/components/app-shell";
import { requirePageUser } from "@/lib/auth/session";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const user = await requirePageUser();
  return <AppShell user={user}>{children}</AppShell>;
}
