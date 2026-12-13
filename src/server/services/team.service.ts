import "server-only";

import { randomUUID } from "crypto";
import { hashPassword } from "better-auth/crypto";
import { and, eq, inArray, like, ne, notExists, or } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { ApiError } from "@/server/api/errors";
import { getDb } from "@/server/db";
import { account, appMembers, apps, auditLogs, organizations, session, user, verification } from "@/server/db/schema";
import {
  countActiveSuperadmins,
  disableUser,
  enableUser,
  getUserById,
  listUsers,
  updateAdminVip,
  updateUserRole,
} from "@/server/repositories/users";
import { generateTempPassword, normalizeEmail } from "@/server/security/crypto";
import type { CreateTeamUserInput } from "@/server/validation/admin";
import type { Role } from "@/shared/constants";
import { logAction } from "./audit.service";

type UpdateTeamUserRoleInput = { role: Role };

export async function listTeamUsers() {
  return listUsers();
}

export async function createTeamUser(
  input: CreateTeamUserInput,
  actorUserId: string,
  ipAddress?: string,
) {
  const email = normalizeEmail(input.email);
  const db = getDb();

  const [existing] = await db.select({ id: user.id }).from(user).where(eq(user.email, email)).limit(1);
  if (existing) {
    throw ApiError.conflict("A user with this email already exists");
  }

  const tempPassword = generateTempPassword();
  const passwordHash = await hashPassword(tempPassword);
  const userId = randomUUID();
  const now = new Date();

  await db.transaction(async (tx) => {
    await tx.insert(user).values({
      id: userId,
      name: input.name,
      email,
      emailVerified: true,
      role: input.role,
      mustChangePassword: true,
      createdAt: now,
      updatedAt: now,
    });

    await tx.insert(account).values({
      id: randomUUID(),
      accountId: email,
      providerId: "credential",
      userId,
      password: passwordHash,
      createdAt: now,
      updatedAt: now,
    });
  });

  const created = await getUserById(userId);
  if (!created) {
    throw ApiError.internal("Failed to create user");
  }

  await logAction({
    actorUserId,
    action: "team.user_created",
    entityType: "user",
    entityId: userId,
    metadata: { email, role: input.role },
    ipAddress,
  });

  return { user: created, temporaryPassword: tempPassword };
}

export async function disableTeamUser(
  userId: string,
  actorUserId: string,
  ipAddress?: string,
) {
  if (userId === actorUserId) {
    throw ApiError.conflict("You cannot disable your own account");
  }

  const target = await getUserById(userId);
  if (!target) {
    throw ApiError.notFound("User not found");
  }

  if (target.disabledAt) {
    throw ApiError.conflict("User is already disabled");
  }

  await assertCanModifySuperadmin(target);

  const updated = await disableUser(userId);
  if (!updated) {
    throw ApiError.notFound("User not found");
  }

  await revokeUserSessions(userId);

  await logAction({
    actorUserId,
    action: "team.user_disabled",
    entityType: "user",
    entityId: userId,
    ipAddress,
  });

  return updated;
}

export async function deleteTeamUser(userId: string, actorUserId: string, ipAddress?: string) {
  if (userId === actorUserId) {
    throw ApiError.conflict("You cannot delete your own account");
  }

  return getDb().transaction(async (tx) => {
    const users = await tx.select({
      id: user.id,
      email: user.email,
      role: user.role,
      disabledAt: user.disabledAt,
    }).from(user)
      .where(inArray(user.id, [userId, actorUserId]))
      .orderBy(user.id)
      .for("update");

    const actor = users.find((item) => item.id === actorUserId);
    if (actor?.role !== "superadmin" || actor.disabledAt) throw ApiError.forbidden();

    const target = users.find((item) => item.id === userId);
    if (!target) throw ApiError.notFound("User not found");

    const [ownedOrganization] = await tx.select({ id: organizations.id })
      .from(organizations).where(eq(organizations.ownerUserId, userId)).limit(1);
    if (ownedOrganization) {
      throw ApiError.conflict("Transfer this user's organization ownership before deleting their account.");
    }

    const adminMembership = and(eq(appMembers.userId, userId), eq(appMembers.appRole, "admin"));
    await tx.select({ id: apps.id }).from(apps)
      .innerJoin(appMembers, eq(appMembers.appId, apps.id))
      .where(adminMembership).orderBy(apps.id).for("update", { of: apps });

    const otherMember = alias(appMembers, "other_member");
    const [soleAdminMembership] = await tx.select({ appId: appMembers.appId }).from(appMembers)
      .where(and(adminMembership, notExists(
        tx.select({ userId: otherMember.userId }).from(otherMember).where(and(
          eq(otherMember.appId, appMembers.appId),
          eq(otherMember.appRole, "admin"),
          ne(otherMember.userId, userId),
        )),
      ))).limit(1);
    if (soleAdminMembership) {
      throw ApiError.conflict("Assign another app admin before deleting this account.");
    }

    await tx.delete(verification).where(or(
      and(like(verification.identifier, "reset-password:%"), eq(verification.value, userId)),
      and(like(verification.identifier, "signup:%"), eq(verification.value, target.email)),
    ));
    await tx.delete(user).where(eq(user.id, userId));

    await tx.insert(auditLogs).values({
      actorUserId,
      action: "team.user_deleted",
      entityType: "user",
      entityId: userId,
      ipAddress,
    });

    return { success: true as const };
  });
}

