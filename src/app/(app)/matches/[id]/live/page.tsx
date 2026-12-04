import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { ScoringConsole } from "@/components/live/scoring-console";
import { getMatchAccess } from "@/lib/auth/match-access";
import { requirePageUser } from "@/lib/auth/session";
import { loadMatchState } from "@/services/match-state";

export const metadata: Metadata = { title: "Live scoring" };

export default async function LiveMatchPage(props: PageProps<"/matches/[id]/live">) {
  const { id } = await props.params;
  const user = await requirePageUser();
  const access = await getMatchAccess(id, user, "read");
  const state = await loadMatchState(id);
  if (!state) notFound();

  if (state.match.status === "draft" || state.match.status === "scheduled") {
    redirect(`/matches/${id}/setup`);
  }
  if (state.match.status === "archived") {
    redirect(`/matches/${id}/scorecard`);
  }

  return <ScoringConsole initialState={state} canWrite={access.canWrite} />;
}
