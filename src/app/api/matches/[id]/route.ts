import { assertSameOrigin, handleRoute, ok, readJson } from "@/lib/api";
import { requireApiUser } from "@/lib/auth/session";
import { getMatchAccess } from "@/lib/auth/match-access";
import { loadMatchState } from "@/services/match-state";
import { deleteMatch, updateMatchInfo } from "@/services/match-service";
import { matchUpdateSchema } from "@/lib/validations/schemas";
import { ApiError } from "@/lib/api";

export async function GET(
  _request: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  return handleRoute(async () => {
    const user = await requireApiUser();
    const { id } = await ctx.params;
    await getMatchAccess(id, user, "read");
    const state = await loadMatchState(id);
    if (!state) throw new ApiError(404, "Match not found.");
    return ok({ state });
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
    const body = matchUpdateSchema.parse(await readJson(request));
    const state = await updateMatchInfo(
      id,
      {
        ...body,
        ...(body.tournamentName !== undefined
          ? { tournamentName: body.tournamentName || null }
          : {}),
        ...(body.startTime !== undefined ? { startTime: body.startTime || null } : {}),
        ...(body.notes !== undefined ? { notes: body.notes || null } : {}),
        ...(body.customRules !== undefined
          ? { customRules: body.customRules || null }
          : {}),
      },
      user,
    );
    return ok({ state });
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
    await deleteMatch(id, user);
    return ok({ success: true });
  });
}
