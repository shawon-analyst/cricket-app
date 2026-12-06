# CREASE Cloud

CREASE keeps the native app offline-first and adds a shared cloud account for
identity and cross-device match history.

```
Native app (Tauri + SQLite) ──┐
                              ├── HTTPS ── Vercel API ── Turso (libSQL)
Public web app (Vercel) ──────┘
```

## Runtime modes

| Mode | Detected when | Data source |
| --- | --- | --- |
| `native` | Running inside Tauri | Local SQLite + cloud sync |
| `web` | HTTPS deployment outside Tauri | Cloud API only |
| `local` | HTTP preview / Playwright | Local SQLite only |

`VITE_APP_MODE=native|web|local` overrides detection when needed.

## Accounts

- Registration and login are handled by `server/auth.ts`.
- New passwords use **Argon2id**. Legacy bcrypt and scrypt hashes are verified
  and rehashed on the next successful sign-in.
- Sessions are 256-bit random tokens stored as SHA-256 hashes. The web app uses a
  secure HttpOnly cookie; the native app uses a bearer token.
- Sign-in is rate-limited per IP + email in-process. For a multi-instance
  deployment, add a shared rate-limit store.

## Sync model

The native app and API exchange a **full snapshot**:

```json
{
  "kind": "crease-snapshot",
  "version": 1,
  "userId": "…",
  "tables": {
    "cricket_teams": [],
    "cricket_players": [],
    "cricket_matches": [],
    "cricket_match_teams": [],
    "cricket_match_players": [],
    "cricket_innings": [],
    "cricket_deliveries": [],
    "cricket_match_events": [],
    "cricket_audit_logs": [],
    "cricket_match_permissions": []
  }
}
```

- `GET /api/sync/pull` returns the account's canonical snapshot.
- `POST /api/sync/push` merges a snapshot and returns the merged snapshot.
- Rows merge with last-write-wins on `updated_at`.
- The server always overwrites `created_by` with the authenticated user id.
- Child rows are accepted only for matches the account owns after the merge, so
  a client cannot attach deliveries or innings to another account's match.
- `cricket_users` password hashes, `cricket_sessions` and the device bookkeeping
  tables are never part of a snapshot.

Sync runs on sign-in, when the app comes online, every minute while visible, and
from **Settings → Cloud account → Sync now**.

## Local identity adoption

After cloud sign-in, `src/lib/cloud/identity.ts`:

1. Finds a local user with the same id or email.
2. If the email exists under an older local id, re-parents teams, players,
   matches, deliveries, events, audit rows and permissions to the cloud id.
3. Inserts or updates the local user with the cloud id.
4. Opens a local session so the in-process API and all existing services work
   offline.

This preserves data created before cloud sign-in instead of resetting it.

## Deployment

1. Create a Turso database and token.
2. Import the repository into Vercel.
3. Configure environment variables:

   | Variable | Purpose |
   | --- | --- |
   | `TURSO_DATABASE_URL` | `libsql://…` database URL |
   | `TURSO_AUTH_TOKEN` | Turso token |
   | `CLOUD_ALLOWED_ORIGINS` | Optional extra browser origins |
   | `CLOUD_SESSION_DAYS` | Session lifetime (default 30) |
   | `CLOUD_COOKIE_SECURE` | Force the Secure cookie flag |

4. Apply the additive schema once:

   ```bash
   npm run cloud:migrate
   ```

5. Deploy. Vercel runs `npm run build:vercel` and serves:
   - `/api/*` through `api/[...path].mjs`, bundled from `server/vercel-entry.ts`
   - `/` and client routes through `dist-web/index.html` (built from `web.html`)
   - the native `dist/index.html` is only used by the Tauri bundle.

   The API bundle is generated during the build; it inlines `server/` and the
   shared `src/` modules so Node never has to resolve extensionless TypeScript
   imports at runtime.

6. Build the native app with `VITE_CLOUD_API_URL=https://your-app.vercel.app`.

## Local development

```bash
# .env.local
DATABASE_URL=file:./cloud.db

npm run cloud:migrate
npm run cloud:server       # http://127.0.0.1:8787
npm run cloud:selftest     # temp DB, no network
npm run api:selftest       # bundle the Vercel function and exercise it over HTTP
npm run web:selftest       # builds the real web app and drives it in Chromium
```

`VITE_CLOUD_API_URL=http://127.0.0.1:8787` points a native build at the local
API.

## Legacy reconciliation

```bash
npm run legacy:export -- legacy.json
npm run legacy:import -- legacy.json ./target.db
npm run legacy:reconcile -- legacy.json ./target.db
```

The reconcile report lists source rows, target rows and missing ids per table,
and exits non-zero if anything is missing.

## Security notes

- The API never returns password hashes or session tokens.
- Ownership is derived from the session, not from request bodies.
- Cross-origin requests are checked against an allowlist (same host, Vercel
  preview hosts, Tauri origins and local dev by default).
- Cookie sessions are `HttpOnly`, `SameSite=Lax` and `Secure` in production.
- The legacy Turso export script is read-only and prints no credentials.