export async function enableTeamUser(
  userId: string,
  actorUserId: string,
  ipAddress?: string,
) {
  const target = await getUserById(userId);
  if (!target) {
    throw ApiError.notFound("User not found");
  }

  if (!target.disabledAt) {
    throw ApiError.conflict("User is not disabled");
  }

  const updated = await enableUser(userId);
  if (!updated) {
    throw ApiError.notFound("User not found");
  }

  await logAction({
    actorUserId,
    action: "team.user_enabled",
    entityType: "user",
    entityId: userId,
    ipAddress,
  });

  return updated;
}

export async function updateTeamUserRole(
  userId: string,
  input: UpdateTeamUserRoleInput,
  actorUserId: string,
  ipAddress?: string,
) {
  const target = await getUserById(userId);
  if (!target) {
    throw ApiError.notFound("User not found");
  }

  if (target.role === input.role) {
    return target;
  }

  await assertCanModifySuperadmin(target, input.role);

  const updated = await updateUserRole(userId, input.role);
  if (!updated) {
    throw ApiError.notFound("User not found");
  }

  await logAction({
    actorUserId,
    action: "team.role_changed",
    entityType: "user",
    entityId: userId,
    metadata: { role: input.role },
    ipAddress,
  });

  return updated;
}

export async function revokeTeamUserSessions(
  userId: string,
  actorUserId: string,
  ipAddress?: string,
) {
  const target = await getUserById(userId);
  if (!target) {
    throw ApiError.notFound("User not found");
  }

  const revokedCount = await revokeUserSessions(userId);

  await logAction({
    actorUserId,
    action: "team.sessions_revoked",
    entityType: "user",
    entityId: userId,
    metadata: { revokedCount },
    ipAddress,
  });

  return { revokedCount };
}

export async function resetTeamUserPassword(
  userId: string,
  actorUserId: string,
  ipAddress?: string,
) {
  const tempPassword = generateTempPassword();
  await updateTeamUserPassword(userId, tempPassword, actorUserId, ipAddress);
  return { temporaryPassword: tempPassword };
}

export async function updateTeamUserPassword(
  userId: string,
  password: string,
  actorUserId: string,
  ipAddress?: string,
) {
  const passwordHash = await hashPassword(password);
  const now = new Date();
  const db = getDb();

  await db.transaction(async (tx) => {
    const [target] = await tx
      .update(user)
      .set({ mustChangePassword: true, updatedAt: now })
      .where(eq(user.id, userId))
      .returning({ email: user.email });

    if (!target) {
      throw ApiError.notFound("User not found");
    }

    const credentials = await tx
      .update(account)
      .set({ password: passwordHash, updatedAt: now })
      .where(and(eq(account.userId, userId), eq(account.providerId, "credential")))
      .returning({ id: account.id });

    if (credentials.length === 0) {
      await tx.insert(account).values({
        id: randomUUID(),
        accountId: target.email,
        providerId: "credential",
        userId,
        password: passwordHash,
        createdAt: now,
        updatedAt: now,
      });
    }

    await tx.delete(session).where(eq(session.userId, userId));
  });

  await logAction({
    actorUserId,
    action: "team.password_reset",
    entityType: "user",
    entityId: userId,
    ipAddress,
  });
}

async function revokeUserSessions(userId: string): Promise<number> {
  const db = getDb();
  const rows = await db.delete(session).where(eq(session.userId, userId)).returning({ id: session.id });
  return rows.length;
}

async function assertCanModifySuperadmin(
  target: { id: string; role: string; disabledAt: Date | null },
  nextRole?: Role,
) {
  if (target.role !== "superadmin") {
    return;
  }

  const activeSuperadmins = await countActiveSuperadmins();
  if (activeSuperadmins <= 1 && (!nextRole || nextRole !== "superadmin")) {
    throw ApiError.conflict("Cannot modify the final active superadmin");
  }
}

export async function updateTeamAdminVip(
  userId: string,
  isVip: boolean,
  actorUserId: string,
  ipAddress: string,
) {
  const updated = await updateAdminVip(userId, isVip);
  if (!updated) throw ApiError.notFound("Admin account not found");

  await logAction({
    actorUserId,
    action: "team.vip_changed",
    entityType: "user",
    entityId: userId,
    metadata: { isVip },
    ipAddress,
  });
  return updated;
}
