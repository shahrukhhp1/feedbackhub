import "server-only";

import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import type { OrganizationTeam, OrganizationTeamMember } from "@/lib/admin-types";
import { ApiError } from "@/server/api/errors";
import { sendEmail } from "@/server/auth/email";
import { invitationIdentifier, invitationSchema } from "@/server/auth/organization-invitation";
import { getDb, type Database } from "@/server/db";
import { getEnv } from "@/server/env";
import { logger } from "@/server/logging/logger";
import { generateToken, normalizeEmail } from "@/server/security/crypto";
import type { OrganizationMemberRole } from "@/shared/constants";

type Actor = { id: string; role: string };
type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];

export async function listOrganizationTeams(actor: Actor): Promise<OrganizationTeam[]> {
  const db = getDb();
  const isSuperadmin = actor.role === "superadmin";
  const organizations = await db.execute<{ id: string; name: string; canManage: boolean }>(sql`
    SELECT org.id, org.name,
      (${isSuperadmin} OR org.owner_user_id IS NOT DISTINCT FROM ${actor.id}
        OR COALESCE(membership.role = 'admin', FALSE)) AS "canManage"
    FROM organizations AS org
    LEFT JOIN organization_members AS membership
      ON membership.organization_id = org.id AND membership.user_id = ${actor.id}
      AND membership.disabled_at IS NULL
    WHERE ${isSuperadmin} OR org.owner_user_id = ${actor.id} OR membership.user_id IS NOT NULL
    ORDER BY org.name, org.id
  `);
  if (organizations.length === 0) return [];

  const members = await db.execute<{ [Key in keyof OrganizationTeamMember]: OrganizationTeamMember[Key] } & { organizationId: string }>(sql`
    SELECT org.id AS "organizationId", member.id AS "userId", member.name, member.email,
      CASE WHEN member.id = org.owner_user_id THEN 'owner' ELSE membership.role END AS role,
      membership.disabled_at IS NOT NULL AS disabled, member.disabled_at IS NOT NULL AS "accountDisabled",
      (member.id <> ${actor.id} AND member.id IS DISTINCT FROM org.owner_user_id
        AND member.role <> 'superadmin') AS "canManage"
    FROM organizations AS org
    LEFT JOIN organization_members AS membership ON membership.organization_id = org.id
    JOIN "user" AS member ON member.id = membership.user_id
    WHERE org.id IN (${sql.join(organizations.map((org) => sql`${org.id}::uuid`), sql`, `)})
      AND member.id IS DISTINCT FROM org.owner_user_id
    UNION ALL
    SELECT org.id, owner.id, owner.name, owner.email, 'owner',
      FALSE, owner.disabled_at IS NOT NULL, FALSE
    FROM organizations AS org
    JOIN "user" AS owner ON owner.id = org.owner_user_id
    WHERE org.id IN (${sql.join(organizations.map((org) => sql`${org.id}::uuid`), sql`, `)})
    ORDER BY name, "userId"
  `);
  const groups = new Map(organizations.map((org) => [org.id, { ...org, members: [] as OrganizationTeamMember[] }]));
  for (const { organizationId, ...member } of members) {
    const group = groups.get(organizationId);
    if (group) group.members.push({ ...member, canManage: group.canManage && member.canManage });
  }
  return [...groups.values()];
}

async function lockManagedOrganization(tx: Transaction, organizationId: string, actor: Actor) {
  const [organization] = await tx.execute<{ name: string; ownerId: string | null }>(sql`
    SELECT name, owner_user_id AS "ownerId" FROM organizations
    WHERE id = ${organizationId} FOR NO KEY UPDATE
  `);
  if (!organization) throw ApiError.notFound("Organization not found.");
  const [manager] = await tx.execute(sql`
    SELECT 1 FROM "user" AS actor
    WHERE actor.id = ${actor.id} AND actor.disabled_at IS NULL AND (
      actor.role = 'superadmin' OR actor.id = ${organization.ownerId} OR EXISTS (
        SELECT 1 FROM organization_members WHERE organization_id = ${organizationId}
          AND user_id = actor.id AND role = 'admin' AND disabled_at IS NULL
      )
    )
  `);
  if (!manager) throw ApiError.forbidden("You can’t manage this organization.");
  return organization;
}

