import { getMatchAccess } from "@/lib/auth/match-access";
import { requireApiUser } from "@/lib/auth/session";
import { loadMatchState } from "@/services/match-state";
import { ApiError } from "@/lib/api";

function cell(value: unknown): string {
  const text = value === null || value === undefined ? "" : String(value);
  if (/[",\n]/.test(text)) return `"${text.replaceAll('"', '""')}"`;
  return text;
}

export async function GET(
  _request: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  try {
    const user = await requireApiUser();
    const { id } = await ctx.params;
    await getMatchAccess(id, user, "read");
    const state = await loadMatchState(id);
    if (!state) throw new ApiError(404, "Match not found.");

    const home = state.teams.find((t) => t.side === "home");
    const away = state.teams.find((t) => t.side === "away");
    const lines: (string | number)[][] = [];
    lines.push(["Cricket Scorecard"]);
    lines.push(["Match", state.match.title]);
    lines.push(["Format", state.match.format]);
    lines.push(["Venue", state.match.venue]);
    lines.push(["Date", state.match.matchDate]);
    lines.push(["Teams", `${home?.name ?? ""} vs ${away?.name ?? ""}`]);
    lines.push(["Result", state.result.text ?? "In progress"]);
    lines.push([]);

    for (const inn of state.innings) {
      const batting = state.teams.find((t) => t.teamId === inn.battingTeamId);
      const bowling = state.teams.find((t) => t.teamId === inn.bowlingTeamId);
      const c = inn.computation;
      lines.push([
        `Innings ${inn.inningsNumber}: ${batting?.name ?? ""} ${c.runs}/${c.wickets} (${c.oversText} overs)`,
      ]);
      lines.push(["Batter", "Dismissal", "Runs", "Balls", "4s", "6s", "SR"]);
      const names = new Map(state.players.map((p) => [p.playerId, p.name]));
      for (const batter of c.batting) {
        const dismissal = batter.dismissal
          ? batter.dismissal.type.replaceAll("_", " ")
          : batter.status === "not_out"
            ? "not out"
            : "did not bat";
        lines.push([
          names.get(batter.playerId) ?? batter.playerId,
          dismissal,
          batter.runs,
          batter.balls,
          batter.fours,
          batter.sixes,
          batter.strikeRate,
        ]);
      }
      lines.push([
        "Extras",
        `b ${c.extras.byes}, lb ${c.extras.legByes}, w ${c.extras.wides}, nb ${c.extras.noBalls}, p ${c.extras.penalties}`,
        c.extras.total,
      ]);
      lines.push(["Total", `${c.runs}/${c.wickets} (${c.oversText} ov)`]);
      lines.push([]);
      lines.push(["Bowler", "Overs", "Maidens", "Runs", "Wickets", "Economy", "Wides", "No balls"]);
      for (const bowler of c.bowling) {
        if (bowler.legalBalls === 0 && bowler.runs === 0) continue;
        lines.push([
          names.get(bowler.playerId) ?? bowler.playerId,
          bowler.oversText,
          bowler.maidens,
          bowler.runs,
          bowler.wickets,
          bowler.economy,
          bowler.wides,
          bowler.noBalls,
        ]);
      }
      lines.push([]);
      lines.push(["Fall of wickets"]);
      for (const fow of c.fallOfWickets) {
        lines.push([`${fow.wicketNumber}-${fow.runs}`, names.get(fow.batterId) ?? "", fow.overText]);
      }
      lines.push([]);
      lines.push(["Innings extras", `wides ${c.extras.wides}`, `no-balls ${c.extras.noBalls}`, `byes ${c.extras.byes}`, `leg byes ${c.extras.legByes}`, `penalty ${c.extras.penalties}`]);
      lines.push([]);
      lines.push([`Bowling team: ${bowling?.name ?? ""}`]);
      lines.push([]);
    }

    const csv = lines.map((row) => row.map(cell).join(",")).join("\r\n");
    return new Response(csv, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="scorecard-${state.match.shareCode}.csv"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    if (error instanceof ApiError) {
      return Response.json({ error: error.message }, { status: error.status });
    }
    return Response.json({ error: "Could not export scorecard." }, { status: 500 });
  }
}
