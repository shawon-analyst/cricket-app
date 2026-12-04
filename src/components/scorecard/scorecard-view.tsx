import { TeamMark } from "@/components/team-mark";
import { Badge } from "@/components/ui/badge";
import type { MatchState } from "@/services/match-state";
import type { BattingLine } from "@/cricket-engine";
import { formatDate, oversText, titleCase } from "@/lib/utils";

function dismissalText(
  line: BattingLine,
  names: Map<string, string>,
): string {
  if (!line.dismissal) {
    if (line.status === "not_out") return "not out";
    if (line.status === "retired_hurt") return "retired hurt";
    return "did not bat";
  }
  const d = line.dismissal;
  const bowler = d.bowlerId ? names.get(d.bowlerId) ?? "bowler" : null;
  const fielder = d.fielderId ? names.get(d.fielderId) ?? "fielder" : null;
  switch (d.type) {
    case "bowled":
      return `b ${bowler ?? "bowler"}`;
    case "caught":
      return `c ${fielder ?? "fielder"} b ${bowler ?? "bowler"}`;
    case "caught_and_bowled":
      return `c & b ${bowler ?? "bowler"}`;
    case "lbw":
      return `lbw b ${bowler ?? "bowler"}`;
    case "stumped":
      return `st ${fielder ?? "keeper"} b ${bowler ?? "bowler"}`;
    case "hit_wicket":
      return `hit wicket b ${bowler ?? "bowler"}`;
    case "run_out":
      return `run out${fielder ? ` (${fielder})` : ""}`;
    case "retired_out":
      return "retired out";
    case "retired_hurt":
      return "retired hurt";
    case "obstructing_the_field":
      return "obstructing the field";
    case "hit_ball_twice":
      return "hit the ball twice";
    case "timed_out":
      return "timed out";
    default:
      return titleCase(d.type);
  }
}

