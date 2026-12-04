import { assertSameOrigin, handleRoute, ok, readJson } from "@/lib/api";
import { requireApiUser } from "@/lib/auth/session";
import { getPlayerWithStats } from "@/services/player-stats";
import { deletePlayer, updatePlayer } from "@/services/team-service";
import { playerInputSchema } from "@/lib/validations/schemas";

export async function GET(
  _request: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  return handleRoute(async () => {
    const user = await requireApiUser();
    const { id } = await ctx.params;
    const player = await getPlayerWithStats(id, user);
    return ok({ player });
  });
}

export async function PATCH(
  request: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  return handleRoute(async () => {
    assertSameOrigin(request);
    const user = await requireApiUser();
    const { id } = await ctx.params;
    const body = playerInputSchema.partial().parse(await readJson(request));
    const player = await updatePlayer(
      id,
      {
        ...body,
        ...(body.photoUrl !== undefined ? { photoUrl: body.photoUrl || "" } : {}),
        ...(body.jerseyNumber !== undefined
          ? { jerseyNumber: body.jerseyNumber || "" }
          : {}),
      },
      user,
    );
    return ok({ player });
  });
}

export async function DELETE(
  request: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  return handleRoute(async () => {
    assertSameOrigin(request);
    const user = await requireApiUser();
    const { id } = await ctx.params;
    const result = await deletePlayer(id, user);
    return ok(result);
  });
}
