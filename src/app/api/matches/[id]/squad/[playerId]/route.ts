import { assertSameOrigin, handleRoute, ok, readJson } from "@/lib/api";
import { requireApiUser } from "@/lib/auth/session";
import { editMatchPlayer } from "@/services/match-service";
import { matchPlayerEditSchema } from "@/lib/validations/schemas";

export async function PATCH(
  request: Request,
  ctx: { params: Promise<{ id: string; playerId: string }> },
) {
  return handleRoute(async () => {
    assertSameOrigin(request);
    const user = await requireApiUser();
    const { id, playerId } = await ctx.params;
    const body = matchPlayerEditSchema.parse(await readJson(request));
    const state = await editMatchPlayer(id, playerId, body, user);
    return ok({ state });
  });
}
