import { useQuery } from "@tanstack/react-query";

import { useRefreshSignal, useSession } from "@/components/auth/session-provider";
import { getMatchAccess } from "@/lib/auth/match-access";
import { loadMatchState } from "@/services/match-state";

export function useMatchState(id: string | undefined) {
  const { user } = useSession();
  const refreshKey = useRefreshSignal();

  return useQuery({
    queryKey: ["match", id, user?.id, refreshKey],
    enabled: Boolean(user && id),
    queryFn: async () => {
      await getMatchAccess(id!, user!, "read");
      return loadMatchState(id!);
    },
  });
}
