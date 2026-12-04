import { assertSameOrigin, handleRoute, ok, readJson } from "@/lib/api";
import { requireApiUser } from "@/lib/auth/session";
import { quickMatchSchema } from "@/lib/validations/schemas";
import { createAndStartQuickMatch } from "@/services/quick-match";

export async function POST(request: Request) {
  return handleRoute(async () => {
    assertSameOrigin(request);
    const user = await requireApiUser();
    const body = quickMatchSchema.parse(await readJson(request));
    const result = await createAndStartQuickMatch(
      {
        home: body.home,
        away: body.away,
        title: body.title || undefined,
        format: body.format,
        matchDate: body.matchDate,
        venue: body.venue || undefined,
        oversPerInnings: body.oversPerInnings,
        inningsPerTeam: body.inningsPerTeam,
        custom: body.custom,
        tossWinner: body.tossWinner,
        tossDecision: body.tossDecision,
      },
      user,
    );
    return ok(result, 201);
  });
}
