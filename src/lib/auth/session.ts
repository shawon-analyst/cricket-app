import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { and, eq, gt } from "drizzle-orm";
import { db } from "@/lib/db";
import {
  asDatabaseUnavailableError,
  isDatabaseConnectivityError,
} from "@/lib/db/errors";
import { sessions, users } from "@/lib/db/schema";
import { ApiError } from "@/lib/api";
import { createSessionToken, hashToken } from "./password";

export const SESSION_COOKIE = "cricket_session";
export const CONNECTION_ERROR_PATH = "/connection-error";
const SESSION_DAYS = 7;

export type SessionUser = {
  id: string;
  email: string;
  name: string;
  role: "admin" | "scorer";
};

export async function createSession(userId: string): Promise<void> {
  const { token, tokenHash } = createSessionToken();
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000);
  await db.insert(sessions).values({ userId, tokenHash, expiresAt });
  const store = await cookies();
  store.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: expiresAt,
  });
}

export async function destroySession(): Promise<void> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (token) {
    try {
      await db.delete(sessions).where(eq(sessions.tokenHash, hashToken(token)));
    } catch (error) {
      // An explicit sign-out should still clear the browser cookie during an
      // outage. The database row is left untouched and can expire normally.
      if (!isDatabaseConnectivityError(error)) throw error;
    }
  }
  store.delete(SESSION_COOKIE);
}

export async function getCurrentUser(): Promise<SessionUser | null> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (!token) return null;

  let rows;
  try {
    rows = await db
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
  } catch (error) {
    if (isDatabaseConnectivityError(error)) {
      throw asDatabaseUnavailableError(error);
    }
    // A real SQL/auth-layer error is not an outage. Let it surface.
    throw error;
  }

  const user = rows[0];
  if (!user || !user.isActive) return null;
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
  };
}

/**
 * Page-safe session lookup. A database outage sends the browser to the
 * connectivity screen instead of being mistaken for a signed-out user. The
 * session cookie is never cleared here.
 */
export async function getCurrentUserForPage(): Promise<SessionUser | null> {
  try {
    return await getCurrentUser();
  } catch (error) {
    if (isDatabaseConnectivityError(error)) {
      redirect(CONNECTION_ERROR_PATH);
    }
    throw error;
  }
}

export async function requirePageUser(): Promise<SessionUser> {
  const user = await getCurrentUserForPage();
  if (!user) redirect("/login");
  return user;
}

export async function requireApiUser(): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) throw new ApiError(401, "Sign in to continue.");
  return user;
}
