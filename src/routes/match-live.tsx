import { Navigate, useParams } from "react-router-dom";

import { FullScreenLoader } from "@/components/auth/session-provider";
import { ScoringConsole } from "@/components/live/scoring-console";
import { RouteError } from "@/components/route-error";
import { useMatchState } from "./use-match-state";

export function LiveMatchPage() {
  const { id } = useParams<{ id: string }>();
  const { data: state, isLoading, error, refetch } = useMatchState(id);

  if (isLoading) return <FullScreenLoader label="Loading the scorebox…" />;
  if (error || !state) {
    return (
      <RouteError
        error={error}
        retry={() => void refetch()}
        title="We couldn't open this match."
        description="It may have been removed, or it belongs to a different account."
      />
    );
  }

  if (state.match.status === "draft" || state.match.status === "scheduled") {
    return <Navigate to={`/matches/${id}/setup`} replace />;
  }
  if (state.match.status === "archived") {
    return <Navigate to={`/matches/${id}/scorecard`} replace />;
  }

  return <ScoringConsole initialState={state} canWrite />;
}
