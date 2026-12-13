import { and, asc, eq, sql } from "drizzle-orm";
import { ApiError } from "@/server/api/errors";
import { getDb, type Database } from "@/server/db";
import { organizationMembers, organizations, user } from "@/server/db/schema";

function managedOrganizationScope(organizationId: string, ownerUserId?: string) {
  return and(
    eq(organizations.id, organizationId),
    ownerUserId === undefined ? undefined : eq(organizations.ownerUserId, ownerUserId),
  );
}

export async function getOrganizationMembers(organizationId: string, ownerUserId?: string) {
  const db = getDb();
  const scope = managedOrganizationScope(organizationId, ownerUserId);
  const [organization] = await db.select({ id: organizations.id, name: organizations.name })
    .from(organizations).where(scope);
  if (!organization) return null;

  const members = await db.select({
    userId: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    organizationRole: organizationMembers.role,
    organizationDisabledAt: organizationMembers.disabledAt,
    disabledAt: user.disabledAt,
  }).from(organizationMembers)
    .innerJoin(organizations, eq(organizations.id, organizationMembers.organizationId))
    .innerJoin(user, eq(user.id, organizationMembers.userId))
    .where(scope).orderBy(asc(user.name), asc(user.id));

  return { organization, members };
}

async function lockManagedOrganization(
  tx: Parameters<Parameters<Database["transaction"]>[0]>[0],
  organizationId: string,
  ownerUserId?: string,
) {
  // Promotion writes use a shared lock on this row to serialize against membership changes.
  const [organization] = await tx.select({ ownerUserId: organizations.ownerUserId })
    .from(organizations).where(managedOrganizationScope(organizationId, ownerUserId))
    .for("no key update");
  if (!organization) throw ApiError.notFound("Organization not found");
  return organization;
}

export async function insertOrganizationMember(
  organizationId: string,
  email: string,
  actorUserId: string,
  ownerUserId?: string,
) {
  return getDb().transaction(async (tx) => {
    const organization = await lockManagedOrganization(tx, organizationId, ownerUserId);
    const [target] = await tx.select({ id: user.id, role: user.role, disabledAt: user.disabledAt })
      .from(user).where(eq(user.email, email)).for("share");
    if (!target) throw ApiError.notFound("No user found with that email");
    if (target.id === organization.ownerUserId) {
      throw ApiError.conflict("The organization owner already has access");
    }
    if (target.role !== "admin" || target.disabledAt) {
      throw ApiError.validation("Choose an active admin account");
    }

    const [member] = await tx.insert(organizationMembers)
      .values({ organizationId, userId: target.id, createdBy: actorUserId })
      .onConflictDoNothing().returning({ userId: organizationMembers.userId });
    if (!member) throw ApiError.conflict("This admin is already an organization member");
    return member;
  });
}

export async function deleteOrganizationMember(
  organizationId: string,
  userId: string,
  ownerUserId?: string,
) {
  return getDb().transaction(async (tx) => {
    await lockManagedOrganization(tx, organizationId, ownerUserId);
    const [suspendedWithApps] = await tx.execute(sql`
      SELECT 1 FROM organization_members AS member
      JOIN apps ON apps.organization_id = member.organization_id
      JOIN app_members ON app_members.app_id = apps.id AND app_members.user_id = member.user_id
      WHERE member.organization_id = ${organizationId} AND member.user_id = ${userId}
        AND member.disabled_at IS NOT NULL
      LIMIT 1
    `);
    if (suspendedWithApps) {
      throw ApiError.conflict("Remove the user’s assigned apps before removing this suspended membership.");
    }
    const [removed] = await tx.delete(organizationMembers).where(and(
      eq(organizationMembers.organizationId, organizationId),
      eq(organizationMembers.userId, userId),
    )).returning({ userId: organizationMembers.userId });
    if (!removed) throw ApiError.notFound("Organization member not found");
    return removed;
  });
}
