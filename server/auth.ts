/**
 * Cloud identity: registration, sign-in, bearer/cookie sessions and account
 * changes. Every session is a random 256-bit token stored only as a SHA-256
 * hash, so a database leak cannot be replayed as a login.
 */
import { and, eq, gt } from "drizzle-orm";

import { loginSchema, registerSchema } from "../src/lib/validations/schemas";
import { users, sessions } from "../src/lib/db/schema";
import { cloudDb } from "./db";
import { getCloudConfig } from "./config";
import {
  CloudError,
  bearerToken,
  clientIp,
  getCookie,
  json,
  readJson,
  sessionCookie,
  clearedSessionCookie,
} from "./http";
import {
  createSessionToken,
  hashPassword,
  hashToken,
  needsRehash,
  verifyPassword,
} from "./password";

export type CloudUser = {
  id: string;
  email: string;
  name: string;
  role: "admin" | "scorer";
};

export type SessionRecord = {
  user: CloudUser;
  token: string;
  expiresAt: Date;
};

const attempts = new Map<string, { count: number; resetAt: number }>();

function attemptKey(request: Request, email: string): string {
  return `${clientIp(request)}:${email.toLowerCase()}`;
}

function guard(key: string): void {
  const now = Date.now();
  const entry = attempts.get(key);
  if (!entry || entry.resetAt < now) {
    attempts.set(key, { count: 0, resetAt: now + 10 * 60 * 1000 });
    return;
  }
  if (entry.count >= 8) {
    throw new CloudError(429, "Too many sign-in attempts. Try again later.");
  }
}

function recordFailure(key: string): void {
  const entry = attempts.get(key);
  if (entry) entry.count += 1;
}

export function publicUser(row: {
  id: string;
  email: string;
  name: string;
  role: "admin" | "scorer";
}): CloudUser {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    role: row.role,
  };
}

export async function createSession(userId: string): Promise<{
  token: string;
  expiresAt: Date;
}> {
  const { token, tokenHash } = createSessionToken();
  const config = getCloudConfig();
  const expiresAt = new Date(
    Date.now() + config.sessionDays * 24 * 60 * 60 * 1000,
  );
  await cloudDb.insert(sessions).values({ userId, tokenHash, expiresAt });
  return { token, expiresAt };
}

export async function destroySession(request: Request): Promise<void> {
  const token =
    bearerToken(request) ??
    getCookie(request, getCloudConfig().cookieName) ??
    null;
  if (!token) return;
  try {
    await cloudDb.delete(sessions).where(eq(sessions.tokenHash, hashToken(token)));
  } catch {
    // Signing out must always clear the client token even if the database is
    // briefly unavailable. The session row expires on its own.
  }
}

export async function getSessionUser(request: Request): Promise<CloudUser | null> {
  const token =
    bearerToken(request) ??
    getCookie(request, getCloudConfig().cookieName) ??
    null;
  if (!token) return null;

  const rows = await cloudDb
    .select({
      id: users.id,
      email: users.email,
      name: users.name,
      role: users.role,
      isActive: users.isActive,
    })
    .from(sessions)
    .innerJoin(users, eq(sessions.userId, users.id))
    .where(
      and(
        eq(sessions.tokenHash, hashToken(token)),
        gt(sessions.expiresAt, new Date()),
      ),
    )
    .limit(1);

  const user = rows[0];
  if (!user || !user.isActive) return null;
  return publicUser(user);
}

export async function requireSessionUser(request: Request): Promise<CloudUser> {
  const user = await getSessionUser(request);
  if (!user) throw new CloudError(401, "Sign in to continue.");
  return user;
}

function sessionResponse(
  payload: unknown,
  session: { token: string; expiresAt: Date },
  status = 200,
): Response {
  const config = getCloudConfig();
  const response = json(payload, status);
  response.headers.append(
    "set-cookie",
    sessionCookie(
      config.cookieName,
      session.token,
      session.expiresAt,
      config.cookieSecure,
    ),
  );
  return response;
}

export async function register(request: Request): Promise<Response> {
  const body = registerSchema.parse(await readJson(request));
  const email = body.email.trim().toLowerCase();
  const name = body.name.trim();

  const existing = await cloudDb
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, email))
    .limit(1);
  if (existing[0]) {
    throw new CloudError(409, "An account with that email already exists.");
  }

  let created;
  try {
    [created] = await cloudDb
      .insert(users)
      .values({
        email,
        name,
        passwordHash: await hashPassword(body.password),
        role: "scorer",
      })
      .returning();
  } catch (error) {
    if (error instanceof Error && /unique/i.test(error.message)) {
      throw new CloudError(409, "An account with that email already exists.");
    }
    throw error;
  }

  if (!created) throw new CloudError(500, "Could not create the account.");
  const session = await createSession(created.id);
  return sessionResponse(
    {
      user: publicUser(created),
      token: session.token,
      expiresAt: session.expiresAt.toISOString(),
    },
    session,
    201,
  );
}

