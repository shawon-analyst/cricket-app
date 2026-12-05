# CREASE — agent guidance

CREASE is a **native, offline-first cricket scoring app**. It is a Tauri 2 shell
(Windows/Android, iOS-ready) around a React 19 + TypeScript + Vite UI, with a
Rust (`rusqlite`) SQLite backend. **There is no Next.js and no server.** All data
is local.

## Ground rules

- Never add a network dependency, remote database, cloud auth, or HTTP API
  server. `/api/*` routes are dispatched **in-process** by
  `src/lib/local-api/router.ts`; `window.fetch` is intercepted at boot.
- SQLite is the only persistence layer. Do not introduce IndexedDB or
  `localStorage` as a data store. `localStorage` is used only for the session
  token and a small backup dedupe marker.
- Keep the existing scoring engine (`src/cricket-engine`), services
  (`src/services`), schema (`src/lib/db/schema.ts`) and visual design. Reuse the
  existing UI rather than rewriting it.
- The delivery log is the source of truth. Corrections/voids recompute
  aggregates from it; never trust cached totals.

## How it fits together

- **UI**: `src/routes/*` (React Router pages), `src/components/*`.
  `next/link` and `next/navigation` are shims in `src/lib/next`.
- **API**: `src/app/api/**/route.ts` exports `POST`/`GET`/etc. The local router
  loads them with `import.meta.glob` and calls them with a real `Request`.
- **DB**: Drizzle ORM over `drizzle-orm/sqlite-proxy`. `src/lib/db/executor.ts`
  serialises statements and sends them to Rust (`db_query`) in the packaged app
  or to the Vite middleware (`/__local-db`, Node `node:sqlite`) in preview.
- **Migrations**: SQL is embedded in `src/lib/db/migrations.generated.ts` and
  applied at boot by `src/lib/db/migrate.ts`. An existing schema is baselined,
  never recreated. Keep migrations additive so updates never reset data.
- **Rust**: `src-tauri/src/lib.rs` owns the SQLite file, Argon2id hashing,
  backups/restore, and JSON export/import. Tauri converts camelCase JS args to
  snake_case Rust parameters automatically.

## Commands

```bash
npm run dev            # Vite preview/dev at http://127.0.0.1:5173
npm run build          # production bundle into dist/
npm run preview        # built bundle at http://127.0.0.1:3100
npm run typecheck      # tsc --noEmit
npm run lint           # eslint
npm test               # vitest unit tests
npm run test:e2e       # vite build + Playwright against preview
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

## Verification before finishing

Run `npm run typecheck`, `npm run lint`, `npm test`, and `npm run test:e2e`.
Native installers require Rust/MSVC (Windows) or the Android SDK/NDK; they cannot
be produced in a machine without those toolchains. Never commit `.env.local` or
real credentials.
