# Android build and testing

The Android target uses the same Rust backend and React bundle as the desktop
app. SQLite, Argon2id, backups and export/import are compiled into the APK; the
device does not contact any server.

## Prerequisites

| Tool | Version | Notes |
| --- | --- | --- |
| JDK | 17 | Set `JAVA_HOME`. |
| Android Studio / SDK | API 34+ | Set `ANDROID_HOME` (or `ANDROID_SDK_ROOT`). |
| Android NDK | 26+ | Set `NDK_HOME`. |
| Rust | stable | Add the target: `rustup target add aarch64-linux-android armv7-linux-androideabi x86_64-linux-android i686-linux-android`. |
| Rust Android linker | — | Tauri CLI wires `cargo-apk`/Gradle automatically after `tauri android init`. |

Windows additionally needs the MSVC build tools for the desktop target.

## Commands

```bash
npm install
npm run tauri android init      # once, creates src-tauri/gen/android
npm run tauri android dev       # runs on a connected device / emulator
npm run tauri android build     # debug + release APK/AAB under src-tauri/gen/android/app/build/outputs
```

`tauri android init` and `build` require a connected device or an emulator only for
`dev`; the build itself is offline once Gradle dependencies are cached.

## Storage and backups

- Database: private app storage (`crease.db`), WAL mode.
- Automatic backups: private `Backups` folder, last ten automatic copies.
- Export: **Settings → Data & backups → Export database / Export account / Export
  match** opens the Android system file picker via `tauri-plugin-dialog`.
- Import/restore: the same picker selects a `.db` or `.json` file. A pre-restore
  safety copy is written before the database is replaced.

## Test checklist

1. Install the APK on a clean device.
2. Register two local accounts; confirm each workspace is empty and isolated.
3. Create teams/players, start a custom match and score a full over.
4. Confirm the over modal appears after the configured legal balls, blocks the
   previous bowler and persists the next selection.
5. Score a second over; rotate the device and confirm no horizontal overflow.
6. Complete the match; confirm an automatic backup exists.
7. Force-stop the app, relaunch and confirm the match and account are still there.
8. Export a database, delete a match, then restore the backup.
9. Enable airplane mode and repeat steps 3–7; every action must still work.
10. Optional: import a legacy Turso export JSON and verify match history.
