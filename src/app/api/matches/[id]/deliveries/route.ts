import { assertSameOrigin, handleRoute, ok, readJson } from "@/lib/api";
import { requireApiUser } from "@/lib/auth/session";
import { recordDelivery } from "@/services/match-service";
import { deliverySchema } from "@/lib/validations/schemas";

export async function POST(
  request: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  return handleRoute(async () => {
    assertSameOrigin(request);
    const user = await requireApiUser();
    const { id } = await ctx.params;
    const body = deliverySchema.parse(await readJson(request));
    const state = await recordDelivery(
      id,
      {
        ...body,
        wicket: body.wicket ?? null,
      },
      user,
    );
    return ok({ state });
  });
}