export async function updateOrganizationTeamMember(
  organizationId: string, userId: string,
  change: { role: OrganizationMemberRole } | { disabled: boolean },
  actor: Actor,
) {
  return getDb().transaction(async (tx) => {
    const organization = await lockManagedOrganization(tx, organizationId, actor);
    if (userId === actor.id || userId === organization.ownerId) {
      throw ApiError.forbidden("You can’t change your own access or the organization owner’s access.");
    }

    const update = "role" in change
      ? sql`role = ${change.role}`
      : sql`disabled_at = ${change.disabled ? new Date().toISOString() : null}`;
    const [member] = await tx.execute(sql`
      UPDATE organization_members AS membership SET ${update}
      FROM "user" AS target
      WHERE membership.organization_id = ${organizationId} AND membership.user_id = ${userId}
        AND target.id = membership.user_id AND target.role <> 'superadmin'
      RETURNING membership.user_id
    `);
    if (!member) throw ApiError.notFound("Organization member not found.");
    await tx.execute(sql`
      INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, metadata)
      VALUES (${actor.id}, 'organization.member_updated', 'organization', ${organizationId},
        ${JSON.stringify({ userId, ...change })}::jsonb)
    `);
    return { success: true as const };
  });
}

export async function moveOrganizationTeamMember(
  userId: string, from: string | null, to: string, role: OrganizationMemberRole, actor: Actor,
) {
  if (actor.role !== "superadmin") throw ApiError.forbidden();
  if (from === to) throw ApiError.validation("Choose a different organization.");
  return getDb().transaction(async (tx) => {
    const scope = from ? [from, to].sort() : [to];
    for (const organizationId of scope) await lockManagedOrganization(tx, organizationId, actor);
    const [target] = await tx.execute(sql`SELECT id FROM "user" WHERE id = ${userId} FOR UPDATE`);
    if (!target) throw ApiError.notFound("User not found.");
    if (from) {
      const [suspendedWithApps] = await tx.execute(sql`
        SELECT 1 FROM organization_members AS member
        JOIN apps ON apps.organization_id = member.organization_id
        JOIN app_members ON app_members.app_id = apps.id AND app_members.user_id = member.user_id
        WHERE member.organization_id = ${from} AND member.user_id = ${userId} AND member.disabled_at IS NOT NULL
        LIMIT 1
      `);
      if (suspendedWithApps) {
        throw ApiError.conflict("Remove the user’s assigned apps before moving this suspended membership.");
      }
      const [removed] = await tx.execute(sql`
        DELETE FROM organization_members WHERE organization_id = ${from} AND user_id = ${userId}
        RETURNING user_id
      `);
      if (!removed) throw ApiError.conflict("Only organization memberships can be moved.");
    } else {
      const [assignment] = await tx.execute(sql`
        SELECT 1 FROM organizations WHERE owner_user_id = ${userId}
        UNION ALL SELECT 1 FROM organization_members WHERE user_id = ${userId} LIMIT 1
      `);
      if (assignment) throw ApiError.conflict("This user already belongs to an organization.");
    }
    const [membership] = await tx.execute(sql`
      INSERT INTO organization_members (organization_id, user_id, role, created_by)
      SELECT id, ${userId}, ${role}, ${actor.id} FROM organizations
      WHERE id = ${to} AND owner_user_id IS DISTINCT FROM ${userId}
      ON CONFLICT DO NOTHING RETURNING user_id
    `);
    if (!membership) throw ApiError.conflict("This user already belongs to the destination organization.");
    await tx.execute(sql`
      INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, metadata)
      VALUES (${actor.id}, 'organization.member_moved', 'organization', ${to},
        ${JSON.stringify({ userId, from, role })}::jsonb)
    `);
    return { success: true as const };
  });
}

