import { assertSameOrigin, handleRoute, ok, readJson } from "@/lib/api";
import { requireApiUser } from "@/lib/auth/session";
import { listMatchesForUser } from "@/services/match-list";
import { createMatch } from "@/services/match-service";
import { matchCreateSchema } from "@/lib/validations/schemas";

export async function GET() {
  return handleRoute(async () => {
    const user = await requireApiUser();
    const matches = await listMatchesForUser(user, { includeArchived: true });
    return ok({ matches });
  });
}

export async function POST(request: Request) {
  return handleRoute(async () => {
    assertSameOrigin(request);
    const user = await requireApiUser();
    const body = matchCreateSchema.parse(await readJson(request));
    const match = await createMatch(
      {
        ...body,
        homeSubstituteIds: body.homeSubstituteIds ?? [],
        awaySubstituteIds: body.awaySubstituteIds ?? [],
      },
      user,
    );
    return ok({ match }, 201);
  });
}
