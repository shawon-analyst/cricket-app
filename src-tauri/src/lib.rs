use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};

use argon2::password_hash::{PasswordHash, PasswordHasher, PasswordVerifier, SaltString};
use argon2::Argon2;
use rand::RngCore;
use rusqlite::types::Value as SqlValue;
use rusqlite::Connection;
use serde::{Deserialize, Serialize};
use serde_json::{json, Map, Value};
use tauri::{AppHandle, Manager, State};

const BACKUP_PREFIX: &str = "crease-backup-";
const AUTO_BACKUP_PREFIX: &str = "crease-auto-";
const MAX_AUTO_BACKUPS: usize = 10;
const AUTO_BACKUP_INTERVAL_MS: u128 = 6 * 60 * 60 * 1000;

/* -------------------------------------------------------------------------- */
/*                                  Paths                                     */
/* -------------------------------------------------------------------------- */

#[cfg(target_os = "windows")]
fn app_directory(_app: &AppHandle) -> PathBuf {
    match std::env::var_os("APPDATA") {
        Some(appdata) => PathBuf::from(appdata).join("CREASE"),
        None => fallback_directory(_app),
    }
}

#[cfg(not(target_os = "windows"))]
fn app_directory(app: &AppHandle) -> PathBuf {
    fallback_directory(app)
}

fn fallback_directory(app: &AppHandle) -> PathBuf {
    app.path()
        .app_data_dir()
        .unwrap_or_else(|_| PathBuf::from("."))
}

fn database_path(app: &AppHandle) -> PathBuf {
    app_directory(app).join("crease.db")
}

fn backups_directory(app: &AppHandle) -> PathBuf {
    let dir = app_directory(app).join("Backups");
    let _ = fs::create_dir_all(&dir);
    dir
}

/* -------------------------------------------------------------------------- */
/*                                  Database                                  */
/* -------------------------------------------------------------------------- */

struct Database {
    conn: Mutex<Connection>,
    path: PathBuf,
}

fn open_connection(path: &Path) -> Result<Connection, String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|error| error.to_string())?;
    }
    let conn = Connection::open(path).map_err(|error| error.to_string())?;
    conn.busy_timeout(std::time::Duration::from_secs(10))
        .map_err(|error| error.to_string())?;
    conn.execute_batch(
        "PRAGMA journal_mode = WAL;
         PRAGMA foreign_keys = ON;
         PRAGMA synchronous = NORMAL;
         PRAGMA temp_store = MEMORY;
         PRAGMA cache_size = -16000;",
    )
    .map_err(|error| error.to_string())?;
    Ok(conn)
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct DbRequest {
    sql: String,
    #[serde(default)]
    params: Vec<Value>,
}

#[derive(Serialize)]
struct DbResponse {
    rows: Vec<Vec<Value>>,
}

fn json_to_sql(value: &Value) -> SqlValue {
    match value {
        Value::Null => SqlValue::Null,
        Value::Bool(flag) => SqlValue::Integer(if *flag { 1 } else { 0 }),
        Value::Number(number) => {
            if let Some(integer) = number.as_i64() {
                SqlValue::Integer(integer)
            } else if let Some(unsigned) = number.as_u64() {
                SqlValue::Integer(unsigned as i64)
            } else {
                SqlValue::Real(number.as_f64().unwrap_or(0.0))
            }
        }
        Value::String(text) => SqlValue::Text(text.clone()),
        Value::Array(items) => {
            let bytes = items
                .iter()
                .map(|item| item.as_u64().unwrap_or(0) as u8)
                .collect::<Vec<u8>>();
            SqlValue::Blob(bytes)
        }
        Value::Object(_) => SqlValue::Text(value.to_string()),
    }
}

fn sql_to_json(value: SqlValue) -> Value {
    match value {
        SqlValue::Null => Value::Null,
        SqlValue::Integer(number) => Value::from(number),
        SqlValue::Real(number) => Value::from(number),
        SqlValue::Text(text) => Value::from(text),
        SqlValue::Blob(bytes) => Value::Array(bytes.into_iter().map(Value::from).collect()),
    }
}

