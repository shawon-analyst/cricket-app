import type { Metadata } from "next";
import { PageHeader } from "@/components/page-header";
import { TeamsBoard } from "@/components/teams/teams-board";
import { requirePageUser } from "@/lib/auth/session";
import { listTeamsWithPlayers } from "@/services/player-stats";

export const metadata: Metadata = { title: "Teams" };

export default async function TeamsPage() {
  const user = await requirePageUser();
  const teams = await listTeamsWithPlayers(user.id);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Club directory"
        title="Teams"
        description="Manage clubs and sides. Squads selected for a match are snapshotted, so later edits never rewrite history."
      />
      <TeamsBoard teams={teams} userId={user.id} />
    </div>
  );
}
