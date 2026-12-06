# CREASE

CREASE is an offline-first cricket scoring desk with a shared cloud account.
Score on the **Tauri 2 desktop/Android app** against local SQLite, and see the
same private match history on the **public web app** from any device.

- **Native app** — Tauri 2 + React + TypeScript + Vite, with a Rust
  (`rusqlite`) SQLite store. Scoring is instant and works with no network.
- **Cloud** — a Vercel-hosted API and web app backed by Turso (libSQL). One
  account works on Windows, Android and the web.
- **Scoring engine** — pure TypeScript (`src/cricket-engine`); every score is
  rebuilt from the delivery log.

## What runs where

| Layer | Technology |
| --- | --- |
| Desktop / mobile shell | Tauri 2 (Windows, Android; iOS-ready) |
| UI | React 19, TypeScript, Vite, Tailwind CSS 4, Radix components |
| Native persistence | SQLite through Rust `rusqlite` (WAL, foreign keys) |
| Cloud database | Turso / libSQL |
| Cloud API | Vercel Node function `api/index.mjs` (bundled from `server/vercel-entry.ts`) |
| Public web app | `web.html` → `src/web/main.tsx`, built to `dist-web/index.html` |
| Scoring engine | Pure TypeScript (`src/cricket-engine`) |
| Passwords | Argon2id (`hash-wasm` on the API, Rust natively) |
| Migrations | Drizzle-generated SQL embedded in the bundle |

### Data locations

| Platform | Working database | Backups |
| --- | --- | --- |
| Windows | `%APPDATA%\CREASE\crease.db` | `%APPDATA%\CREASE\Backups` |
| Android | Private application storage (`crease.db`) | Private `Backups` folder |
| iOS | Private application support directory | Private `Backups` folder |
| Web | Turso (no local database) | Managed by Turso |

The native database is WAL-mode SQLite. Updates apply additive migrations; an
existing database is baselined rather than recreated, so installing a new
version never resets users, matches or deliveries.

## Accounts and sync

- **One account, every device.** Registration and sign-in go to the cloud API.
  The native app mirrors the account id into local SQLite so the existing
  services keep their ownership rules offline.
- **Private history.** Every match is scoped to `created_by`. The API derives
  ownership from the authenticated session and never trusts a client-supplied
  user id. A second account cannot read or attach rows to another account's
  match.
- **Offline first.** The native app writes to local SQLite first. A full
  snapshot is pushed and the merged canonical snapshot is pulled when the app is
  online (on sign-in, on reconnect, every minute while visible, and from
  Settings → Cloud account → Sync now).
- **Last-write-wins.** Rows carry `updated_at`; the server and the native client
  both refuse to overwrite a newer row with an older one. Deliveries remain the
  source of truth.
- **Public live scores.** A share code loads a read-only live scoreboard without
  signing in.

## Features

- **Ball-by-ball scoring** — runs, extras, wickets, free hits, strike rotation
  and an authoritative delivery log.
- **Full match lifecycle** — four-step wizard, custom Laws configuration, toss,
  innings, declarations, follow-on, results and corrections.
- **Automatic over completion** — a modal pauses scoring after the configured
  legal balls, shows the over summary, then requires a valid next bowler before
  the next over starts.
- **Backups** — automatic after completed matches and every six hours; manual
  backup, restore, full-database export, match/account JSON export and import.
- **Account security** — Argon2id passwords, hashed session tokens, secure
  HttpOnly cookies on the web and bearer tokens on native. Legacy bcrypt/scrypt
  hashes are verified and upgraded on the next sign-in.
- **Mobile-first UI** — touch-sized controls, bottom navigation and no
  horizontal overflow.

## Development

Requirements: Node.js 24+ (for `node:sqlite` in the preview).

```bash
npm install
npm run dev          # Vite dev server, native-style preview at http://127.0.0.1:5173
npm run preview      # Built preview at http://127.0.0.1:3100
```

The preview stores data in `./crease-web.db` by default. Override it with
`CREASE_WEB_DB=/path/to/file.db`.

### Cloud API locally

```bash
# .env.local: DATABASE_URL=file:./cloud.db
npm run cloud:migrate    # apply the additive schema to the cloud database
npm run cloud:server     # API at http://127.0.0.1:8787
npm run cloud:selftest   # end-to-end API + isolation test against a temp DB
```

Point the native build at the dev API with
`VITE_CLOUD_API_URL=http://127.0.0.1:8787`. The public web app is same-origin on
Vercel, so it needs no URL.

### Native builds

Windows requirements:

1. Rust (stable) with the MSVC toolchain: <https://rustup.rs>
2. Microsoft C++ Build Tools with the Windows 10/11 SDK
3. WebView2 (included with current Windows)

```bash
npm run tauri:dev     # desktop development shell
npm run tauri:build   # NSIS/MSI installers under src-tauri/target/release/bundle
```

For Android, install JDK 17, the Android SDK/NDK and set `JAVA_HOME`,
`ANDROID_HOME` and `NDK_HOME`. Then:

