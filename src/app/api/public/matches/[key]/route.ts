import { handleRoute, ok } from "@/lib/api";
import { loadMatchState } from "@/services/match-state";
import { ApiError } from "@/lib/api";

export async function GET(
  _request: Request,
  ctx: { params: Promise<{ key: string }> },
) {
  return handleRoute(async () => {
    const { key } = await ctx.params;
    const state = await loadMatchState(key, {
      shareCodeOnly: true,
      includeEvents: false,
    });
    if (!state) throw new ApiError(404, "Match not found.");
    return ok({ state });
  });
}
