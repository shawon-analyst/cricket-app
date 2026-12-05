/**
 * Central strike-rotation engine.
 *
 * This is the single source of truth for which batter is on strike after a
 * delivery. It is intentionally pure: the innings calculator, the delivery
 * recorder, corrections and tests all call the same function, so a 3-run
 * delivery can never rotate differently in two places.
 *
 * Rules implemented (MCC Laws 18 & 22, ICC playing conditions):
 * - Only runs physically completed by the batters rotate the strike.
 * - An odd number of completed runs exchanges the ends; an even number does not.
 * - A boundary (4 or 6) never rotates the strike.
 * - Wide/no-ball penalties and penalty runs never rotate the strike. Extra
 *   runs actually run on a wide (wideRuns - widePenalty) do rotate.
 * - A wicket replaces the dismissed batter at the end they occupied *after*
 *   any completed runs. The incoming batter takes that end.
 * - At the end of a legal over the batters change ends because the next over
 *   is bowled from the opposite end. This is applied after run rotation and
 *   after a wicket replacement, so a 1-run last ball is a genuine double
 *   change rather than a blind extra swap.
 */

export type BoundaryType = 0 | 4 | 6;

export interface StrikeDismissal {
  /** The batter dismissed on this delivery. */
  dismissedPlayerId: string;
  /** The batter taking the vacant end, or null when the innings ends. */
  incomingBatterId?: string | null;
}

export interface StrikeRotationInput {
  strikerId: string | null;
  nonStrikerId: string | null;
  /**
   * Runs completed by the batters: batter runs + byes + leg byes + extra runs
   * run on a wide. Penalties must not be included.
   */
  completedRuns: number;
  /** 4 or 6 when the ball reached the boundary; 0 for running runs. */
  boundaryType?: BoundaryType | number | null;
  /** Whether this delivery counted as a legal ball in the over. */
  isLegalDelivery: boolean;
  /** Whether this legal delivery was the last ball of the over. */
  isOverComplete: boolean;
  /** Wicket on this delivery, if any. */
  dismissal?: StrikeDismissal | null;
  /**
   * Diagnostic only. Runs that were added to the team total but are not run by
   * the batters (wide/no-ball penalties, penalty runs). They are ignored for
   * rotation, and are accepted here so callers can pass the full delivery
   * without accidentally including them in `completedRuns`.
   */
  nonRotatingRuns?: number;
  /** Optional label used in explanations and tests. */
  event?: string | null;
}

export interface StrikeRotationResult {
  strikerId: string | null;
  nonStrikerId: string | null;
  /** The sanitised number of completed runs used for the decision. */
  completedRuns: number;
  rotatedForRuns: boolean;
  rotatedForOver: boolean;
  replacedStriker: boolean;
  replacedNonStriker: boolean;
  explanation: string;
}

function sanitiseRuns(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.trunc(value));
}

function isBoundary(value: number | null | undefined): value is BoundaryType {
  return value === 4 || value === 6;
}

export function rotateStrike(input: StrikeRotationInput): StrikeRotationResult {
  const completedRuns = sanitiseRuns(input.completedRuns);
  const boundary = isBoundary(input.boundaryType) ? input.boundaryType : 0;

  let strikerId = input.strikerId;
  let nonStrikerId = input.nonStrikerId;
  let rotatedForRuns = false;
  let rotatedForOver = false;
  let replacedStriker = false;
  let replacedNonStriker = false;
  const notes: string[] = [];

  // 1. Completed running runs. Boundaries are never "run" for this purpose.
  if (boundary === 0 && completedRuns % 2 === 1) {
    [strikerId, nonStrikerId] = [nonStrikerId, strikerId];
    rotatedForRuns = true;
    notes.push(`${completedRuns} completed run(s) exchanged the ends`);
  } else if (boundary !== 0) {
    notes.push(`boundary ${boundary} does not exchange the ends`);
  } else if (completedRuns > 0) {
    notes.push(`${completedRuns} completed run(s) did not exchange the ends`);
  }

  // 2. A wicket replaces the dismissed batter at the end they occupy after
  //    the completed runs. This is why the run swap happens first.
  const dismissal = input.dismissal ?? null;
  if (dismissal?.dismissedPlayerId) {
    const incoming = dismissal.incomingBatterId ?? null;
    if (dismissal.dismissedPlayerId === strikerId) {
      strikerId = incoming;
      replacedStriker = true;
      notes.push("the striker was replaced");
    } else if (dismissal.dismissedPlayerId === nonStrikerId) {
      nonStrikerId = incoming;
      replacedNonStriker = true;
      notes.push("the non-striker was replaced");
    } else {
      notes.push("the dismissed batter was not at either end");
    }
  }

  // 3. The next over is bowled from the opposite end, so the batters change
  //    ends. Only a legal delivery can complete an over.
  if (input.isLegalDelivery && input.isOverComplete) {
    [strikerId, nonStrikerId] = [nonStrikerId, strikerId];
    rotatedForOver = true;
    notes.push("the over ended and the batters changed ends");
  }

  return {
    strikerId,
    nonStrikerId,
    completedRuns,
    rotatedForRuns,
    rotatedForOver,
    replacedStriker,
    replacedNonStriker,
    explanation: notes.length > 0 ? notes.join("; ") : "no change",
  };
}

/**
 * Convenience wrapper for a delivery-shaped object. Kept here so callers do
 * not reimplement the "what counts as a run" rule.
 */
export function completedRunsForRotation(input: {
  batterRuns: number;
  byeRuns: number;
  legByeRuns: number;
  wideRuns: number;
  widePenalty: number;
}): number {
  const wideExtra = input.wideRuns > 0 ? Math.max(0, input.wideRuns - input.widePenalty) : 0;
  return sanitiseRuns(input.batterRuns + input.byeRuns + input.legByeRuns + wideExtra);
}
