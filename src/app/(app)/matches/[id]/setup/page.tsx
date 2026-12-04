import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { TossSetup } from "@/components/matches/toss-setup";
import { getMatchAccess } from "@/lib/auth/match-access";
import { requirePageUser } from "@/lib/auth/session";
import { loadMatchState } from "@/services/match-state";

export const metadata: Metadata = { title: "Match setup" };

export default async function MatchSetupPage(props: PageProps<"/matches/[id]/setup">) {
  const { id } = await props.params;
  const user = await requirePageUser();
  await getMatchAccess(id, user, "read");
  const state = await loadMatchState(id);
  if (!state) notFound();

  if (state.match.status === "completed" || state.match.status === "abandoned") {
    redirect(`/matches/${id}/scorecard`);
  }
  if (
    state.match.status === "live" ||
    state.match.status === "paused" ||
    state.match.status === "innings_break"
  ) {
    redirect(`/matches/${id}/live`);
  }

  return <TossSetup state={state} />;
}
