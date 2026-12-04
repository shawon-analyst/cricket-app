import { assertSameOrigin, handleRoute, ok, readJson } from "@/lib/api";
import { requireApiUser } from "@/lib/auth/session";
import { startMatch } from "@/services/match-service";
import { tossStartSchema } from "@/lib/validations/schemas";

export async function POST(
  request: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  return handleRoute(async () => {
    assertSameOrigin(request);
    const user = await requireApiUser();
    const { id } = await ctx.params;
    const body = tossStartSchema.parse(await readJson(request));
    const state = await startMatch(id, body, user);
    return ok({ state });
  });
}
