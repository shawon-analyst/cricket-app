/**
 * Cloud API router.
 *
 * This is the single entry point used by the Vercel function and by the local
 * test server. It exposes:
 *
 *   POST /api/auth/register|login|logout|password
 *   GET  /api/auth/me
 *   DELETE /api/auth/account
 *   GET  /api/cloud/dashboard
 *   GET  /api/cloud/matches
 *   GET  /api/cloud/matches/:id
 *   GET  /api/cloud/public/matches/:code
 *   GET  /api/public/matches/:code        (compatibility alias)
 *   GET  /api/sync/pull
 *   POST /api/sync/push
 */
import { describeCloudDatabase, getCloudConfig } from "./config";
import { pingCloudDatabase } from "./db";
import {
  changePassword,
  deleteAccount,
  login,
  logout,
  me,
  register,
  requireSessionUser,
} from "./auth";
import {
  CloudError,
  assertAllowedOrigin,
  corsHeaders,
  handleCloud,
  json,
  readJson,
  withCors,
} from "./http";
import {
  listOwnMatches,
  loadOwnMatchState,
  loadPublicMatchState,
  ownDashboard,
} from "./match-read";
import { exportSnapshot, mergeSnapshot } from "./sync";

function methodNotAllowed(method: string): never {
  throw new CloudError(405, `Method ${method} is not supported here.`);
}

async function route(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname.replace(/^\/api\/?/, "").replace(/\/+$/, "");
  const segments = path.split("/").filter(Boolean);
  const method = request.method.toUpperCase();

  if (path === "health" || path === "") {
    if (method !== "GET") methodNotAllowed(method);
    await pingCloudDatabase();
    return json({
      ok: true,
      service: "crease-cloud",
      database: describeCloudDatabase(),
      time: Date.now(),
    });
  }

  if (segments[0] === "auth") {
    if (segments[1] === "register" && method === "POST") {
      assertAllowedOrigin(request);
      return register(request);
    }
    if (segments[1] === "login" && method === "POST") {
      assertAllowedOrigin(request);
      return login(request);
    }
    if (segments[1] === "logout" && method === "POST") {
      assertAllowedOrigin(request);
      return logout(request);
    }
    if (segments[1] === "me" && method === "GET") {
      return me(request);
    }
    if (segments[1] === "password" && method === "POST") {
      assertAllowedOrigin(request);
      return changePassword(request);
    }
    if (segments[1] === "account" && method === "DELETE") {
      assertAllowedOrigin(request);
      return deleteAccount(request);
    }
    methodNotAllowed(method);
  }

  if (segments[0] === "sync") {
    const user = await requireSessionUser(request);
    if (segments[1] === "pull" && method === "GET") {
      return json({ snapshot: await exportSnapshot(user.id) });
    }
    if (segments[1] === "push" && method === "POST") {
      assertAllowedOrigin(request);
      const body = (await readJson(request)) as { snapshot?: unknown };
      const snapshot = body.snapshot ?? body;
      const result = await mergeSnapshot(user.id, snapshot);
      return json(result);
    }
    methodNotAllowed(method);
  }

  if (segments[0] === "cloud") {
    const user = await requireSessionUser(request);

    if (segments[1] === "dashboard" && method === "GET") {
      return json(await ownDashboard(user));
    }
    if (segments[1] === "matches" && segments.length === 2 && method === "GET") {
      return json({ matches: await listOwnMatches(user) });
    }
    if (segments[1] === "matches" && segments[2] && method === "GET") {
      const state = await loadOwnMatchState(user, decodeURIComponent(segments[2]));
      if (!state) throw new CloudError(404, "Match not found.");
      return json({ state });
    }
    if (
      segments[1] === "public" &&
      segments[2] === "matches" &&
      segments[3] &&
      method === "GET"
    ) {
      const state = await loadPublicMatchState(decodeURIComponent(segments[3]));
      if (!state) throw new CloudError(404, "Match not found.");
      return json({ state });
    }
    methodNotAllowed(method);
  }

  if (
    segments[0] === "public" &&
    segments[1] === "matches" &&
    segments[2] &&
    method === "GET"
  ) {
    const state = await loadPublicMatchState(decodeURIComponent(segments[2]));
    if (!state) throw new CloudError(404, "Match not found.");
    return json({ state });
  }

  throw new CloudError(404, `No cloud handler for /api/${path}.`);
}

export async function handleCloudRequest(request: Request): Promise<Response> {
  const config = getCloudConfig();

  if (request.method.toUpperCase() === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: {
        ...corsHeaders(request),
        "cache-control": "no-store",
      },
    });
  }

  const response = await handleCloud(() => route(request));
  const withOrigin = withCors(response, request);
  withOrigin.headers.set(
    "x-crease-cloud",
    config.mode === "turso" ? "turso" : "local",
  );
  return withOrigin;
}