export async function login(request: Request): Promise<Response> {
  const body = loginSchema.parse(await readJson(request));
  const email = body.email.trim().toLowerCase();
  const key = attemptKey(request, email);
  guard(key);

  const rows = await cloudDb
    .select()
    .from(users)
    .where(eq(users.email, email))
    .limit(1);
  const user = rows[0];
  if (
    !user ||
    !user.isActive ||
    !(await verifyPassword(body.password, user.passwordHash))
  ) {
    recordFailure(key);
    throw new CloudError(401, "Invalid email or password.");
  }
  attempts.delete(key);

  if (needsRehash(user.passwordHash)) {
    try {
      await cloudDb
        .update(users)
        .set({ passwordHash: await hashPassword(body.password) })
        .where(eq(users.id, user.id));
    } catch {
      // Sign-in still succeeds; the next login can retry the upgrade.
    }
  }

  const session = await createSession(user.id);
  return sessionResponse(
    {
      user: publicUser(user),
      token: session.token,
      expiresAt: session.expiresAt.toISOString(),
    },
    session,
  );
}

export async function logout(request: Request): Promise<Response> {
  await destroySession(request);
  const config = getCloudConfig();
  const response = json({ success: true });
  response.headers.append(
    "set-cookie",
    clearedSessionCookie(config.cookieName, config.cookieSecure),
  );
  return response;
}

export async function me(request: Request): Promise<Response> {
  const user = await getSessionUser(request);
  return json({ user });
}

export async function changePassword(request: Request): Promise<Response> {
  const user = await requireSessionUser(request);
  const body = (await readJson(request)) as {
    currentPassword?: unknown;
    newPassword?: unknown;
  };
  const currentPassword =
    typeof body.currentPassword === "string" ? body.currentPassword : "";
  const newPassword =
    typeof body.newPassword === "string" ? body.newPassword : "";
  if (!currentPassword) {
    throw new CloudError(400, "Enter your current password.");
  }
  if (newPassword.length < 8 || newPassword.length > 200) {
    throw new CloudError(400, "Use a password between 8 and 200 characters.");
  }

  const rows = await cloudDb
    .select({ passwordHash: users.passwordHash })
    .from(users)
    .where(eq(users.id, user.id))
    .limit(1);
  const row = rows[0];
  if (!row) throw new CloudError(404, "Account not found.");
  if (!(await verifyPassword(currentPassword, row.passwordHash))) {
    throw new CloudError(400, "Your current password is not correct.");
  }
  if (currentPassword === newPassword) {
    throw new CloudError(400, "Choose a password you have not used here before.");
  }

  await cloudDb
    .update(users)
    .set({ passwordHash: await hashPassword(newPassword) })
    .where(eq(users.id, user.id));
  await cloudDb.delete(sessions).where(eq(sessions.userId, user.id));

  const session = await createSession(user.id);
  return sessionResponse(
    { changed: true, token: session.token, user },
    session,
  );
}

export async function deleteAccount(request: Request): Promise<Response> {
  const user = await requireSessionUser(request);
  const body = (await readJson(request)) as {
    password?: unknown;
    confirmation?: unknown;
  };
  const password = typeof body.password === "string" ? body.password : "";
  const confirmation =
    typeof body.confirmation === "string" ? body.confirmation : "";
  if (confirmation.trim().toUpperCase() !== "DELETE") {
    throw new CloudError(400, "Type DELETE to confirm account deletion.");
  }

  const rows = await cloudDb
    .select({ passwordHash: users.passwordHash })
    .from(users)
    .where(eq(users.id, user.id))
    .limit(1);
  const row = rows[0];
  if (!row) throw new CloudError(404, "Account not found.");
  if (!(await verifyPassword(password, row.passwordHash))) {
    throw new CloudError(400, "Your password is not correct.");
  }

  const { matches, players, teams } = await import("../src/lib/db/schema");
  await cloudDb.transaction(async (tx) => {
    await tx.delete(matches).where(eq(matches.createdBy, user.id));
    await tx.delete(players).where(eq(players.createdBy, user.id));
    await tx.delete(teams).where(eq(teams.createdBy, user.id));
    await tx.delete(sessions).where(eq(sessions.userId, user.id));
    await tx.delete(users).where(eq(users.id, user.id));
  });

  const config = getCloudConfig();
  const response = json({ deleted: true });
  response.headers.append(
    "set-cookie",
    clearedSessionCookie(config.cookieName, config.cookieSecure),
  );
  return response;
}
