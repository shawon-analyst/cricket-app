import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ConnectionErrorScreen } from "@/components/connection-error-screen";
import { getCurrentUser, type SessionUser } from "@/lib/auth/session";
import { isDatabaseConnectivityError } from "@/lib/db/errors";

export const metadata: Metadata = { title: "Connection problem" };
export const dynamic = "force-dynamic";

export default async function ConnectionErrorPage() {
  let user: SessionUser | null = null;

  try {
    user = await getCurrentUser();
  } catch (error) {
    if (!isDatabaseConnectivityError(error)) throw error;
    return <ConnectionErrorScreen />;
  }

  // Reaching this page is only meaningful while the database is unavailable.
  // Once it responds, send the user back to the right place.
  redirect(user ? "/dashboard" : "/login");
}
