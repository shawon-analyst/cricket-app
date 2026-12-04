import type { Metadata } from "next";
import { PageHeader } from "@/components/page-header";
import { PlayersBrowser } from "@/components/players/players-browser";
import { requirePageUser } from "@/lib/auth/session";
import {
  getCareerStatsForPlayers,
  listPlayersWithTeams,
  listTeamsWithPlayers,
} from "@/services/player-stats";

export const metadata: Metadata = { title: "Players" };

export default async function PlayersPage() {
  const user = await requirePageUser();
  const [rows, teamRows] = await Promise.all([
    listPlayersWithTeams(user.id),
    listTeamsWithPlayers(user.id),
  ]);
  const stats = await getCareerStatsForPlayers(
    user.id,
    rows.map(({ player }) => player.id),
  );

  const teams = teamRows.map((team) => ({
    id: team.id,
    name: team.name,
    shortName: team.shortName,
    primaryColor: team.primaryColor,
    createdBy: team.createdBy,
  }));

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Squad registry"
        title="Players"
        description="One persistent identity per player. Career numbers are derived from every delivery they have faced or bowled."
      />
      <PlayersBrowser
        rows={rows}
        stats={Object.fromEntries(stats)}
        teams={teams}
        userId={user.id}
      />
    </div>
  );
}
