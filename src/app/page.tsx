import { redirect } from "next/navigation";
import { getCurrentUserForPage } from "@/lib/auth/session";

export default async function RootPage() {
  const user = await getCurrentUserForPage();
  redirect(user ? "/dashboard" : "/login");
}
