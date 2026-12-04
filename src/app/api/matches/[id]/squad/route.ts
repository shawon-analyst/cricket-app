import { z } from "zod";
import { assertSameOrigin, handleRoute, ok, readJson } from "@/lib/api";
import { requireApiUser } from "@/lib/auth/session";
import { addMatchPlayer } from "@/services/match-service";

const addSchema = z.object({
  playerId: z.string().min(8).max(64),
  teamId: z.string().min(8).max(64),
  isXI: z.boolean().optional(),
  reason: z.string().trim().max(500).optional(),
});

export async function POST(
  request: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  return handleRoute(async () => {
    assertSameOrigin(request);
    const user = await requireApiUser();
    const { id } = await ctx.params;
    const body = addSchema.parse(await readJson(request));
    const state = await addMatchPlayer(id, body, user);
    return ok({ state });
  });
}
