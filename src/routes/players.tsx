import { useQuery } from "@tanstack/react-query";

import { FullScreenLoader, useRefreshSignal, useSession } from "@/components/auth/session-provider";
import { PageHeader } from "@/components/page-header";
import { PlayersBrowser } from "@/components/players/players-browser";
import {
  getCareerStatsForPlayers,
  listPlayersWithTeams,
  listTeamsWithPlayers,
} from "@/services/player-stats";

export function PlayersPage() {
  const { user } = useSession();
  const refreshKey = useRefreshSignal();
  const { data, isLoading } = useQuery({
    queryKey: ["players", user?.id, refreshKey],
    enabled: Boolean(user),
    queryFn: async () => {
      const [rows, teamRows] = await Promise.all([
        listPlayersWithTeams(user!.id),
        listTeamsWithPlayers(user!.id),
      ]);
      const stats = await getCareerStatsForPlayers(
        user!.id,
        rows.map(({ player }) => player.id),
      );
      return {
        rows,
        stats: Object.fromEntries(stats),
        teams: teamRows.map((team) => ({
          id: team.id,
          name: team.name,
          shortName: team.shortName,
          primaryColor: team.primaryColor,
          createdBy: team.createdBy,
        })),
      };
    },
  });

  if (!user) return null;
  if (isLoading || !data) return <FullScreenLoader label="Loading players…" />;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Squad registry"
        title="Players"
        description="One persistent identity per player. Career numbers are derived from every delivery they have faced or bowled."
      />
      <PlayersBrowser
        rows={data.rows}
        stats={data.stats}
        teams={data.teams}
        userId={user.id}
      />
    </div>
  );
}
