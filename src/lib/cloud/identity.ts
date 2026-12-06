/**
 * Bridge between a cloud account and the local SQLite workspace.
 *
 * The local database is still the offline scoring store, and every service
 * scopes rows by `created_by`. To make those rows belong to the same person on
 * every device, the local user row adopts the cloud account's id. A local
 * session is then created so the in-process API keeps working with no network.
 */
import { eq } from "drizzle-orm";

import { db } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { getExecutor } from "@/lib/db/executor";
import {
  createSession,
  destroySession,
  getCurrentUser,
  type SessionUser,
} from "@/lib/auth/session";
import {
  cloudLogin,
  cloudLogout,
  cloudMe,
  cloudRegister,
} from "./client";
import {
  clearCloudSession,
  getCachedCloudUser,
  getCloudSession,
  setCloudSession,
} from "./session";
import { pullNow, syncNow, type SyncResult } from "./sync";

const CLOUD_PASSWORD_PREFIX = "cloud-account:";

/** Rows that point at the local user id and must follow it to the cloud id. */
async function reassignOwnership(fromId: string, toId: string): Promise<void> {
  const executor = await getExecutor();
  const statements: Array<[string, unknown[]]> = [
    ["update cricket_teams set created_by = ? where created_by = ?", [toId, fromId]],
    [
      "update cricket_players set created_by = ? where created_by = ?",
      [toId, fromId],
    ],
    ["update cricket_matches set created_by = ? where created_by = ?", [toId, fromId]],
    [
      "update cricket_matches set result_recorded_by = ? where result_recorded_by = ?",
      [toId, fromId],
    ],
    [
      "update cricket_deliveries set created_by = ? where created_by = ?",
      [toId, fromId],
    ],
    [
      "update cricket_match_events set actor_id = ? where actor_id = ?",
      [toId, fromId],
    ],
    [
      "update cricket_audit_logs set actor_id = ? where actor_id = ?",
      [toId, fromId],
    ],
    [
      "update or ignore cricket_match_permissions set user_id = ? where user_id = ?",
      [toId, fromId],
    ],
  ];
  for (const [sql, params] of statements) {
    await executor(sql, params, "run");
  }
}

/**
 * Make the local workspace belong to the signed-in cloud account and open a
 * local session. Existing local data with the same email is re-parented rather
 * than discarded, so a scorer who used the app before signing up keeps their
 * teams and matches.
 */
export async function adoptCloudIdentity(
  cloudUser: SessionUser,
): Promise<SessionUser> {
  const email = cloudUser.email.trim().toLowerCase();

  // Already linked: keep the existing session so boot/refresh does not churn
  // session rows or emit another session event.
  const current = await getCurrentUser().catch(() => null);
  if (current?.id === cloudUser.id) {
    if (current.name !== cloudUser.name || current.email !== email) {
      await db
        .update(users)
        .set({ email, name: cloudUser.name, role: cloudUser.role, updatedAt: new Date() })
        .where(eq(users.id, cloudUser.id));
    }
    return cloudUser;
  }

  const byId = await db
    .select()
    .from(users)
    .where(eq(users.id, cloudUser.id))
    .limit(1);

  if (byId[0]) {
    await db
      .update(users)
      .set({
        email,
        name: cloudUser.name,
        role: cloudUser.role,
        isActive: true,
        updatedAt: new Date(),
      })
      .where(eq(users.id, cloudUser.id));
  } else {
    const byEmail = await db
      .select()
      .from(users)
      .where(eq(users.email, email))
      .limit(1);

    if (byEmail[0]) {
      await reassignOwnership(byEmail[0].id, cloudUser.id);
      await db.delete(users).where(eq(users.id, byEmail[0].id));
    }

    await db.insert(users).values({
      id: cloudUser.id,
      email,
      name: cloudUser.name,
      // Local sign-in is never used for cloud accounts; the cloud API verifies
      // the real password. This placeholder cannot match a hash check.
      passwordHash: `${CLOUD_PASSWORD_PREFIX}${cloudUser.id}`,
      role: cloudUser.role,
      isActive: true,
    });
  }

  await destroySession();
  await createSession(cloudUser.id);
  return cloudUser;
}

async function finishCloudSignIn(
  result: { token: string; user: SessionUser; expiresAt: string },
  sync: "push" | "pull" | "none",
): Promise<{ user: SessionUser; sync: SyncResult | null }> {
  setCloudSession(result.token, result.user, result.expiresAt);
  await adoptCloudIdentity(result.user);
  let outcome: SyncResult | null = null;
  if (sync === "push") outcome = await syncNow();
  if (sync === "pull") outcome = await pullNow();
  return { user: result.user, sync: outcome };
}

/**
 * Sign in to the cloud account and prepare the local workspace. A brand-new
 * device has nothing to push, so it pulls; an existing device merges both ways.
 */
export async function signInWithCloud(values: {
  email: string;
  password: string;
}): Promise<{ user: SessionUser; sync: SyncResult | null }> {
  const result = await cloudLogin(values);
  return finishCloudSignIn(result, "push");
}

export async function registerWithCloud(values: {
  name: string;
  email: string;
  password: string;
  confirmPassword: string;
}): Promise<{ user: SessionUser; sync: SyncResult | null }> {
  const result = await cloudRegister(values);
  return finishCloudSignIn(result, "push");
}

export async function signOutOfCloud(): Promise<void> {
  try {
    await cloudLogout();
  } finally {
    clearCloudSession();
    await destroySession().catch(() => {});
  }
}

/**
 * Refresh the cached cloud profile on boot. If the cloud is unreachable the
 * cached profile and the existing local session keep the app usable offline.
 */
export async function restoreCloudIdentity(): Promise<SessionUser | null> {
  const session = getCloudSession();
  const local = await getCurrentUser().catch(() => null);

  if (!session) {
    return local ?? getCachedCloudUser();
  }

  try {
    const user = await cloudMe();
    if (user) {
      await adoptCloudIdentity(user);
      return user;
    }
  } catch {
    // Offline: fall through to the cached identity.
  }

  if (local) return local;
  const cached = getCachedCloudUser();
  if (cached) {
    await adoptCloudIdentity(cached).catch(() => {});
    return cached;
  }
  return null;
}

/** True when the local session belongs to the cached cloud account. */
export async function cloudAccountLinked(): Promise<boolean> {
  const session = getCloudSession();
  if (!session) return false;
  const local = await getCurrentUser().catch(() => null);
  return local?.id === session.user.id;
}
