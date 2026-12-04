import { assertSameOrigin, handleRoute, ok, readJson } from "@/lib/api";
import { requireApiUser } from "@/lib/auth/session";
import { setFollowOn } from "@/services/match-service";
import { followOnSchema } from "@/lib/validations/schemas";

export async function POST(
  request: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  return handleRoute(async () => {
    assertSameOrigin(request);
    const user = await requireApiUser();
    const { id } = await ctx.params;
    const body = followOnSchema.parse(await readJson(request));
    const state = await setFollowOn(id, body.enforce, user);
    return ok({ state });
  });
}
