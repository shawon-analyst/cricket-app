import { assertSameOrigin, handleRoute, ok, readJson } from "@/lib/api";
import { requireApiUser } from "@/lib/auth/session";
import { startNextInnings } from "@/services/match-service";
import { startInningsSchema } from "@/lib/validations/schemas";

export async function POST(
  request: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  return handleRoute(async () => {
    assertSameOrigin(request);
    const user = await requireApiUser();
    const { id } = await ctx.params;
    const body = startInningsSchema.parse(await readJson(request));
    const state = await startNextInnings(id, body, user);
    return ok({ state });
  });
}
