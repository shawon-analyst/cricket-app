import { assertSameOrigin, handleRoute, ok, readJson } from "@/lib/api";
import { requireApiUser } from "@/lib/auth/session";
import { archiveMatch } from "@/services/match-service";

export async function POST(
  request: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  return handleRoute(async () => {
    assertSameOrigin(request);
    const user = await requireApiUser();
    const { id } = await ctx.params;
    const body = (await readJson(request)) as { archived?: boolean };
    await archiveMatch(id, Boolean(body?.archived), user);
    return ok({ success: true });
  });
}
