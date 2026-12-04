import { assertSameOrigin, handleRoute, ok } from "@/lib/api";
import { destroySession } from "@/lib/auth/session";

export async function POST(request: Request) {
  return handleRoute(async () => {
    assertSameOrigin(request);
    await destroySession();
    return ok({ success: true });
  });
}
