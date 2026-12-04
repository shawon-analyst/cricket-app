import { handleRoute, ok } from "@/lib/api";
import { getCurrentUser } from "@/lib/auth/session";

export async function GET() {
  return handleRoute(async () => {
    const user = await getCurrentUser();
    return ok({ user });
  });
}
