import { useQuery } from "@tanstack/react-query";

import { FullScreenLoader, useRefreshSignal, useSession } from "@/components/auth/session-provider";
import { PageHeader } from "@/components/page-header";
import { TeamsBoard } from "@/components/teams/teams-board";
import { listTeamsWithPlayers } from "@/services/player-stats";

export function TeamsPage() {
  const { user } = useSession();
  const refreshKey = useRefreshSignal();
  const { data: teams, isLoading } = useQuery({
    queryKey: ["teams", user?.id, refreshKey],
    queryFn: () => listTeamsWithPlayers(user!.id),
    enabled: Boolean(user),
  });

  if (!user) return null;
  if (isLoading || !teams) return <FullScreenLoader label="Loading teams…" />;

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