export async function inviteOrganizationTeamMember(
  organizationId: string, email: string, role: OrganizationMemberRole, actor: Actor,
) {
  if (!sendEmail) throw ApiError.conflict("Email invitations are unavailable right now.");
  const token = generateToken();
  const invitedEmail = normalizeEmail(email);
  const identifier = invitationIdentifier(token);
  const db = getDb();
  const name = await db.transaction(async (tx) => {
    const organization = await lockManagedOrganization(tx, organizationId, actor);
    const [existing] = await tx.execute(sql`
      SELECT 1 FROM "user" AS target WHERE target.email = ${invitedEmail} AND (
        target.id = ${organization.ownerId} OR EXISTS (
          SELECT 1 FROM organization_members WHERE organization_id = ${organizationId}
            AND user_id = target.id
        )
      )
    `);
    if (existing) throw ApiError.conflict("This email already belongs to an organization member.");
    await tx.execute(sql`
      INSERT INTO verification (id, identifier, value, expires_at)
      VALUES (${randomUUID()}, ${identifier},
        ${JSON.stringify({ organizationId, email: invitedEmail, role, invitedBy: actor.id })},
        CURRENT_TIMESTAMP + INTERVAL '24 hours')
    `);
    return organization.name;
  });
  const url = new URL("/signup/complete", getEnv().APP_BASE_URL);
  url.searchParams.set("invite", token);
  try {
    await sendEmail(
      invitedEmail,
      "You’re invited to join an organization on Feedback Hub",
      `You’ve been invited to join ${name} on Feedback Hub as a ${role}.\n\nOpen this link to accept the invitation:\n\n${url}\n\nUse the email address that received this invitation. The link expires in 24 hours.`,
    );
  } catch {
    await db.execute(sql`DELETE FROM verification WHERE identifier = ${identifier}`);
    logger.error({}, "Organization invitation delivery failed");
    throw ApiError.internal("There was a problem sending the invitation. Please try again later.");
  }
  return { success: true as const };
}

export async function acceptOrganizationInvitation(token: string, userId: string) {
  const db = getDb();
  return db.transaction(async (tx) => {
    const [record] = await tx.execute<{ id: string; value: string }>(sql`
      SELECT id, value FROM verification WHERE identifier = ${invitationIdentifier(token)}
        AND expires_at > CURRENT_TIMESTAMP
      FOR UPDATE
    `);
    if (!record) throw ApiError.conflict("This invitation has expired or was already used. Ask for a new invitation.");
    const invitation = invitationSchema.parse(JSON.parse(record.value));
    await lockManagedOrganization(tx, invitation.organizationId, { id: invitation.invitedBy, role: "" });

    const [member] = await tx.execute(sql`
      UPDATE "user" SET email_verified = TRUE
      WHERE id = ${userId} AND email = ${invitation.email} AND disabled_at IS NULL
      RETURNING id
    `);
    if (!member) throw ApiError.forbidden("Sign in with the email address that received this invitation.");

    await tx.execute(sql`
      INSERT INTO organization_members (organization_id, user_id, role, created_by)
      SELECT id, ${userId}, ${invitation.role}, ${invitation.invitedBy} FROM organizations
      WHERE id = ${invitation.organizationId} AND owner_user_id IS DISTINCT FROM ${userId}
      ON CONFLICT DO NOTHING
    `);
    await tx.execute(sql`DELETE FROM verification WHERE id = ${record.id}`);
    await tx.execute(sql`
      INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id)
      VALUES (${userId}, 'organization.invitation_accepted', 'organization', ${invitation.organizationId})
    `);
    return { success: true as const };
  });
}
