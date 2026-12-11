import "server-only";

import {
  insertOrganization,
  listAppsForOrganizationAssignment,
  listOrganizations,
  updateAppOrganization,
} from "@/server/repositories/organizations";
import { logAction } from "@/server/services/audit.service";

export async function listOrganizationAssignments(ownerUserId?: string) {
  const [organizations, apps] = await Promise.all([
    listOrganizations(ownerUserId, true),
    ownerUserId === undefined ? listAppsForOrganizationAssignment() : [],
  ]);
  return { organizations, apps };
}

export async function createOrganization(name: string, actorUserId: string, ipAddress: string) {
  const organization = await insertOrganization(name, actorUserId);
  await logAction({
    actorUserId,
    action: "organization.created",
    entityType: "organization",
    entityId: organization.id,
    metadata: { name },
    ipAddress,
  });
  return organization;
}

export async function assignAppOrganization(
  appId: string,
  organizationId: string | null,
  actorUserId: string,
  ipAddress: string,
) {
  const result = await updateAppOrganization(appId, organizationId);
  if (result.changed) {
    await logAction({
      actorUserId,
      action: "app.organization_changed",
      entityType: "app",
      entityId: appId,
      metadata: { organizationId, previousOrganizationId: result.previousOrganizationId },
      ipAddress,
    });
  }
  return result.app;
}
