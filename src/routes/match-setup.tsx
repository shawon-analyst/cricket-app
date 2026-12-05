import { Navigate, useParams } from "react-router-dom";

import { FullScreenLoader } from "@/components/auth/session-provider";
import { TossSetup } from "@/components/matches/toss-setup";
import { RouteError } from "@/components/route-error";
import { useMatchState } from "./use-match-state";

export function MatchSetupPage() {
  const { id } = useParams<{ id: string }>();
  const { data: state, isLoading, error, refetch } = useMatchState(id);

  if (isLoading) return <FullScreenLoader label="Loading match setup…" />;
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

  if (state.match.status === "completed" || state.match.status === "abandoned") {
    return <Navigate to={`/matches/${id}/scorecard`} replace />;
  }
  if (
    state.match.status === "live" ||
    state.match.status === "paused" ||
    state.match.status === "innings_break"
  ) {
    return <Navigate to={`/matches/${id}/live`} replace />;
  }

  return <TossSetup state={state} />;
}