fn execute_sql(conn: &Connection, sql: &str, params: &[Value]) -> Result<DbResponse, String> {
    let mut statement = conn.prepare(sql).map_err(|error| error.to_string())?;
    let bound = params
        .iter()
        .enumerate()
        .map(|(index, value)| (index + 1, json_to_sql(value)))
        .collect::<Vec<(usize, SqlValue)>>();
    let bound_refs = bound
        .iter()
        .map(|(index, value)| (*index, value))
        .collect::<Vec<(usize, &SqlValue)>>();

    let column_count = statement.column_count();
    if column_count == 0 {
        statement
            .execute(bound_refs.as_slice())
            .map_err(|error| error.to_string())?;
        return Ok(DbResponse { rows: Vec::new() });
    }

    let mut rows = statement
        .query(bound_refs.as_slice())
        .map_err(|error| error.to_string())?;
    let mut output = Vec::new();
    while let Some(row) = rows.next().map_err(|error| error.to_string())? {
        let mut cells = Vec::with_capacity(column_count);
        for index in 0..column_count {
            let value: SqlValue = row.get(index).map_err(|error| error.to_string())?;
            cells.push(sql_to_json(value));
        }
        output.push(cells);
    }
    Ok(DbResponse { rows: output })
}

#[tauri::command]
async fn db_execute(db: State<'_, Database>, request: DbRequest) -> Result<DbResponse, String> {
    if request.sql.trim().is_empty() {
        return Err("A SQL statement is required.".into());
    }
    let conn = db.conn.lock().map_err(|_| "The database lock was poisoned.".to_string())?;
    execute_sql(&conn, &request.sql, &request.params)
}

/* Compatibility helper: some callers send the fields as top-level arguments. */
#[tauri::command]
async fn db_query(
    db: State<'_, Database>,
    sql: String,
    params: Option<Vec<Value>>,
) -> Result<DbResponse, String> {
    let conn = db.conn.lock().map_err(|_| "The database lock was poisoned.".to_string())?;
    execute_sql(&conn, &sql, &params.unwrap_or_default())
}

/* -------------------------------------------------------------------------- */
/*                                 Passwords                                  */
/* -------------------------------------------------------------------------- */

#[tauri::command]
fn hash_password(password: String) -> Result<String, String> {
    let mut salt_bytes = [0u8; 16];
    rand::thread_rng().fill_bytes(&mut salt_bytes);
    let salt = SaltString::encode_b64(&salt_bytes).map_err(|error| error.to_string())?;
    Argon2::default()
        .hash_password(password.as_bytes(), &salt)
        .map(|hash| hash.to_string())
        .map_err(|error| error.to_string())
}

#[tauri::command]
fn verify_password(password: String, hash: String) -> Result<bool, String> {
    let parsed = match PasswordHash::new(&hash) {
        Ok(parsed) => parsed,
        Err(_) => return Ok(false),
    };
    Ok(Argon2::default()
        .verify_password(password.as_bytes(), &parsed)
        .is_ok())
}

/* -------------------------------------------------------------------------- */
/*                                  Backups                                   */
/* -------------------------------------------------------------------------- */

fn now_ms() -> u128 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_millis())
        .unwrap_or(0)
}

fn file_stamp() -> String {
    // Local time is not required; a sortable UTC stamp is enough and avoids a
    // timezone dependency. Milliseconds keep two backups in the same second
    // from colliding.
    let millis = now_ms();
    let seconds = millis / 1000;
    let days = seconds / 86_400;
    let time = seconds % 86_400;
    format!(
        "{:05}-{:02}{:02}{:02}{:03}",
        days,
        time / 3600,
        (time % 3600) / 60,
        time % 60,
        millis % 1000
    )
}

fn vacuum_into(app: &AppHandle, destination: &Path) -> Result<(), String> {
    let database = app.state::<Database>();
    let conn = database
        .conn
        .lock()
        .map_err(|_| "The database lock was poisoned.".to_string())?;
    let temporary = destination.with_extension("partial");
    let _ = fs::remove_file(&temporary);
    let quoted = temporary.to_string_lossy().replace('\'', "''");
    conn.execute_batch(&format!("VACUUM INTO '{}';", quoted))
        .map_err(|error| error.to_string())?;
    drop(conn);
    fs::rename(&temporary, destination).map_err(|error| error.to_string())?;
    Ok(())
}

