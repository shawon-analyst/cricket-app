import { assertSameOrigin, handleRoute, ok, readJson } from "@/lib/api";
import { requireApiUser } from "@/lib/auth/session";
import { listTeamsWithPlayers } from "@/services/player-stats";
import { createTeam } from "@/services/team-service";
import { teamInputSchema } from "@/lib/validations/schemas";

export async function GET() {
  return handleRoute(async () => {
    const user = await requireApiUser();
    const teams = await listTeamsWithPlayers(user.id);
    return ok({ teams });
  });
}

export async function POST(request: Request) {
  return handleRoute(async () => {
    assertSameOrigin(request);
    const user = await requireApiUser();
    const body = teamInputSchema.parse(await readJson(request));
    const team = await createTeam(
      {
        ...body,
        logoUrl: body.logoUrl || undefined,
      },
      user,
    );
    return ok({ team }, 201);
  });
}
