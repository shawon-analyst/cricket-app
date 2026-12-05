# Cricket Scoreboard

A mobile-first cricket scoring platform for club and recreational matches. Every
account gets a private workspace of teams, players and matches, with ball-by-ball
scoring, corrections, a public live board and a full scorecard.

Built with Next.js App Router, React, TypeScript (strict), Tailwind CSS,
shadcn-style Radix components, Drizzle ORM and libSQL/Turso.

## Features

- **Open registration** — anyone can create an account from `/register`. Passwords
  are hashed with bcrypt (12 rounds) and sessions are HTTP-only cookies stored in
  the database.
- **Private workspaces** — teams, players, matches and stats are scoped to the
  account that created them. Ownership is checked on the server for every read and
  write; a match ID from another workspace returns `404`.
- **Four-step match wizard** — name two teams, add any number of players per side
  (2–11), pick format/overs/innings/date/venue, record the toss, confirm and start
  scoring. Teams and players are saved and reusable.
- **Custom match builder** — start from the Laws of Cricket and configure balls per
  over, 1–8 total innings, automatic or manual wicket caps, extras, bowler quotas,
  powerplay, declarations, follow-on and an explicit batting order.
- **Automatic wicket limits** — a lineup of *n* players can lose at most *n − 1*
  wickets. The match cap is the larger lineup; each innings is additionally capped
  by its own available batters.
- **Ball-by-ball scoring** — 0–6 runs, wides, no-balls, byes, leg byes, penalties,
  all standard wicket types, free hits, strike rotation, over completion, bowler
  changes and batter changes.
- **Corrections and audit trail** — undo voids the latest delivery, redo restores
  it, and any delivery in the current innings can be corrected with a reason.
  Aggregates are always recomputed from non-voided deliveries.
- **Live board and scorecard** — a share-code-only public board (`/live/[code]`)
  plus an authenticated full scorecard and CSV export.
- **Mobile-first UI** — bottom navigation, 44 px+ touch targets, sticky scoring
  controls, responsive tables and no horizontal page overflow.

## Getting started

```bash
npm install
cp .env.example .env.local   # uncomment one database mode and fill in the values
npm run db:migrate
npm run dev
```

Open <http://localhost:3000>, create an account, and start a match. For a
throwaway local database, uncomment `DATABASE_URL=file:./local.db`; for Turso,
uncomment `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN`.

### Environment

The database runs in one explicit mode:

| Mode | Variables | Notes |
| --- | --- | --- |
| Turso (production) | `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN` | Both are required. A configured Turso URL takes precedence over `DATABASE_URL`. |
| Local (development) | `DATABASE_URL=file:./local.db` | Explicit only. Leave the `TURSO_*` variables unset. |

| Variable | Purpose |
| --- | --- |
| `TURSO_DATABASE_URL` | Remote libSQL URL (`libsql://`, `https://` or `wss://`). |
| `TURSO_AUTH_TOKEN` | Token for the remote database. Required in Turso mode. |
| `DATABASE_URL` | Local `file:` database. Ignored when Turso mode is configured. |
| `AUTH_SECRET` | Long random secret used by the auth layer. |
| `NEXT_PUBLIC_APP_URL` | Public origin, used for links and origin checks. |

There is no implicit `local.db` fallback. If Turso is unreachable the app shows
a connectivity screen, keeps the session cookie and retries safe connections;
it never switches databases or reports an outage as a signed-out user. The
libSQL transport retries pre-connection failures with bounded exponential
backoff and reconnects the shared client after a dropped connection.

Never commit `.env.local`. The repository ships `.env.example` only.

### Database

The schema uses twelve `cricket_`-prefixed tables: users, sessions, teams,
players, matches, match teams, match players, innings, deliveries, match events,
match permissions and audit logs. Migrations live in `drizzle/` and are additive.

```bash
npm run db:generate   # generate SQL from schema changes
npm run db:migrate    # apply migrations to the configured database
npm run db:inspect    # list tables and row counts
npm run db:clear      # dry run: show rows that would be deleted
npm run db:clear -- --yes   # delete every row, keep schema and migrations
```

Matches snapshot team and player details, so later edits to a team or player do
not rewrite historical scorecards. Deliveries are the source of truth for every
score shown in the app.

## Scripts

| Script | Description |
| --- | --- |
| `npm run dev` | Development server. |
| `npm run build` / `npm start` | Production build and server. |
| `npm run typecheck` | `tsc --noEmit`. |
| `npm run lint` | ESLint. |
| `npm test` | Vitest unit tests. |
| `npm run test:e2e` | Production build plus Playwright end-to-end tests. |

End-to-end tests use a throwaway `e2e.db` and never touch the configured Turso
database.

## Architecture

```
src/
  app/                 App Router pages and API routes
  components/          UI: wizard, live console, scorecard, boards
  cricket-engine/      Pure scoring engine (deliveries, innings, results)
  lib/
    auth/              Password hashing, sessions, match access
    db/                Drizzle client and schema
    validations/       Zod request schemas
  services/            Server-side data access and match mutations
tests/
  unit/                Validation and rules tests
  e2e/                 Playwright specs
```

- The engine is independent of React and the database: it takes deliveries plus
  rules and returns a full innings computation (batting, bowling, extras, fall of
  wickets, partnerships, over summaries, strike and completion state).
- Services own persistence and authorization. API routes validate input with Zod,
  verify the session and same-origin writes, then call a service.
- Writes that change score use transactions; delivery POSTs require an
  idempotency key so retries cannot double-count a ball.

## API overview

| Method | Route | Purpose |
| --- | --- | --- |
| `POST` | `/api/auth/register` | Create an account. |
| `POST` | `/api/auth/login` / `/logout` | Session lifecycle. |
| `GET` | `/api/auth/me` | Current user. |
| `GET/POST` | `/api/teams`, `/api/players` | Workspace teams and players. |
| `GET/POST` | `/api/matches` | List or create matches. |
| `POST` | `/api/matches/quick` | Wizard one-shot: teams, players, match, toss, first innings. |
| `GET` | `/api/matches/[id]` | Full match state. |
| `POST` | `/api/matches/[id]/deliveries` | Record a delivery. |
| `PATCH` | `/api/matches/[id]/deliveries/[deliveryId]` | Correct a delivery. |
| `POST` | `/api/matches/[id]/undo` / `redo` | Void or restore the latest delivery. |
| `POST` | `/api/matches/[id]/innings/start` / `end` | Innings lifecycle. |
| `POST` | `/api/matches/[id]/result` | Set or override the result. |
| `GET` | `/api/matches/[id]/export` | CSV export. |
| `GET` | `/api/public/matches/[key]` | Public board by share code. |

## Scoring rules

See [CRICKET_RULES.md](./CRICKET_RULES.md) for the full rules model, including
extras, strike rotation, wicket types, innings completion, follow-on and results.

## Limitations

- No Duckworth–Lewis–Stern calculations; rain-adjusted targets must be set
  manually through match rules.
- No multi-scorer invitations yet. Each match belongs to one workspace; sharing is
  read-only through the public board.
- Test-match time (days/sessions) is not simulated; declarations, follow-on and
  draws are supported as explicit actions.
