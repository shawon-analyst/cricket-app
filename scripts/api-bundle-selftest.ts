/**
 * Smoke test for the bundled Vercel function.
 *
 * Vercel executes `api/[...path].mjs`, not the TypeScript sources. This test
 * imports that exact bundle, serves it over a real HTTP socket against a
 * temporary libSQL file, and exercises registration, login and the cookie
 * session. It catches bundling/ESM-resolution regressions before deploy.
 *
 * Usage:
 *   npm run api:selftest
 */
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

import { createClient } from "@libsql/client";

import { runCloudMigrations } from "../server/migrate";

const dir = mkdtempSync(path.join(tmpdir(), "crease-api-bundle-"));
const dbPath = path.join(dir, "bundle.db").replace(/\\/g, "/");

process.env.TURSO_DATABASE_URL = `file:${dbPath}`;
process.env.TURSO_AUTH_TOKEN = "";
process.env.CLOUD_AUTO_MIGRATE = "false";
process.env.CLOUD_ALLOWED_ORIGINS = "*";

async function main() {
  const client = createClient({
    url: process.env.TURSO_DATABASE_URL!,
    intMode: "number",
  });
  try {
    await runCloudMigrations(client);
  } finally {
    client.close();
  }

  // Imported after the environment is set so config resolution matches Vercel.
  // The path is non-literal so `tsc` does not require the generated bundle.
  const bundleUrl = pathToFileURL(path.resolve("api", "index.mjs")).href;
  const { default: handler } = (await import(bundleUrl)) as {
    default: (
      request: import("node:http").IncomingMessage,
      response: import("node:http").ServerResponse,
    ) => Promise<void>;
  };

  const server = createServer((request, response) => {
    void handler(request, response);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const base = `http://127.0.0.1:${address.port}`;

  try {
    const health = await fetch(`${base}/api/health`);
    assert.equal(health.status, 200, "health should be 200");
    const healthBody = (await health.json()) as {
      ok?: boolean;
      database?: string;
    };
    assert.equal(healthBody.ok, true);
    assert.match(healthBody.database ?? "", /local libSQL/);
    assert.equal(health.headers.get("x-crease-cloud"), "local");

    // Vercel rewrites `/api/*` to `/api?__path=*`; the adapter must restore it.
    const rewritten = await fetch(`${base}/api?__path=auth/me`);
    assert.equal(rewritten.status, 200, "rewritten path should route");
    const rewrittenBody = (await rewritten.json()) as {
      user?: unknown;
    };
    assert.equal(rewrittenBody.user, null);

    const email = `bundle-${Date.now()}@example.com`;
    const register = await fetch(`${base}/api/auth/register`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: base },
      body: JSON.stringify({
        name: "Bundle Test",
        email,
        password: "correct-horse-battery",
        confirmPassword: "correct-horse-battery",
      }),
    });
    assert.equal(register.status, 201, "registration should be 201");
    const cookie = register.headers.get("set-cookie") ?? "";
    assert.match(cookie, /HttpOnly/);
    assert.match(cookie, /SameSite=Lax/);
    const registered = (await register.json()) as {
      user?: { email?: string };
      token?: string;
    };
    assert.equal(registered.user?.email, email);
    assert.ok(registered.token, "registration should return a bearer token");

    const me = await fetch(`${base}/api/auth/me`, {
      headers: { cookie: cookie.split(";")[0] },
    });
    assert.equal(me.status, 200);
    const meBody = (await me.json()) as { user?: { email?: string } | null };
    assert.equal(meBody.user?.email, email);

    const login = await fetch(`${base}/api/auth/login`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: base },
      body: JSON.stringify({ email, password: "correct-horse-battery" }),
    });
    assert.equal(login.status, 200, "login should be 200");
    const loggedIn = (await login.json()) as { user?: { email?: string } };
    assert.equal(loggedIn.user?.email, email);

    const duplicate = await fetch(`${base}/api/auth/register`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: base },
      body: JSON.stringify({
        name: "Bundle Test",
        email,
        password: "correct-horse-battery",
        confirmPassword: "correct-horse-battery",
      }),
    });
    assert.equal(duplicate.status, 409, "duplicate email should be 409");

    console.log("API bundle self-test passed (health, register, me, login, duplicate).");
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    try {
      rmSync(dir, { recursive: true, force: true });
    } catch {
      // Windows can briefly hold the WAL file.
    }
  }
}

main().catch((error) => {
  console.error("API bundle self-test failed:", error);
  process.exit(1);
});