fn rotate_auto_backups(dir: &Path) {
    let mut backups = fs::read_dir(dir)
        .map(|entries| {
            entries
                .filter_map(|entry| entry.ok())
                .map(|entry| entry.path())
                .filter(|path| {
                    path.file_name()
                        .and_then(|name| name.to_str())
                        .map(|name| name.starts_with(AUTO_BACKUP_PREFIX) && name.ends_with(".db"))
                        .unwrap_or(false)
                })
                .collect::<Vec<PathBuf>>()
        })
        .unwrap_or_default();
    backups.sort();
    while backups.len() > MAX_AUTO_BACKUPS {
        let oldest = backups.remove(0);
        // Rotation only removes backups this application created automatically.
        let _ = fs::remove_file(oldest);
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct BackupEntry {
    path: String,
    name: String,
    bytes: u64,
    created_at: u128,
    automatic: bool,
}

fn describe(path: &Path) -> Option<BackupEntry> {
    let metadata = fs::metadata(path).ok()?;
    let name = path.file_name()?.to_string_lossy().to_string();
    Some(BackupEntry {
        path: path.to_string_lossy().to_string(),
        automatic: name.starts_with(AUTO_BACKUP_PREFIX),
        created_at: metadata
            .modified()
            .ok()
            .and_then(|time| time.duration_since(UNIX_EPOCH).ok())
            .map(|duration| duration.as_millis())
            .unwrap_or(0),
        bytes: metadata.len(),
        name,
    })
}

#[tauri::command]
fn backup_now(app: AppHandle, reason: Option<String>) -> Result<BackupEntry, String> {
    let dir = backups_directory(&app);
    let automatic = matches!(reason.as_deref(), Some("auto") | Some("match") | Some("periodic"));
    let prefix = if automatic { AUTO_BACKUP_PREFIX } else { BACKUP_PREFIX };
    let destination = dir.join(format!("{}{}.db", prefix, file_stamp()));
    vacuum_into(&app, &destination)?;
    if automatic {
        rotate_auto_backups(&dir);
    }
    describe(&destination).ok_or_else(|| "The backup file could not be read back.".to_string())
}

#[tauri::command]
fn auto_backup(app: AppHandle) -> Result<Option<BackupEntry>, String> {
    let dir = backups_directory(&app);
    let newest = fs::read_dir(&dir)
        .map(|entries| {
            entries
                .filter_map(|entry| entry.ok())
                .map(|entry| entry.path())
                .filter(|path| {
                    path.file_name()
                        .and_then(|name| name.to_str())
                        .map(|name| name.starts_with(AUTO_BACKUP_PREFIX))
                        .unwrap_or(false)
                })
                .filter_map(|path| {
                    fs::metadata(&path)
                        .and_then(|metadata| metadata.modified())
                        .ok()
                        .map(|modified| (modified, path))
                })
                .max_by_key(|(modified, _)| *modified)
        })
        .ok()
        .flatten();

    if let Some((modified, _)) = newest {
        let age = SystemTime::now()
            .duration_since(modified)
            .map(|duration| duration.as_millis())
            .unwrap_or(u128::MAX);
        if age < AUTO_BACKUP_INTERVAL_MS {
            return Ok(None);
        }
    }
    backup_now(app, Some("auto".into())).map(Some)
}

#[tauri::command]
fn list_backups(app: AppHandle) -> Result<Vec<BackupEntry>, String> {
    let dir = backups_directory(&app);
    let mut entries = fs::read_dir(dir)
        .map_err(|error| error.to_string())?
        .filter_map(|entry| entry.ok())
        .map(|entry| entry.path())
        .filter(|path| path.extension().and_then(|value| value.to_str()) == Some("db"))
        .filter_map(|path| describe(&path))
        .collect::<Vec<_>>();
    entries.sort_by(|left, right| right.created_at.cmp(&left.created_at));
    Ok(entries)
}

fn verify_database_file(path: &Path) -> Result<(), String> {
    let conn = Connection::open(path).map_err(|error| error.to_string())?;
    let result: String = conn
        .query_row("PRAGMA integrity_check", [], |row| row.get(0))
        .map_err(|error| error.to_string())?;
    if result != "ok" {
        return Err(format!("The selected file is not a healthy SQLite database: {}", result));
    }
    let tables: i64 = conn
        .query_row(
            "SELECT count(*) FROM sqlite_master WHERE type = 'table' AND name = 'cricket_users'",
            [],
            |row| row.get(0),
        )
        .map_err(|error| error.to_string())?;
    if tables == 0 {
        return Err("The selected file is not a CREASE database.".into());
    }
    Ok(())
}

fn replace_database(app: &AppHandle, source: &Path) -> Result<(), String> {
    verify_database_file(source)?;

    // Never overwrite the live database without a safety copy first.
    let safety = backups_directory(app).join(format!("{}{}-pre-restore.db", BACKUP_PREFIX, file_stamp()));
    vacuum_into(app, &safety)?;

    let database = app.state::<Database>();
    let mut guard = database
        .conn
        .lock()
        .map_err(|_| "The database lock was poisoned.".to_string())?;
    let target = database.path.clone();

    // Close the live connection while the file is swapped, then reopen it.
    let placeholder = Connection::open_in_memory().map_err(|error| error.to_string())?;
    let previous = std::mem::replace(&mut *guard, placeholder);
    drop(previous);

    let result = (|| -> Result<(), String> {
        fs::copy(source, &target).map_err(|error| error.to_string())?;
        for suffix in ["-wal", "-shm"] {
            let sidecar = PathBuf::from(format!("{}{}", target.to_string_lossy(), suffix));
            let _ = fs::remove_file(sidecar);
        }
        Ok(())
    })();

    let reopened = open_connection(&target);
    match reopened {
        Ok(conn) => {
            *guard = conn;
            result
        }
        Err(error) => Err(result.err().unwrap_or(error)),
    }
}

#[tauri::command]
fn restore_backup(app: AppHandle, path: String) -> Result<(), String> {
    replace_database(&app, Path::new(&path))
}

#[tauri::command]
fn import_database(app: AppHandle, path: String) -> Result<(), String> {
    replace_database(&app, Path::new(&path))
}

#[tauri::command]
fn export_database(app: AppHandle, destination: String) -> Result<BackupEntry, String> {
    let target = PathBuf::from(&destination);
    if target.exists() {
        return Err("A file already exists at that location. Choose another name.".into());
    }
    vacuum_into(&app, &target)?;
    describe(&target).ok_or_else(|| "The export could not be read back.".to_string())
}

/* -------------------------------------------------------------------------- */
/*                            JSON export / import                            */
/* -------------------------------------------------------------------------- */

/// Tables that carry a direct `match_id`, exported for a single match.
const MATCH_TABLES: &[&str] = &[
    "cricket_match_teams",
    "cricket_match_players",
    "cricket_innings",
    "cricket_deliveries",
    "cricket_match_events",
    "cricket_audit_logs",
    "cricket_match_permissions",
];

/// Tables owned by an account. Matches are resolved separately.
const ACCOUNT_TABLES: &[&str] = &["cricket_teams", "cricket_players"];

fn dump_rows(
    conn: &Connection,
    table: &str,
    filter_column: Option<&str>,
    filter_value: Option<&str>,
) -> Result<Vec<Value>, String> {
    let sql = match (filter_column, filter_value) {
        (Some(column), _) => format!("SELECT * FROM {} WHERE {} = ?1", table, column),
        _ => format!("SELECT * FROM {}", table),
    };
    let mut statement = conn.prepare(&sql).map_err(|error| error.to_string())?;
    let columns = statement
        .column_names()
        .iter()
        .map(|name| name.to_string())
        .collect::<Vec<_>>();

    let mut rows_out = Vec::new();
    let mut push_row = |row: &rusqlite::Row| -> rusqlite::Result<()> {
        let mut object = Map::new();
        for (index, name) in columns.iter().enumerate() {
            let value: SqlValue = row.get(index)?;
            object.insert(name.clone(), sql_to_json(value));
        }
        rows_out.push(Value::Object(object));
        Ok(())
    };

    match (filter_column, filter_value) {
        (Some(_), Some(value)) => {
            let mut rows = statement
                .query([value])
                .map_err(|error| error.to_string())?;
            while let Some(row) = rows.next().map_err(|error| error.to_string())? {
                push_row(row).map_err(|error| error.to_string())?;
            }
        }
        _ => {
            let mut rows = statement.query([]).map_err(|error| error.to_string())?;
            while let Some(row) = rows.next().map_err(|error| error.to_string())? {
                push_row(row).map_err(|error| error.to_string())?;
            }
        }
    }
    Ok(rows_out)
}

fn write_json(destination: &Path, value: &Value) -> Result<(), String> {
    if destination.exists() {
        return Err("A file already exists at that location. Choose another name.".into());
    }
    let text = serde_json::to_string_pretty(value).map_err(|error| error.to_string())?;
    fs::write(destination, text).map_err(|error| error.to_string())
}

#[tauri::command]
fn export_match(app: AppHandle, match_id: String, destination: String) -> Result<(), String> {
    let database = app.state::<Database>();
    let conn = database.conn.lock().map_err(|_| "Database lock poisoned.".to_string())?;
    let mut tables = BTreeMap::new();
    tables.insert(
        "cricket_matches".to_string(),
        dump_rows(&conn, "cricket_matches", Some("id"), Some(&match_id))?,
    );
    for table in MATCH_TABLES {
        tables.insert(
            table.to_string(),
            dump_rows(&conn, table, Some("match_id"), Some(&match_id))?,
        );
    }
    let payload = json!({
        "kind": "match",
        "version": 1,
        "exportedAt": now_ms(),
        "id": match_id,
        "tables": tables,
    });
    write_json(Path::new(&destination), &payload)
}

#[tauri::command]
fn export_account(app: AppHandle, user_id: String, destination: String) -> Result<(), String> {
    let database = app.state::<Database>();
    let conn = database.conn.lock().map_err(|_| "Database lock poisoned.".to_string())?;
    let mut tables = BTreeMap::new();

    let users = dump_rows(&conn, "cricket_users", Some("id"), Some(&user_id))?;
    tables.insert("cricket_users".to_string(), users);
    for table in ACCOUNT_TABLES {
        tables.insert(
            table.to_string(),
            dump_rows(&conn, table, Some("created_by"), Some(&user_id))?,
        );
    }
    tables.insert(
        "cricket_matches".to_string(),
        dump_rows(&conn, "cricket_matches", Some("created_by"), Some(&user_id))?,
    );

    // Collect the child rows of each match belonging to this account.
    let match_ids: Vec<String> = tables
        .get("cricket_matches")
        .and_then(|rows| rows.as_array())
        .map(|rows| {
            rows.iter()
                .filter_map(|row| row.get("id").and_then(|value| value.as_str()).map(str::to_string))
                .collect()
        })
        .unwrap_or_default();

    for table in MATCH_TABLES {
        let mut collected = Vec::new();
        for match_id in &match_ids {
            collected.extend(dump_rows(&conn, table, Some("match_id"), Some(match_id))?);
        }
        tables.insert(table.to_string(), collected);
    }

    let payload = json!({
        "kind": "account",
        "version": 1,
        "exportedAt": now_ms(),
        "id": user_id,
        "tables": tables,
    });
    write_json(Path::new(&destination), &payload)
}

/// Insert an exported JSON payload. Rows are inserted with `INSERT OR REPLACE`
/// in dependency order; the whole import runs in one transaction.
#[tauri::command]
fn import_json(app: AppHandle, path: String) -> Result<usize, String> {
    let text = fs::read_to_string(&path).map_err(|error| error.to_string())?;
    let payload: Value = serde_json::from_str(&text).map_err(|error| error.to_string())?;
    let tables = payload
        .get("tables")
        .and_then(|value| value.as_object())
        .ok_or_else(|| "The JSON file does not contain exported tables.".to_string())?;

    let order = [
        "cricket_users",
        "cricket_sessions",
        "cricket_teams",
        "cricket_players",
        "cricket_matches",
        "cricket_match_teams",
        "cricket_match_players",
        "cricket_innings",
        "cricket_deliveries",
        "cricket_match_events",
        "cricket_audit_logs",
        "cricket_match_permissions",
    ];

    let database = app.state::<Database>();
    let mut conn = database.conn.lock().map_err(|_| "Database lock poisoned.".to_string())?;
    let transaction = conn.transaction().map_err(|error| error.to_string())?;
    let mut inserted = 0usize;

    for table in order {
        let Some(rows) = tables.get(table).and_then(|value| value.as_array()) else {
            continue;
        };
        // Only columns that actually exist in this table may appear in SQL.
        // This rejects stray keys from old exports and prevents identifier
        // injection from a crafted JSON file.
        let allowed = {
            let mut statement = transaction
                .prepare(&format!("PRAGMA table_info(\"{}\")", table))
                .map_err(|error| error.to_string())?;
            let mut names = Vec::new();
            let mut result = statement.query([]).map_err(|error| error.to_string())?;
            while let Some(row) = result.next().map_err(|error| error.to_string())? {
                let name: String = row.get(1).map_err(|error| error.to_string())?;
                names.push(name);
            }
            names
        };
        if allowed.is_empty() {
            continue;
        }
        for row in rows {
            let Some(object) = row.as_object() else { continue };
            let columns = allowed
                .iter()
                .filter(|column| object.contains_key(column.as_str()))
                .cloned()
                .collect::<Vec<_>>();
            if columns.is_empty() {
                continue;
            }
            // Imported accounts keep their password hash. A plain-text password
            // field is deliberately ignored because it is not a column.
            let column_sql = columns
                .iter()
                .map(|column| format!("\"{}\"", column.replace('"', "\"\"")))
                .collect::<Vec<_>>()
                .join(", ");
            let placeholders = (1..=columns.len())
                .map(|index| format!("?{}", index))
                .collect::<Vec<_>>()
                .join(", ");
            let sql = format!(
                "INSERT OR REPLACE INTO \"{}\" ({}) VALUES ({})",
                table,
                column_sql,
                placeholders
            );
            let values = columns
                .iter()
                .map(|column| json_to_sql(&object[column.as_str()]))
                .collect::<Vec<_>>();
            let refs = values.iter().collect::<Vec<_>>();
            transaction
                .execute(&sql, refs.as_slice())
                .map_err(|error| format!("{}: {}", table, error))?;
            inserted += 1;
        }
    }

    transaction.commit().map_err(|error| error.to_string())?;
    Ok(inserted)
}

/* -------------------------------------------------------------------------- */
/*                                   Setup                                    */
/* -------------------------------------------------------------------------- */

#[tauri::command]
fn storage_info(app: AppHandle) -> Result<Value, String> {
    let database = database_path(&app);
    let backups = backups_directory(&app);
    let bytes = fs::metadata(&database).map(|metadata| metadata.len()).unwrap_or(0);
    Ok(json!({
        "database": database.to_string_lossy(),
        "backups": backups.to_string_lossy(),
        "bytes": bytes,
        "native": true,
    }))
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            let path = database_path(app.handle());
            let conn = open_connection(&path)
                .map_err(|error| format!("Could not open {}: {}", path.display(), error))?;
            app.manage(Database {
                conn: Mutex::new(conn),
                path,
            });
            let _ = backups_directory(app.handle());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            db_execute,
            db_query,
            hash_password,
            verify_password,
            backup_now,
            auto_backup,
            list_backups,
            restore_backup,
            import_database,
            export_database,
            export_match,
            export_account,
            import_json,
            storage_info,
        ])
        .run(tauri::generate_context!())
        .expect("error while running CREASE");
}
