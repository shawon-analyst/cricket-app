import { and, eq, gt, lt } from "drizzle-orm";

import { ApiError } from "@/lib/api";
import { db } from "@/lib/db";
import { sessions, users } from "@/lib/db/schema";
import { createSessionToken, hashToken } from "./password";

export const SESSION_TOKEN_KEY = "crease.session.token";
export const SESSION_EVENT = "crease:session";
const SESSION_DAYS = 30;

export type SessionUser = {
  id: string;
  email: string;
  name: string;
  role: "admin" | "scorer";
};

function storage(): Storage | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function getSessionToken(): string | null {
  return storage()?.getItem(SESSION_TOKEN_KEY) ?? null;
}

function setSessionToken(token: string | null): void {
  const store = storage();
  if (!store) return;
  if (token) store.setItem(SESSION_TOKEN_KEY, token);
  else store.removeItem(SESSION_TOKEN_KEY);
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(SESSION_EVENT));
  }
}

export async function createSession(userId: string): Promise<void> {
  const { token, tokenHash } = await createSessionToken();
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000);
  await db.insert(sessions).values({ userId, tokenHash, expiresAt });
  setSessionToken(token);

  // Housekeeping: expired rows are useless and cheap to remove now.
  await db.delete(sessions).where(lt(sessions.expiresAt, new Date()));
}

export async function destroySession(): Promise<void> {
  const token = getSessionToken();
  if (token) {
    try {
      await db.delete(sessions).where(eq(sessions.tokenHash, await hashToken(token)));
    } catch {
      // Signing out must always clear the local token, even if the database is
      // momentarily busy. The row expires on its own.
    }
  }
  setSessionToken(null);
}

export async function getCurrentUser(): Promise<SessionUser | null> {
  const token = getSessionToken();
  if (!token) return null;

  const rows = await db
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
        eq(sessions.tokenHash, await hashToken(token)),
        gt(sessions.expiresAt, new Date()),
      ),
    )
    .limit(1);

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
 * Page-safe lookup. There is no server redirect in a local application: the
 * router decides where to send the user, so a missing session simply returns
 * null.
 */
export async function getCurrentUserForPage(): Promise<SessionUser | null> {
  return getCurrentUser();
}

export async function requirePageUser(): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) throw new ApiError(401, "Sign in to continue.");
  return user;
}

export async function requireApiUser(): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) throw new ApiError(401, "Sign in to continue.");
  return user;
}
