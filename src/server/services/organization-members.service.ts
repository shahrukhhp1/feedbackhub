import "server-only";

import {
  deleteOrganizationMember,
  getOrganizationMembers,
  insertOrganizationMember,
} from "@/server/repositories/organization-members";
import { normalizeEmail } from "@/server/security/crypto";
import { logAction } from "@/server/services/audit.service";

type MembershipActor = { id: string; role: string };

export function listOrganizationMembers(organizationId: string, actor: MembershipActor) {
  return getOrganizationMembers(organizationId, actor.role === "superadmin" ? undefined : actor.id);
}

export async function addOrganizationMember(
  organizationId: string,
  email: string,
  actor: MembershipActor,
  ipAddress: string,
) {
  const member = await insertOrganizationMember(
    organizationId, normalizeEmail(email), actor.id, actor.role === "superadmin" ? undefined : actor.id,
  );
  await logAction({
    actorUserId: actor.id,
    action: "organization.member_added",
    entityType: "organization",
    entityId: organizationId,
    metadata: { userId: member.userId },
    ipAddress,
  });
  return member;
}

export async function removeOrganizationMember(
  organizationId: string,
  userId: string,
  actor: MembershipActor,
  ipAddress: string,
) {
  const member = await deleteOrganizationMember(
    organizationId, userId, actor.role === "superadmin" ? undefined : actor.id,
  );
  await logAction({
    actorUserId: actor.id,
    action: "organization.member_removed",
    entityType: "organization",
    entityId: organizationId,
    metadata: { userId: member.userId },
    ipAddress,
  });
  return member;
}