export function ScorecardView({
  state,
  compact = false,
  focusInningsNumber,
}: {
  state: MatchState;
  compact?: boolean;
  focusInningsNumber?: number;
}) {
  const names = new Map(state.players.map((p) => [p.playerId, p.name]));
  const home = state.teams.find((t) => t.side === "home");
  const away = state.teams.find((t) => t.side === "away");
  const teamById = new Map(state.teams.map((t) => [t.teamId, t]));
  const visibleInnings = focusInningsNumber
    ? state.innings.filter((innings) => innings.inningsNumber === focusInningsNumber)
    : state.innings;

  return (
    <div className={compact ? "space-y-6" : "space-y-8"}>
      {state.match.resultText ? (
        <div className="surface rounded-2xl border-[var(--primary)]/25 bg-[linear-gradient(120deg,rgba(200,255,77,0.12),rgba(11,17,28,0.6))] p-5">
          <p className="eyebrow text-[var(--primary)]">Result</p>
          <p className="mt-2 text-lg font-semibold text-white">
            {state.match.resultText}
          </p>
        </div>
      ) : null}

      {visibleInnings.length === 0 ? (
        <div className="surface-flat rounded-2xl p-8 text-center text-sm text-[var(--muted)]">
          The match has not started. The scorecard will appear once the first ball is
          bowled.
        </div>
      ) : null}

      {visibleInnings.map((innings) => {
        const batting = teamById.get(innings.battingTeamId);
        const bowling = teamById.get(innings.bowlingTeamId);
        const c = innings.computation;
        const batted = c.batting.filter((line) => line.status !== "yet_to_bat");
        const yetToBat = c.batting.filter((line) => line.status === "yet_to_bat");

        return (
          <section
            key={innings.id}
            id={`innings-${innings.inningsNumber}`}
            className="surface overflow-hidden rounded-2xl"
          >
            <header className="flex flex-col gap-4 border-b border-[var(--border)] bg-white/[0.02] p-5 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-3">
                <TeamMark
                  name={batting?.name ?? "Team"}
                  shortName={batting?.shortName}
                  primaryColor={batting?.primaryColor}
                  size="md"
                />
                <div>
                  <p className="eyebrow">
                    Innings {innings.inningsNumber}
                    {innings.isDeclared ? " · declared" : ""}
                    {innings.isForfeited ? " · forfeited" : ""}
                  </p>
                  <h2 className="text-lg font-semibold text-white">
                    {batting?.name ?? "Batting side"}
                    <span className="ml-2 text-sm font-normal text-[var(--muted)]">
                      vs {bowling?.name ?? "Bowling side"}
                    </span>
                  </h2>
                </div>
              </div>
              <div className="flex items-end gap-4">
                <div className="text-right">
                  <p className="num text-3xl font-semibold text-white score-glow">
                    {c.runs}
                    <span className="text-[var(--muted)]">/{c.wickets}</span>
                  </p>
                  <p className="text-xs text-[var(--muted)]">
                    {c.oversText} overs · RR {c.currentRunRate.toFixed(2)}
                  </p>
                </div>
                {c.target ? (
                  <Badge variant={c.isComplete ? "default" : "info"}>
                    {c.isComplete
                      ? c.runs >= c.target
                        ? "Target chased"
                        : "Fell short"
                      : `Need ${c.requiredRuns} in ${c.requiredBalls} balls`}
                  </Badge>
                ) : null}
              </div>
            </header>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-left text-sm">
                <thead>
                  <tr className="border-b border-[var(--border)] text-[10px] uppercase tracking-[0.14em] text-[var(--muted)]">
                    <th className="px-5 py-2.5 font-semibold">Batter</th>
                    <th className="px-2 py-2.5 font-semibold">Dismissal</th>
                    <th className="px-2 py-2.5 text-right font-semibold">R</th>
                    <th className="px-2 py-2.5 text-right font-semibold">B</th>
                    <th className="px-2 py-2.5 text-right font-semibold">4s</th>
                    <th className="px-2 py-2.5 text-right font-semibold">6s</th>
                    <th className="px-5 py-2.5 text-right font-semibold">SR</th>
                  </tr>
                </thead>
                <tbody>
                  {batted.map((line) => {
                    const isNotOut = line.status === "not_out";
                    const isAtCrease =
                      !innings.computation.isComplete &&
                      (c.strikerId === line.playerId || c.nonStrikerId === line.playerId);
                    return (
                      <tr
                        key={line.playerId}
                        className="border-b border-white/[0.04] last:border-0"
                      >
                        <td className="px-5 py-2.5 font-medium text-white">
                          <span className="flex items-center gap-2">
                            {names.get(line.playerId) ?? line.playerId}
                            {isAtCrease ? (
                              <span className="size-1.5 rounded-full bg-[var(--primary)]" />
                            ) : null}
                          </span>
                        </td>
                        <td className="px-2 py-2.5 text-xs text-[var(--muted)]">
                          {dismissalText(line, names)}
                        </td>
                        <td className="num px-2 py-2.5 text-right font-semibold text-white">
                          {line.runs}
                          {isNotOut ? <span className="text-[var(--primary)]">*</span> : null}
                        </td>
                        <td className="num px-2 py-2.5 text-right text-[var(--muted)]">
                          {line.balls}
                        </td>
                        <td className="num px-2 py-2.5 text-right text-[var(--muted)]">
                          {line.fours}
                        </td>
                        <td className="num px-2 py-2.5 text-right text-[var(--muted)]">
                          {line.sixes}
                        </td>
                        <td className="num px-5 py-2.5 text-right text-[var(--muted)]">
                          {line.strikeRate.toFixed(2)}
                        </td>
                      </tr>
                    );
                  })}
                  <tr className="border-t border-[var(--border)] bg-white/[0.02]">
                    <td className="px-5 py-3 text-sm font-semibold text-white">
                      Extras
                    </td>
                    <td className="px-2 py-3 text-xs text-[var(--muted)]">
                      {[
                        c.extras.byes ? `b ${c.extras.byes}` : null,
                        c.extras.legByes ? `lb ${c.extras.legByes}` : null,
                        c.extras.wides ? `w ${c.extras.wides}` : null,
                        c.extras.noBalls ? `nb ${c.extras.noBalls}` : null,
                        c.extras.penalties ? `p ${c.extras.penalties}` : null,
                      ]
                        .filter(Boolean)
                        .join(", ") || "0"}
                    </td>
                    <td className="num px-2 py-3 text-right font-semibold text-white">
                      {c.extras.total}
                    </td>
                    <td colSpan={4} />
                  </tr>
                  <tr className="bg-[var(--primary)]/[0.06]">
                    <td className="px-5 py-3 text-sm font-semibold text-white">Total</td>
                    <td className="px-2 py-3 text-xs text-[var(--muted)]">
                      {c.wickets} wickets, {c.oversText} overs
                    </td>
                    <td className="num px-2 py-3 text-right text-base font-bold text-[var(--primary)]">
                      {c.runs}
                    </td>
                    <td colSpan={4} />
                  </tr>
                </tbody>
              </table>
            </div>

            {yetToBat.length > 0 ? (
              <p className="border-t border-white/[0.04] px-5 py-3 text-xs leading-relaxed text-[var(--muted)]">
                <span className="font-semibold text-[#c6d3e6]">Yet to bat: </span>
                {yetToBat.map((line) => names.get(line.playerId) ?? line.playerId).join(", ")}
              </p>
            ) : null}

            <div className="grid gap-0 border-t border-[var(--border)] lg:grid-cols-[1.4fr_1fr]">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[520px] text-left text-sm">
                  <thead>
                    <tr className="border-b border-[var(--border)] text-[10px] uppercase tracking-[0.14em] text-[var(--muted)]">
                      <th className="px-5 py-2.5 font-semibold">Bowler</th>
                      <th className="px-2 py-2.5 text-right font-semibold">O</th>
                      <th className="px-2 py-2.5 text-right font-semibold">M</th>
                      <th className="px-2 py-2.5 text-right font-semibold">R</th>
                      <th className="px-2 py-2.5 text-right font-semibold">W</th>
                      <th className="px-2 py-2.5 text-right font-semibold">Econ</th>
                      <th className="px-5 py-2.5 text-right font-semibold">Wd/Nb</th>
                    </tr>
                  </thead>
                  <tbody>
                    {c.bowling
                      .filter((b) => b.legalBalls > 0 || b.runs > 0)
                      .map((line) => (
                        <tr
                          key={line.playerId}
                          className="border-b border-white/[0.04] last:border-0"
                        >
                          <td className="px-5 py-2.5 font-medium text-white">
                            {names.get(line.playerId) ?? line.playerId}
                          </td>
                          <td className="num px-2 py-2.5 text-right">
                            {oversText(line.legalBalls, state.match.ballsPerOver)}
                          </td>
                          <td className="num px-2 py-2.5 text-right text-[var(--muted)]">
                            {line.maidens}
                          </td>
                          <td className="num px-2 py-2.5 text-right">{line.runs}</td>
                          <td className="num px-2 py-2.5 text-right font-semibold text-[var(--primary)]">
                            {line.wickets}
                          </td>
                          <td className="num px-2 py-2.5 text-right text-[var(--muted)]">
                            {line.economy.toFixed(2)}
                          </td>
                          <td className="num px-5 py-2.5 text-right text-[var(--muted)]">
                            {line.wides}/{line.noBalls}
                          </td>
                        </tr>
                      ))}
                    {c.bowling.every((b) => b.legalBalls === 0 && b.runs === 0) ? (
                      <tr>
                        <td
                          colSpan={7}
                          className="px-5 py-4 text-center text-xs text-[var(--muted)]"
                        >
                          No bowling figures yet.
                        </td>
                      </tr>
                    ) : null}
                  </tbody>
                </table>
              </div>

              <div className="border-t border-[var(--border)] p-5 lg:border-l lg:border-t-0">
                <p className="eyebrow">Fall of wickets</p>
                <div className="mt-3 space-y-1.5">
                  {c.fallOfWickets.length === 0 ? (
                    <p className="text-xs text-[var(--muted)]">No wickets have fallen.</p>
                  ) : (
                    c.fallOfWickets.map((fow) => (
                      <div
                        key={fow.wicketNumber}
                        className="flex items-center justify-between gap-3 text-xs"
                      >
                        <span className="num text-[var(--muted)]">
                          {fow.wicketNumber}-{fow.runs}
                        </span>
                        <span className="flex-1 truncate text-[#c6d3e6]">
                          {names.get(fow.batterId) ?? fow.batterId}
                        </span>
                        <span className="num text-[var(--muted)]">{fow.overText}</span>
                      </div>
                    ))
                  )}
                </div>
                {c.partnerships.length > 0 ? (
                  <div className="mt-5 border-t border-white/[0.05] pt-4">
                    <p className="eyebrow">Partnerships</p>
                    <div className="mt-2 space-y-1 text-xs text-[var(--muted)]">
                      {c.partnerships.slice(-4).map((p) => (
                        <div key={p.number} className="flex justify-between gap-2">
                          <span className="truncate">
                            {names.get(p.batter1Id) ?? "—"} &{" "}
                            {names.get(p.batter2Id) ?? "—"}
                          </span>
                          <span className="num text-[#c6d3e6]">
                            {p.runs} ({p.balls})
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : null}
              </div>
            </div>
          </section>
        );
      })}

      <div className="grid gap-4 text-xs text-[var(--muted)] sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <p className="eyebrow">Format</p>
          <p className="mt-1 text-sm text-white">{state.match.format}</p>
        </div>
        <div>
          <p className="eyebrow">Venue</p>
          <p className="mt-1 text-sm text-white">{state.match.venue}</p>
        </div>
        <div>
          <p className="eyebrow">Date</p>
          <p className="mt-1 text-sm text-white">
            {formatDate(state.match.matchDate)}
            {state.match.startTime ? ` · ${state.match.startTime}` : ""}
          </p>
        </div>
        <div>
          <p className="eyebrow">Teams</p>
          <p className="mt-1 text-sm text-white">
            {home?.shortName ?? "Home"} vs {away?.shortName ?? "Away"}
          </p>
        </div>
      </div>
    </div>
  );
}
