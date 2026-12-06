/**
 * End-to-end smoke test for the public web app + cloud API.
 *
 * This builds the real `web.html` bundle in web mode, serves `dist/` and the
 * real cloud router from one origin (exactly like Vercel does), and drives a
 * headless Chromium through registration, private history, cross-account
 * isolation and re-login.
 *
 * Usage:
 *   npm run web:selftest
 *
 * No network or production credentials are used. The build is written to
 * `dist-web-selftest/` so it never overwrites a native `dist/`.
 */
import assert from "node:assert/strict";
import { execSync } from "node:child_process";
import { createReadStream, existsSync, mkdtempSync, renameSync, rmSync, statSync } from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { randomUUID } from "node:crypto";
import { tmpdir } from "node:os";
import path from "node:path";

import { chromium, type Browser, type Page } from "@playwright/test";

const root = process.cwd();
const outDir = path.join(root, "dist-web-selftest");
const temp = mkdtempSync(path.join(tmpdir(), "crease-web-"));
const dbPath = path.join(temp, "cloud.db").replace(/\\/g, "/");

process.env.TURSO_DATABASE_URL = `file:${dbPath}`;
process.env.TURSO_AUTH_TOKEN = "";
process.env.CLOUD_AUTO_MIGRATE = "false";

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".json": "application/json; charset=utf-8",
  ".woff2": "font/woff2",
  ".png": "image/png",
  ".ico": "image/x-icon",
};

function readBody(request: IncomingMessage): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    request.on("data", (chunk: Buffer) => chunks.push(chunk));
    request.on("end", () => resolve(Buffer.concat(chunks)));
    request.on("error", reject);
  });
}

function serveStatic(
  pathname: string,
  response: ServerResponse,
): boolean {
  const candidate = pathname === "/" ? "/web.html" : pathname;
  const file = path.join(outDir, candidate.replace(/^\/+/, ""));
  const resolved = path.resolve(file);
  if (!resolved.startsWith(path.resolve(outDir))) return false;
  if (!existsSync(resolved) || !statSync(resolved).isFile()) return false;
  const ext = path.extname(resolved).toLowerCase();
  response.writeHead(200, {
    "content-type": MIME[ext] ?? "application/octet-stream",
    "cache-control": "no-store",
  });
  createReadStream(resolved).pipe(response);
  return true;
}

