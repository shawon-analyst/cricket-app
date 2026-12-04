import { assertSameOrigin, handleRoute, ok, readJson } from "@/lib/api";
import { requireApiUser } from "@/lib/auth/session";
import { correctDelivery } from "@/services/match-service";
import { deliveryCorrectionSchema } from "@/lib/validations/schemas";

export async function PATCH(
  request: Request,
  ctx: { params: Promise<{ id: string; deliveryId: string }> },
) {
  return handleRoute(async () => {
    assertSameOrigin(request);
    const user = await requireApiUser();
    const { id, deliveryId } = await ctx.params;
    const body = deliveryCorrectionSchema.parse(await readJson(request));
    const state = await correctDelivery(
      id,
      deliveryId,
      {
        ...body,
        wicket: body.wicket,
      },
      user,
    );
    return ok({ state });
  });
}
