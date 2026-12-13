import "server-only";

import { randomUUID } from "crypto";
import { hashPassword } from "better-auth/crypto";
import { sql } from "drizzle-orm";
import { ApiError } from "@/server/api/errors";
import { getDb } from "@/server/db";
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

  const [existing] = await db.execute(sql`
    SELECT id FROM "user" WHERE email = ${email} LIMIT 1
  `);
  if (existing) {
    throw ApiError.conflict("A user with this email already exists");
  }

  const tempPassword = generateTempPassword();
  const passwordHash = await hashPassword(tempPassword);
  const userId = randomUUID();
  const now = new Date().toISOString();

  await db.transaction(async (tx) => {
    await tx.execute(sql`
      INSERT INTO "user" (id, name, email, email_verified, role, must_change_password, created_at, updated_at)
      VALUES (${userId}, ${input.name}, ${email}, TRUE, ${input.role}, TRUE, ${now}, ${now})
    `);

    await tx.execute(sql`
      INSERT INTO account (id, account_id, provider_id, user_id, password, created_at, updated_at)
      VALUES (${randomUUID()}, ${email}, 'credential', ${userId}, ${passwordHash}, ${now}, ${now})
    `);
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
    const users = await tx.execute<{ id: string; email: string; role: string; disabledAt: string | null }>(sql`
      SELECT id, email, role, disabled_at AS "disabledAt"
      FROM "user"
      WHERE id IN (${userId}, ${actorUserId})
      ORDER BY id
      FOR UPDATE
    `);

    const actor = users.find((item) => item.id === actorUserId);
    if (actor?.role !== "superadmin" || actor.disabledAt) throw ApiError.forbidden();

    const target = users.find((item) => item.id === userId);
    if (!target) throw ApiError.notFound("User not found");

    const [ownedOrganization] = await tx.execute(sql`
      SELECT id FROM organizations WHERE owner_user_id = ${userId} LIMIT 1
    `);
    if (ownedOrganization) {
      throw ApiError.conflict("Transfer this user's organization ownership before deleting their account.");
    }

    await tx.execute(sql`
      SELECT apps.id
      FROM apps
      JOIN app_members ON app_members.app_id = apps.id
      WHERE app_members.user_id = ${userId} AND app_members.app_role = 'admin'
      ORDER BY apps.id
      FOR UPDATE OF apps
    `);

    const [soleAdminMembership] = await tx.execute(sql`
      SELECT membership.app_id
      FROM app_members AS membership
      WHERE membership.user_id = ${userId} AND membership.app_role = 'admin'
        AND NOT EXISTS (
          SELECT 1 FROM app_members AS other_member
          WHERE other_member.app_id = membership.app_id
            AND other_member.app_role = 'admin'
            AND other_member.user_id <> ${userId}
        )
      LIMIT 1
    `);
    if (soleAdminMembership) {
      throw ApiError.conflict("Assign another app admin before deleting this account.");
    }

    await tx.execute(sql`
      DELETE FROM verification
      WHERE (identifier LIKE 'reset-password:%' AND value = ${userId})
         OR (identifier LIKE 'signup:%' AND value = ${target.email})
    `);
    await tx.execute(sql`DELETE FROM "user" WHERE id = ${userId}`);

    await tx.execute(sql`
      INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, ip_address)
      VALUES (${actorUserId}, 'team.user_deleted', 'user', ${userId}, ${ipAddress ?? null})
    `);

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
  const now = new Date().toISOString();
  const db = getDb();

  await db.transaction(async (tx) => {
    const [target] = await tx.execute<{ email: string }>(sql`
      UPDATE "user" SET must_change_password = TRUE, updated_at = ${now}
      WHERE id = ${userId}
      RETURNING email
    `);

    if (!target) {
      throw ApiError.notFound("User not found");
    }

    const credentials = await tx.execute(sql`
      UPDATE account SET password = ${passwordHash}, updated_at = ${now}
      WHERE user_id = ${userId} AND provider_id = 'credential'
      RETURNING id
    `);

    if (credentials.length === 0) {
      await tx.execute(sql`
        INSERT INTO account (id, account_id, provider_id, user_id, password, created_at, updated_at)
        VALUES (${randomUUID()}, ${target.email}, 'credential', ${userId}, ${passwordHash}, ${now}, ${now})
      `);
    }

    await tx.execute(sql`DELETE FROM session WHERE user_id = ${userId}`);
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
  const rows = await db.execute(sql`DELETE FROM session WHERE user_id = ${userId} RETURNING id`);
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
