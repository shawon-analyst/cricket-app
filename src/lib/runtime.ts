/**
 * Runtime detection shared by the database transport and the cloud client.
 *
 * This module has no imports so it is safe to load from the public web bundle,
 * which must not pull in the database layer.
 */
export function isTauriRuntime(): boolean {
  if (typeof window === "undefined") return false;
  const candidate = window as unknown as {
    __TAURI_INTERNALS__?: unknown;
    __TAURI__?: unknown;
  };
  return Boolean(candidate.__TAURI_INTERNALS__ ?? candidate.__TAURI__);
}
