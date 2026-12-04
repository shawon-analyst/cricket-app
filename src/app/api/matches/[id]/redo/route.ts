import { assertSameOrigin, handleRoute, ok } from "@/lib/api";
import { requireApiUser } from "@/lib/auth/session";
import { redoDelivery } from "@/services/match-service";

export async function POST(
  request: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  return handleRoute(async () => {
    assertSameOrigin(request);
    const user = await requireApiUser();
    const { id } = await ctx.params;
    const state = await redoDelivery(id, user);
    return ok({ state });
  });
}
