import type { Metadata } from "next";
import { MatchWizard } from "@/components/matches/match-wizard";
import { requirePageUser } from "@/lib/auth/session";

export const metadata: Metadata = { title: "New match" };

export default async function NewMatchPage() {
  await requirePageUser();
  return <MatchWizard />;
}