```bash
npm run tauri android init
npm run tauri android dev
npm run tauri android build
```

See [docs/WINDOWS.md](./docs/WINDOWS.md), [docs/ANDROID.md](./docs/ANDROID.md)
and [docs/CLOUD.md](./docs/CLOUD.md).

> Repository checks (`typecheck`, `lint`, unit tests, Playwright, cloud
> self-test) run without Rust. Native installers must be produced on a machine
> with the prerequisites above.

## Deploying the web app and API

1. Create a Turso database and token.
2. Import the repository into Vercel.
3. Set `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN` in the Vercel project.
4. Run `npm run cloud:migrate` once against the production database.
5. Deploy. Vercel runs `npm run build:vercel`, which emits the public app as
   `dist-web/index.html` and bundles the API into `api/index.mjs`; `/api/*`
   is served by that function and every other route falls back to the web app.

The native app points at the deployment with `VITE_CLOUD_API_URL`.

## Tests

```bash
npm run typecheck
npm run lint
npm test             # Vitest: engine, rules, stats, local sync
npm run test:e2e     # build + Playwright against the local preview
npm run cloud:selftest
npm run api:selftest  # bundle the Vercel function and exercise it over HTTP
npm run web:selftest # real web bundle + cloud router, driven in Chromium
```

Against a deployment (requires network access, creates and deletes throwaway
accounts):

```bash
PROD_URL=https://your-app.vercel.app npm run prod:webcheck   # register/sign in in Chromium
PROD_URL=https://your-app.vercel.app npm run prod:synccheck  # push on one device, pull on another
```

The Playwright suite uses a throwaway `e2e.db`, registers accounts through the
UI and exercises the same in-process router the packaged app uses. The cloud
self-test runs the real API router against a temporary libSQL file, and the API
bundle self-test runs the exact `api/index.mjs` artifact Vercel deploys.

## Database and migrations

```bash
npm run db:generate          # generate SQL from schema changes
npm run db:embed             # embed drizzle/*.sql into src/lib/db/migrations.generated.ts
npm run db:migrate           # apply embedded migrations to ./crease-web.db
npm run db:inspect           # list tables and row counts
npm run db:clear -- --yes    # delete application rows, keep schema
npm run cloud:migrate        # apply migrations to the cloud database
```

Schema tables use the `cricket_` prefix. Deliveries are the source of truth for
every score, so corrections and voids always recompute aggregates from the log.

## Legacy Turso import

The legacy database can be exported, reconciled and then imported into the
configured cloud database. The export script only issues SELECTs; migrations and
imports write to the configured `TURSO_DATABASE_URL`.

```bash
# .env.local: TURSO_DATABASE_URL=...  TURSO_AUTH_TOKEN=...
npm run legacy:export        # writes legacy-turso-export-YYYY-MM-DD.json
npm run legacy:import -- legacy-turso-export-2026-01-01.json
npm run legacy:reconcile -- legacy-turso-export-2026-01-01.json
```

`legacy:reconcile` prints a per-table row-count report and exits non-zero if any
exported row is missing from the target database. The export script issues
SELECTs only; the remote database is never modified.

## Architecture

```
api/index.mjs          Generated Vercel function (bundled by npm run build:api)
server/
  vercel-entry.ts      Node request/response adapter; bundling entry point
  config.ts           Database/origin/session configuration
  db.ts               Turso/libSQL connection
  auth.ts             Registration, login, sessions, account changes
  password.ts         Argon2id + legacy hash verification
  sync.ts             Snapshot export, ownership-safe merge
  match-read.ts       Read-only match projections for the web app
  router.ts           /api/auth, /api/sync, /api/cloud, /api/public
src/
  app/api/            In-process routes used by the native app only
  components/         UI: wizard, live console, scorecard, settings
  cricket-engine/     Pure scoring engine
  lib/
    cloud/            Cloud client, identity adoption, local↔cloud sync
    db/               Drizzle adapter, executor, migrations
    local-api/        In-process /api/* router
    sync/             Shared table metadata for both sides
  routes/             Native React Router pages
  services/           Data access, transactions, match mutations
  web/                Public Vercel app (auth, history, live)
src-tauri/src/lib.rs  SQLite, Argon2id, backups, export/import commands
```

### Request flow

- **Native:** `apiFetch("/api/...")` is intercepted by the local router and
  served from SQLite. Cloud auth/sync calls go through `src/lib/cloud` to the
  Vercel API. After sign-in, the local user adopts the cloud account id.
- **Web:** `src/web` calls the same-origin Vercel API. No local database is
  opened and no local route module is loaded.

## Known limits

- No Duckworth–Lewis–Stern calculations.
- Super overs are a configurable rule flag but are not simulated by the engine.
- Test-match time is not simulated; declarations, follow-on and draws are
  explicit actions.
- Ball tracking, wagon wheels and field placement are out of scope.
- The web app is read-only: scoring happens in the native app.
