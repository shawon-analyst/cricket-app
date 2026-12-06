# CREASE — agent guidance

CREASE is an **offline-first cricket scoring app with a shared cloud account**.
The native app is a Tauri 2 shell (Windows/Android, iOS-ready) around a React 19
+ TypeScript + Vite UI, with a Rust (`rusqlite`) SQLite store. The public web app
and API run on Vercel and use Turso (libSQL) as the canonical cloud database.

Scoring always happens against local SQLite. The cloud provides identity,
cross-device match history and a durable mirror of every delivery.

## Ground rules

- **Native app:** never replace local SQLite with a remote store. The local
  database is the offline scoring source. `/api/*` is dispatched in-process by
  `src/lib/local-api/router.ts` for native local operations.
- **Cloud calls:** authentication, sync and the public web app go to the Vercel
  API in `server/` via `api/[...path].ts`. Do not add a second backend.
- **Web app:** `src/web` must not import `src/lib/db`, the local router or the
  native services at runtime. It calls the cloud API only.
- Keep the existing scoring engine (`src/cricket-engine`), services
  (`src/services`), schema (`src/lib/db/schema.ts`) and visual design. Reuse the
  existing UI rather than rewriting it.
- The delivery log is the source of truth. Corrections/voids recompute
  aggregates from it; never trust cached totals.
- Never sync `cricket_users.password_hash` or `cricket_sessions`. Cloud sync
  must derive ownership from the authenticated session, never a client-supplied
  `created_by`.

## How it fits together

- **UI:** `src/routes/*` (native pages), `src/components/*`, `src/web/*` (public
  app). `next/link` and `next/navigation` are shims in `src/lib/next`.
- **Native API:** `src/app/api/**/route.ts` exports `POST`/`GET`/etc. The local
  router loads them with `import.meta.glob` and calls them with a real `Request`.
- **Cloud API:** `server/router.ts` handles `/api/auth/*`, `/api/sync/*`,
  `/api/cloud/*` and `/api/public/*`. `api/[...path].ts` adapts Vercel's Node
  request/response to Fetch. `scripts/cloud-server.ts` runs the same router
  locally.
- **DB:** Drizzle ORM over `drizzle-orm/sqlite-proxy` natively and
  `drizzle-orm/libsql` in the cloud. `src/lib/db/executor.ts` serialises native
  statements and sends them to Rust (`db_query`) or the Vite middleware
  (`/__local-db`, Node `node:sqlite`) in preview.
- **Migrations:** SQL is embedded in `src/lib/db/migrations.generated.ts` and
  applied at boot by `src/lib/db/migrate.ts`. `server/migrate.ts` applies the
  same additive SQL to Turso. An existing schema is baselined, never recreated.
- **Cloud identity:** `src/lib/cloud/identity.ts` adopts the cloud account id in
  local SQLite and opens a local session, so the existing services keep working
  offline. `src/lib/cloud/sync.ts` pushes/pulls full snapshots and merges rows
  with last-write-wins on `updated_at`.
- **Rust:** `src-tauri/src/lib.rs` owns the SQLite file, Argon2id hashing,
  backups/restore, and JSON export/import.

## Commands

```bash
npm run dev            # Vite preview/dev at http://127.0.0.1:5173
npm run build          # production bundle into dist/ (native + web entries)
npm run preview        # built bundle at http://127.0.0.1:3100
npm run typecheck      # tsc --noEmit
npm run lint           # eslint
npm test               # vitest unit tests
npm run test:e2e       # vite build + Playwright against preview
npm run cloud:server   # local cloud API (libSQL file)
npm run cloud:migrate  # apply schema to the cloud database
npm run cloud:selftest # API + account isolation test
npm run api:selftest   # bundle the Vercel function and exercise it over HTTP
npm run web:selftest   # real web bundle + cloud API in Chromium
npm run prod:webcheck  # optional: register/sign in against a deployment
npm run prod:synccheck # optional: push on one device, pull on another
npm run tauri:dev      # native desktop shell (requires Rust toolchain)
npm run tauri:build    # native installers
```

Data is stored in `./crease-web.db` in preview (override with
`CREASE_WEB_DB`). The packaged app uses `%APPDATA%\CREASE\crease.db` on Windows
and private app storage on Android/iOS.

## Data conventions

- Tables use the `cricket_` prefix. IDs are UUID text. Timestamps are integer
  milliseconds.
- `matches.rules` is JSON. `computeInnings` exposes `phase`, `overComplete`,
  `awaitingNextBowler`, `awaitingNextStriker`, `overSummaries`,
  `lastOverBowlerId`, `nextOverNumber`.
- Strike rotation is centralised in `rotateStrike`; do not special-case it in UI
  code. Boundaries (4/6) do not rotate strike; odd runs do; end-of-over swaps.
- An over completes only after the configured number of **legal** balls (wides
  and no-balls do not count) and not when the innings/match has ended.
- The over-completion bowler modal is shown only to writers while `overComplete`
  is true and the innings is not complete. `START NEXT OVER` stays disabled until
  a valid bowler is persisted.
- Syncable tables carry `updated_at`. `cricket_sync_state` and
  `cricket_sync_queue` are device bookkeeping and never sync.

## Verification before finishing

Run `npm run typecheck`, `npm run lint`, `npm test`, `npm run test:e2e`,
`npm run cloud:selftest`, `npm run api:selftest`, and `npm run web:selftest`.
Native installers require Rust/MSVC (Windows) or the Android SDK/NDK; they cannot
be produced on a machine without those toolchains. Never commit `.env.local` or
real credentials.
