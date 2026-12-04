import { assertSameOrigin, handleRoute, ok, readJson } from "@/lib/api";
import { requireApiUser } from "@/lib/auth/session";
import { deleteTeam, updateTeam } from "@/services/team-service";
import { teamInputSchema } from "@/lib/validations/schemas";

export async function PATCH(
  request: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  return handleRoute(async () => {
    assertSameOrigin(request);
    const user = await requireApiUser();
    const { id } = await ctx.params;
    const body = teamInputSchema.partial().parse(await readJson(request));
    const team = await updateTeam(
      id,
      {
        ...body,
        ...(body.logoUrl !== undefined ? { logoUrl: body.logoUrl || "" } : {}),
      },
      user,
    );
    return ok({ team });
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
    await deleteTeam(id, user);
    return ok({ success: true });
  });
}
