# Windows build and testing

The Windows target is the primary desktop build: a Tauri 2 window hosting the
React bundle with the Rust `rusqlite` backend compiled in. It runs fully offline.

## Prerequisites

| Tool | Version | Notes |
| --- | --- | --- |
| Node.js | 24+ | `node:sqlite` is used by the preview only. |
| Rust | stable (MSVC) | <https://rustup.rs> — installs `cargo` and `rustc`. |
| Microsoft C++ Build Tools | VS 2022 Build Tools | Select **Desktop development with C++** and the Windows 10/11 SDK. Provides `link.exe`. |
| WebView2 | Runtime | Preinstalled on Windows 10 22H2+/11; otherwise install the Evergreen runtime. |

After installing Rust, confirm:

```powershell
rustup default stable-msvc
cargo --version
```

`rustup` is required for the MSVC linker to be found by `cargo`; a bare MinGW
installation is not sufficient for the default Tauri Windows target.

## Commands

```powershell
npm install
npm run tauri:dev      # dev window with hot reload
npm run tauri:build    # release bundle
```

Bundles are written under `src-tauri/target/release/bundle/`:

- `nsis/CREASE_1.0.0_x64-setup.exe` — installer
- `msi/CREASE_1.0.0_x64_en-US.msi` — MSI

## Storage and backups

- Database: `%APPDATA%\CREASE\crease.db` (WAL mode, foreign keys on).
- Automatic backups: `%APPDATA%\CREASE\Backups`, last ten automatic copies.
- Manual backup/export: **Settings → Data & backups**.
- Restore/import opens the native file picker and writes a pre-restore safety
  copy before replacing the live database.

## Test checklist

1. Install from the generated installer on a clean profile.
2. Register two local accounts; confirm each workspace is empty and isolated.
3. Create teams/players and start a T20 or custom match.
4. Score a full over; confirm the over modal appears only after the configured
   legal balls (wides/no-balls do not trigger it).
5. Confirm the previous bowler is blocked (unless consecutive overs are allowed)
   and `START NEXT OVER` stays disabled until a valid bowler is selected.
6. Score a second over and confirm strike rotation and bowler figures update.
7. Complete the match; confirm an automatic backup appears in the Backups folder.
8. Close and relaunch the app; confirm the account and match are still present.
9. Export a database, delete a match, then restore the export.
10. Disable networking and repeat steps 3–8; everything must still work.
11. Optional: import a legacy Turso export JSON and verify match history.

## Known environment limit

Native installers cannot be produced without the Rust MSVC toolchain and C++
build tools above. The UI, scoring engine, migrations, local API and storage code
are covered by `npm run typecheck`, `npm run lint`, `npm test` and
`npm run test:e2e`; only the final `cargo`/bundling step requires this toolchain.
