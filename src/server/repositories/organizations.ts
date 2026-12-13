import { and, asc, eq, exists, or, sql } from "drizzle-orm";
import { getDb } from "@/server/db";
import { apps, organizationMembers, organizations, promotions } from "@/server/db/schema";
import { ApiError } from "@/server/api/errors";

import { assertAppCapacity, assertOrganizationCapacity, lockOrganizationOwner } from "./organization-quotas";

const organizationColumns = { id: organizations.id, name: organizations.name };

const assignmentColumns = {
  id: apps.id,
  name: apps.name,
  slug: apps.slug,
  organizationId: apps.organizationId,
};

export function canAccessOrganizationPromotions(actorUserId: string) {
  return or(
    eq(organizations.ownerUserId, actorUserId),
    exists(sql`(select 1 from ${organizationMembers}
      where ${organizationMembers.organizationId} = ${organizations.id}
        and ${organizationMembers.userId} = ${actorUserId}
        and ${organizationMembers.role} = 'admin'
        and ${organizationMembers.disabledAt} is null)`),
  );
}

export async function listOrganizations(userId?: string, includeMembership = false) {
  return getDb().select(organizationColumns).from(organizations)
    .where(userId === undefined ? undefined : includeMembership
      ? canAccessOrganizationPromotions(userId)
      : eq(organizations.ownerUserId, userId))
    .orderBy(asc(organizations.name), asc(organizations.id));
}

export async function listAppsForOrganizationAssignment() {
  return getDb().select(assignmentColumns).from(apps).orderBy(asc(apps.name), asc(apps.id));
}

export async function insertOrganization(name: string, actorUserId: string) {
  return getDb().transaction(async (tx) => {
    const owner = await lockOrganizationOwner(tx, actorUserId);
    if (!owner || owner.disabledAt || (owner.role !== "admin" && owner.role !== "superadmin")) {
      throw ApiError.forbidden();
    }
    if (owner.role === "admin") await assertOrganizationCapacity(tx, owner);

    const [organization] = await tx.insert(organizations)
      .values({ name, ownerUserId: owner.role === "admin" ? owner.id : null })
      .returning(organizationColumns);
    return organization;
  });
}

export async function updateAppOrganization(appId: string, organizationId: string | null) {
  return getDb().transaction(async (tx) => {
    const [app] = await tx.select(assignmentColumns).from(apps)
      .where(eq(apps.id, appId)).for("update");
    if (!app) throw ApiError.notFound("App not found");
    if (app.organizationId === organizationId) return { app, changed: false };

    if (organizationId !== null) {
      const [organization] = await tx.select({ ownerUserId: organizations.ownerUserId }).from(organizations)
        .where(eq(organizations.id, organizationId));
      if (!organization) throw ApiError.notFound("Organization not found");
      if (organization.ownerUserId !== null) {
        const owner = await lockOrganizationOwner(tx, organization.ownerUserId);
        const [previous] = app.organizationId === null ? [] : await tx
          .select({ ownerUserId: organizations.ownerUserId })
          .from(organizations).where(eq(organizations.id, app.organizationId));
        if (owner && owner.role !== "superadmin" && previous?.ownerUserId !== owner.id) {
          await assertAppCapacity(tx, owner);
        }
      }
    }

    if (app.organizationId !== null) {
      const references = await tx.select({ id: promotions.id }).from(promotions)
        .where(and(
          eq(promotions.organizationId, app.organizationId),
          or(eq(promotions.promotedAppId, appId), eq(promotions.audienceAppId, appId)),
        )).orderBy(asc(promotions.id));
      if (references.length > 0) {
        const promotionIds = references.map(({ id }) => id);
        throw ApiError.conflict(
          `Edit or remove the referencing promotions before changing this assignment: ${promotionIds.join(", ")}`,
          { promotionIds },
        );
      }
    }

    const [updatedApp] = await tx.update(apps).set({ organizationId, updatedAt: new Date() })
      .where(eq(apps.id, appId)).returning(assignmentColumns);
    return { app: updatedApp, changed: true, previousOrganizationId: app.organizationId };
  });
}
