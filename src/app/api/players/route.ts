import { assertSameOrigin, handleRoute, ok, readJson } from "@/lib/api";
import { requireApiUser } from "@/lib/auth/session";
import { listPlayersWithTeams } from "@/services/player-stats";
import { createPlayer } from "@/services/team-service";
import { playerInputSchema } from "@/lib/validations/schemas";

export async function GET() {
  return handleRoute(async () => {
    const user = await requireApiUser();
    const players = await listPlayersWithTeams(user.id);
    return ok({ players });
  });
}

export async function POST(request: Request) {
  return handleRoute(async () => {
    assertSameOrigin(request);
    const user = await requireApiUser();
    const body = playerInputSchema.parse(await readJson(request));
    const player = await createPlayer(
      {
        ...body,
        teamId: body.teamId ?? null,
        photoUrl: body.photoUrl || undefined,
        jerseyNumber: body.jerseyNumber || undefined,
      },
      user,
    );
    return ok({ player }, 201);
  });
}
