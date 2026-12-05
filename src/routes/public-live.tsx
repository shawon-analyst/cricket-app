import { useQuery } from "@tanstack/react-query";
import { useParams } from "react-router-dom";

import { FullScreenLoader } from "@/components/auth/session-provider";
import { PublicLive } from "@/components/live/public-live";
import { loadMatchState } from "@/services/match-state";
import { NotFoundPage } from "./not-found";

export function PublicLivePage() {
  const { code } = useParams<{ code: string }>();
  const { data, isLoading } = useQuery({
    queryKey: ["public-match", code],
    enabled: Boolean(code),
    queryFn: () =>
      loadMatchState(code!, { shareCodeOnly: true, includeEvents: false }),
  });

  if (isLoading) return <FullScreenLoader label="Loading the live score…" />;
  if (!data) return <NotFoundPage />;

  return <PublicLive initialState={data} shareCode={code!} />;
}
