# Cricket rules model

The scoring engine lives in `src/cricket-engine` and is pure TypeScript: it takes
the match rules, the two lineups and the stored deliveries, and returns a complete
innings computation. The UI and database never calculate a score themselves —
deliveries are the source of truth.

## Deliveries

Each delivery records:

| Field | Meaning |
| --- | --- |
| `batterRuns` | Runs scored by the striker off the bat (0–10). |
| `boundaryRuns` | `4` or `6` when the runs came from a boundary, otherwise `0`. |
| `wideRuns` | Total wide penalty + any runs run on the wide. |
| `noBallRuns` | No-ball penalty + any runs scored off the bat or run on the no-ball. |
| `byeRuns`, `legByeRuns` | Byes and leg byes. |
| `penaltyRuns` | Awarded penalties (added to the team total only). |
| `wicket` | Optional dismissal, including the dismissed batter, fielder and incoming batter. |
| `isFreeHit` | Whether the ball was a free hit. |
| `countsAsBall` | `false` for retirement events, which are logged without consuming a ball. |
| `isVoided` | Undone deliveries. Excluded from every aggregate. |
| `idempotencyKey` | Required on writes so a retried request cannot double-count a ball. |

**Team total** = batter runs + wides + no-balls + byes + leg byes + penalties.

**Legal delivery** = no wide and no no-ball by default. A competition can decide that
wides or no-balls count as legal balls (`widesCountAsLegalBall`,
`noBallsCountAsLegalBall`), in which case they advance the over.

## Extras

- A wide adds its full value to the total and to the bowler's conceded runs, but is
  not a legal ball and does not add a ball faced by the striker.
- A no-ball adds its full value; the batter is credited with any bat runs, and the
  ball is not legal. A free hit follows by default.
- Byes and leg byes count as runs and rotate the strike, but are not charged to the
  bowler.
- Penalties are added to the team total and do not affect strike or the bowler.

## Strike rotation

1. After the delivery, batters change ends when the number of runs **physically
   run** is odd: batter runs + byes + leg byes + any runs run on a wide.
2. The wide/no-ball penalty itself is not a run and never rotates the strike.
3. A dismissed batter is replaced by the nominated incoming batter at the same end.
4. At the end of an over the ends swap, so the other batter faces the next over.

A batter can only be dismissed at the end they occupied, so the engine resolves the
dismissal against the striker/non-striker *after* run rotation, not before it.

## Wickets

Supported dismissal types:

`bowled`, `caught`, `caught_and_bowled`, `lbw`, `run_out`, `stumped`, `hit_wicket`,
`hit_ball_twice`, `obstructing_the_field`, `timed_out`, `retired_out`,
`retired_hurt`.

- Bowler-credited dismissals: bowled, caught, caught & bowled, lbw, stumped, hit
  wicket.
- Run outs, obstructing the field, hit the ball twice, timed out and retired out
  are not credited to the bowler.
- `retired_hurt` is **not** a wicket: it does not increment the wickets column, it
  marks the batter not out, and it does not consume a ball. The innings still needs
  an incoming batter.
- On a no-ball, only run out, obstructing the field and hit the ball twice are
  permitted. On a free hit the same three are permitted. From a wide, run out,
  stumped, hit wicket, obstructing the field and hit the ball twice are permitted.

### Wicket limit

A lineup of *n* players can lose at most *n − 1* wickets:

```
maxWickets = max(1, min(11, lineupSize - 1))
```

Custom matches calculate this automatically per side. A five-player side is all out
at four wickets; an eleven-player side at ten. Each innings is additionally capped at
`availableBatters - 1`. Retired-hurt batters are excluded from the available count,
and an innings also ends when fewer than two batters remain.

Custom matches can switch to a manual cap. `homeMaxWickets` and `awayMaxWickets`
must each be between 1 and the eligible batting players for that side, and the
match-wide `maxWickets` must cover both.

## Innings completion

An innings is complete when any of the following happens:

- the wicket limit is reached (`all_out`);
- the overs quota is bowled (`overs_completed`);
- the target is reached (`target_reached`);
- the captain declares (`declaration`);
- a side forfeits (`forfeiture`);
- too few batters remain (`no_batters`);
- a scorer forces completion for another valid reason.

The last completed over is preserved in the over summaries, and a completed
innings keeps its final bowler for the scorecard.

## Match formats and presets

| Format | Overs | Innings per team | Notes |
| --- | --- | --- | --- |
| T10 | 10 | 1 | Two-over bowler quota. |
| T20 | 20 | 1 | Four-over quota, free hits. |
| ODI | 50 | 1 | Ten-over quota. |
| Test | Unlimited | 2 | Declarations, follow-on, draws. |
| Custom | Configurable | Configurable | Every rule editable, including 1–8 total innings. |

All presets can be overridden per match (overs, wickets, bowler quota, penalties,
free hits, declarations, follow-on threshold, super over).

## Custom match configuration

The Custom builder starts from the Laws of Cricket and lets a competition change:

- balls per over (1–12), overs per innings (or unlimited) and total innings (1–8);
- automatic or manual wicket caps per side;
- wide and no-ball penalties, whether they count as legal balls, and free hits;
- byes, leg byes, penalty runs and run outs;
- bowler over quota and consecutive overs;
- an optional powerplay window;
- declarations and follow-on (only with four or more innings);
- an explicit batting order for every scheduled innings.

`totalInnings` is authoritative for Custom. A three-innings schedule stays three
innings; it is not silently expanded to four. When `inningsOrder` is supplied it
decides innings 2 onward; otherwise the toss decides innings 1 and the sides
alternate. The same stored rules drive live scoring, over completion, strike
rotation, wicket and innings completion, results, scorecards and reopened matches.

## Results

Limited-overs matches:

- The side batting second wins by wickets if it passes the first-innings total.
- The side batting first wins by runs if it bowls the chase out short.
- Equal totals are a tie.

Two-innings matches:

- A completed chase wins by wickets.
- A side that leads while having completed fewer innings wins by an innings and
  the run margin.
- After the final scheduled innings, the higher aggregate wins by runs; equal
  aggregates are a tie.
- A declaration, forfeiture, draw or abandonment can be recorded explicitly.

The follow-on is offered when the first-innings lead meets the configured
threshold (200 runs by default) and both first innings are complete. Enforcing it
swaps the batting order for the third innings. The fourth-innings target is the
opponent's aggregate minus the batting side's aggregate, plus one.

## Corrections, undo and audit

- Undo voids the most recent active delivery; redo restores the most recently
  voided delivery at the tail.
- A delivery in the latest innings can be corrected by voiding it and inserting a
  replacement, with a mandatory reason (at least five characters).
- Every correction, undo, redo, innings change and result override writes an audit
  log entry and a match event.
- All aggregates are recomputed from active deliveries after every change, so
  scorecards and career stats can never drift from the ball-by-ball record.

## Known limitations

- No Duckworth–Lewis–Stern. Rain-adjusted targets are set manually.
- Test-match days and sessions are not simulated; declarations, follow-on and
  draws are explicit actions.
- No multi-scorer collaboration; each match belongs to one workspace and the public
  board is read-only.