async function main() {
  console.log("Building the web bundle in web mode…");
  execSync("npx vite build", {
    cwd: root,
    stdio: "inherit",
    shell: process.platform === "win32" ? "cmd.exe" : "/bin/sh",
    env: {
      ...process.env,
      VITE_APP_MODE: "web",
      VITE_CLOUD_API_URL: "",
    },
  });
  // Vite always writes to `dist`; move it aside so native builds are untouched.
  const dist = path.join(root, "dist");
  rmSync(outDir, { recursive: true, force: true });
  renameSync(dist, outDir);

  const { createClient } = await import("@libsql/client");
  const migrate = await import("../server/migrate");
  const router = await import("../server/router");
  const client = createClient({
    url: process.env.TURSO_DATABASE_URL!,
    intMode: "number",
  });
  const ran = await migrate.runCloudMigrations(client as never);
  console.log(`Schema migrated (${ran.length} steps).`);

  const server = createServer(async (request, response) => {
    const host = request.headers.host ?? "127.0.0.1";
    const url = new URL(request.url ?? "/", `http://${host}`);
    if (url.pathname.startsWith("/api/")) {
      const body = await readBody(request);
      const headers = new Headers();
      const skip = new Set([
        "host",
        "connection",
        "content-length",
        "accept-encoding",
        "transfer-encoding",
      ]);
      for (const [key, value] of Object.entries(request.headers)) {
        if (skip.has(key.toLowerCase())) continue;
        if (Array.isArray(value)) {
          for (const item of value) headers.append(key, item);
        } else if (value !== undefined) {
          headers.set(key, value);
        }
      }
      const fetchRequest = new Request(url, {
        method: request.method,
        headers,
        body: body.length > 0 ? (body as unknown as BodyInit) : undefined,
      });
      try {
        const result = await router.handleCloudRequest(fetchRequest);
        const outHeaders: Record<string, string> = {};
        result.headers.forEach((value, key) => {
          if (key.toLowerCase() !== "set-cookie") outHeaders[key] = value;
        });
        const cookies =
          typeof result.headers.getSetCookie === "function"
            ? result.headers.getSetCookie()
            : [];
        if (cookies.length > 0) outHeaders["set-cookie"] = cookies as never;
        response.writeHead(result.status, outHeaders);
        response.end(Buffer.from(await result.arrayBuffer()));
      } catch (error) {
        response.writeHead(500, { "content-type": "application/json" });
        response.end(JSON.stringify({ error: String(error) }));
      }
      return;
    }
    if (serveStatic(url.pathname, response)) return;
    // SPA fallback, matching the Vercel rewrite.
    if (serveStatic("/web.html", response)) return;
    response.writeHead(404);
    response.end("Not found");
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const base = `http://127.0.0.1:${address.port}`;
  process.env.CLOUD_ALLOWED_ORIGINS = base;
  console.log(`Serving the web app at ${base}`);

  let browser: Browser | undefined;
  try {
    browser = await chromium.launch();
    await runChecks(browser, base);
    console.log("\nWeb self-test passed.");
  } finally {
    if (browser) await browser.close().catch(() => undefined);
    await new Promise<void>((resolve) => server.close(() => resolve()));
    try {
      client.close();
    } catch {
      // ignore
    }
    // Windows can briefly hold the libSQL WAL file; cleanup must never mask a
    // real test failure.
    try {
      rmSync(outDir, { recursive: true, force: true });
    } catch {
      // ignore
    }
    try {
      rmSync(temp, { recursive: true, force: true });
    } catch {
      // ignore
    }
  }
}

async function register(
  page: Page,
  name: string,
  email: string,
  password: string,
) {
  await page.goto("/register");
  await page.getByLabel("Full name").fill(name);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByLabel("Confirm password").fill(password);
  await page.getByRole("button", { name: /create account/i }).click();
  await page.waitForURL("**/dashboard", { timeout: 20_000 });
  await page.getByText("Your private history").waitFor();
}

function matchSnapshot(ownerId: string) {
  const now = Date.now();
  const home = {
    id: randomUUID(),
    name: "Web Home XI",
    short_name: "WHX",
    primary_color: "#B8F34A",
    secondary_color: "#111C2E",
    created_by: ownerId,
    created_at: now,
    updated_at: now,
  };
  const away = {
    id: randomUUID(),
    name: "Web Away XI",
    short_name: "WAX",
    primary_color: "#4AC3F3",
    secondary_color: "#111C2E",
    created_by: ownerId,
    created_at: now,
    updated_at: now,
  };
  const match = {
    id: randomUUID(),
    share_code: `WEB${Math.floor(Math.random() * 100000)}`,
    title: "Web smoke match",
    format: "T20",
    match_date: "2026-12-05",
    venue: "Cloud Oval",
    home_team_id: home.id,
    away_team_id: away.id,
    total_innings: 2,
    innings_per_team: 1,
    balls_per_over: 6,
    max_wickets: 10,
    max_days: 1,
    rules: {},
    status: "live",
    created_by: ownerId,
    created_at: now,
    updated_at: now,
  };
  const matchTeams = [home, away].map((team, index) => ({
    id: randomUUID(),
    match_id: match.id,
    team_id: team.id,
    side: index === 0 ? "home" : "away",
    name: team.name,
    short_name: team.short_name,
    primary_color: team.primary_color,
    secondary_color: team.secondary_color,
    created_at: now,
    updated_at: now,
  }));
  return {
    snapshot: {
      kind: "crease-snapshot",
      version: 1,
      serverTime: now,
      userId: ownerId,
      tables: {
        cricket_teams: [home, away],
        cricket_players: [],
        cricket_matches: [match],
        cricket_match_teams: matchTeams,
        cricket_match_players: [],
        cricket_innings: [],
        cricket_deliveries: [],
        cricket_match_events: [],
        cricket_audit_logs: [],
        cricket_match_permissions: [],
      },
    },
    matchId: match.id,
  };
}

async function api(
  base: string,
  pathname: string,
  options: { method?: string; token?: string; body?: unknown } = {},
) {
  const headers: Record<string, string> = {};
  if (options.body !== undefined) headers["content-type"] = "application/json";
  if (options.token) headers.authorization = `Bearer ${options.token}`;
  const response = await fetch(`${base}${pathname}`, {
    method: options.method ?? "GET",
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
  const text = await response.text();
  return { status: response.status, json: text ? JSON.parse(text) : null };
}

async function runChecks(browser: Browser, base: string) {
  const contextA = await browser.newContext({ baseURL: base });
  const pageA = await contextA.newPage();
  const stamp = Date.now();
  await register(pageA, "Web Alpha", `web-alpha-${stamp}@example.com`, "correct-horse-1");
  await pageA.getByText("No matches yet").waitFor();
  console.log("  ✓ registration reaches the private dashboard");
  console.log("  ✓ a new account starts with an empty history");

  // A second account pushes a match through the API.
  const created = await api(base, "/api/auth/register", {
    method: "POST",
    body: {
      name: "Web Bravo",
      email: `web-bravo-${stamp}@example.com`,
      password: "correct-horse-2",
      confirmPassword: "correct-horse-2",
    },
  });
  assert.equal(created.status, 201, JSON.stringify(created.json));
  const bravoToken = created.json.token as string;
  const bravoId = created.json.user.id as string;
  const { snapshot, matchId } = matchSnapshot(bravoId);
  const pushed = await api(base, "/api/sync/push", {
    method: "POST",
    token: bravoToken,
    body: { snapshot },
  });
  assert.equal(pushed.status, 200, JSON.stringify(pushed.json));
  console.log("  ✓ the second account can sync a match");

  // Alpha reloads: still no matches (private history).
  await pageA.reload();
  await pageA.getByText("Your private history").waitFor();
  await pageA.getByText("No matches yet").waitFor();
  console.log("  ✓ a second account's match never appears in Alpha's history");

  // Bravo signs in through the UI and sees the match.
  const contextB = await browser.newContext({ baseURL: base });
  const pageB = await contextB.newPage();
  await pageB.goto("/login");
  await pageB.getByLabel("Email").fill(`web-bravo-${stamp}@example.com`);
  await pageB.getByLabel("Password").fill("correct-horse-2");
  await pageB.getByRole("button", { name: /enter match control/i }).click();
  await pageB.waitForURL("**/dashboard", { timeout: 20_000 });
  await pageB.getByText("Web Home XI").first().waitFor();
  console.log("  ✓ signing in on another device shows the account's own history");

  // Match detail loads from the cloud.
  await pageB.getByText("Web Home XI").first().click();
  await pageB.waitForURL(`**/matches/${matchId}`, { timeout: 20_000 });
  await pageB.getByText("Web Home XI").first().waitFor();
  console.log("  ✓ the match detail page loads from the cloud");

  // Sign out and back in keeps the history.
  await pageB.goto("/dashboard");
  await pageB.getByRole("button", { name: /sign out/i }).click();
  await pageB.waitForURL("**/login", { timeout: 20_000 });
  await pageB.getByLabel("Email").fill(`web-bravo-${stamp}@example.com`);
  await pageB.getByLabel("Password").fill("correct-horse-2");
  await pageB.getByRole("button", { name: /enter match control/i }).click();
  await pageB.waitForURL("**/dashboard", { timeout: 20_000 });
  await pageB.getByText("Web Home XI").first().waitFor();
  console.log("  ✓ signing back in restores the same private history");

  await contextA.close();
  await contextB.close();
}

main().catch((error) => {
  console.error("\nWeb self-test FAILED");
  console.error(error);
  process.exitCode = 1;
});
