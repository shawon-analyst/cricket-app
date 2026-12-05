# CREASE

CREASE is a native, offline-first cricket scoring desk for clubs and recreational
matches. Every account, team, player, match and delivery lives in a local SQLite
database on the device. There is no server, no cloud database and no network
dependency.

The application shell is **Tauri 2** with a **React + TypeScript + Vite** UI and a
**Rust + SQLite (`rusqlite`)** data layer. The scoring engine, scorecards, match
history and visual design are the same application that previously ran on
Next.js; only the runtime and storage changed.

## What runs where

| Layer | Technology |
| --- | --- |
| Desktop / mobile shell | Tauri 2 (Windows, Android; iOS-ready) |
| UI | React 19, TypeScript, Vite, Tailwind CSS 4, Radix components |
| Scoring engine | Pure TypeScript (`src/cricket-engine`) |
| Persistence | Native SQLite through Rust `rusqlite` |
| Web preview | Vite middleware using Node's built-in `node:sqlite` |
| Passwords | Argon2id in Rust (native) or `hash-wasm` (preview) |
| Migrations | Drizzle-generated SQL embedded in the bundle |

### Data locations

| Platform | Database | Backups |
| --- | --- | --- |
| Windows | `%APPDATA%\CREASE\crease.db` | `%APPDATA%\CREASE\Backups` |
| Android | Private application storage (`crease.db`) | Private `Backups` folder, export through the system file picker |
| iOS | Private application support directory | Private `Backups` folder, export through the system file picker |

The database is WAL-mode SQLite with foreign keys enabled. Updates apply additive
migrations; an existing database is baselined rather than recreated, so installing
a new version never resets users, matches or deliveries.

## Features

- **Device-local accounts** — register, sign in and sign out without a network.
  Multiple accounts can use one device; every account is isolated.
- **Argon2id passwords** — hashed natively; legacy bcrypt/scrypt hashes are
  verified on sign-in and upgraded transparently.
- **Password change and account deletion** — both require the current password;
  deletion removes the account's teams, players, matches, deliveries and sessions.
- **Full match lifecycle** — four-step wizard, custom Laws configuration, toss,
  innings, declarations, follow-on, results and corrections.
- **Ball-by-ball scoring** — runs, extras, wickets, free hits, strike rotation and
  an authoritative delivery log.
- **Automatic over completion** — a modal pauses scoring after the configured
  legal balls, shows the over summary and ball-by-ball, then requires a valid next
  bowler before the next over can start.
- **Backups** — automatic after completed matches and every six hours, the last ten
  automatic copies are retained. Manual backup, restore, full-database export,
  match/account JSON export and import are available in Settings.
- **Public scorecard** — a share-code route (`#/live/CODE` in the native shell)
  that reads the same local database.
- **Mobile-first UI** — touch-sized controls, bottom navigation, responsive modal
  and no horizontal overflow.

## Development

Requirements: Node.js 24+ (for `node:sqlite` in the preview).

```bash
npm install
npm run dev          # Vite dev server, browser preview at http://127.0.0.1:5173
npm run preview      # Built preview at http://127.0.0.1:3100
```

The preview stores data in `./crease-web.db` by default. Override it with
`CREASE_WEB_DB=/path/to/file.db`.

### Native builds

Requirements for Windows:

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

See [docs/WINDOWS.md](./docs/WINDOWS.md) for the desktop prerequisite list and
device testing steps, and [docs/ANDROID.md](./docs/ANDROID.md) for the full
Android setup.

> The repository's CI-style checks (`typecheck`, `lint`, unit tests, Playwright)
> run without Rust. Native installers must be produced on a machine with the
> prerequisites above.

## Tests

```bash
npm run typecheck
npm run lint
npm test             # Vitest unit tests (scoring engine, rules, stats)
npm run test:e2e     # builds and runs Playwright against Vite preview
```

The Playwright suite uses a throwaway `e2e.db`, registers accounts through the UI
and calls `/api/*` inside the page, exercising the same in-process router the
packaged app uses.

## Database and migrations

```bash
npm run db:generate          # generate SQL from schema changes
npm run db:embed             # embed drizzle/*.sql into src/lib/db/migrations.generated.ts
npm run db:migrate           # apply embedded migrations to ./crease-web.db
npm run db:inspect           # list tables and row counts
npm run db:clear             # dry run
npm run db:clear -- --yes    # delete application rows, keep schema
```

Schema tables use the `cricket_` prefix. Deliveries are the source of truth for
every score, so corrections and voids always recompute aggregates from the log.

## Legacy Turso import

The original cloud database is **never modified**. To export it for import:

```bash
# .env.local: TURSO_DATABASE_URL=...  TURSO_AUTH_TOKEN=...
npm run legacy:export        # writes legacy-turso-export-YYYY-MM-DD.json
npm run legacy:import -- legacy-turso-export-2026-01-01.json   # optional CLI
```

The export script issues SELECTs only; the remote database is never modified.
Import the JSON from **Settings → Data & backups → Import file**, or use the
optional CLI to rebuild a local `crease.db` directly. The CLI filters columns to
the current schema and runs one transaction, so an old export cannot add stray
columns.

## Architecture

```
src/
  app/api/            Route modules, dispatched in-process (no HTTP server)
  components/         UI: wizard, live console, scorecard, settings
  cricket-engine/     Pure scoring engine
  lib/
    api.ts            Response helpers and error mapping
    auth/             Argon2id, local sessions, match access
    db/               Drizzle adapter, executor, migrations
    local-api/        In-process /api/* router
    native/           Backup, export and file-picker helpers
    next/             `next/link` and `next/navigation` compatibility shims
  routes/             React Router pages
  services/           Data access, transactions, match mutations
src-tauri/
  src/lib.rs          SQLite, Argon2id, backups, export/import commands
  capabilities/       Tauri permissions
tests/
  unit/               Validation and rules tests
  e2e/                Playwright specs
```

### Request flow

`apiFetch("/api/...")` is intercepted at boot. The local router matches the path
against the existing route modules, invokes the handler with a real `Request` and
returns a `Response`. Drizzle runs against `sqlite-proxy`; the executor serialises
statements and sends them to Rust (native) or the preview middleware (browser).

No request leaves the application. There is no Turso client, no remote auth and
no service worker cache in the runtime.

## Known limits

- No Duckworth–Lewis–Stern calculations.
- Super overs are a configurable rule flag but are not simulated by the engine.
- Test-match time is not simulated; declarations, follow-on and draws are explicit
  actions.
- Ball tracking, wagon wheels and field placement are out of scope.
