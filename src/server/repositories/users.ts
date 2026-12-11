import { and, asc, eq, exists, inArray, isNull, ne, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { getDb } from "@/server/db";
import { appMembers, organizationMembers, organizations, user } from "@/server/db/schema";
import { canAccessOrganizationPromotions } from "./organizations";
import type { Role } from "@/shared/constants";

export type User = typeof user.$inferSelect;
export type NewUser = typeof user.$inferInsert;

export async function listUsers(): Promise<User[]> {
  return getDb().select().from(user).orderBy(user.name);
}

export async function getUserById(id: string): Promise<User | undefined> {
  const [found] = await getDb().select().from(user).where(eq(user.id, id)).limit(1);
  return found;
}

export async function getUserByEmail(email: string): Promise<User | undefined> {
  const [found] = await getDb().select().from(user).where(eq(user.email, email)).limit(1);
  return found;
}

export async function createUser(data: NewUser): Promise<User> {
  const [created] = await getDb().insert(user).values(data).returning();
  return created;
}

export async function disableUser(id: string): Promise<User | undefined> {
  const [updated] = await getDb()
    .update(user)
    .set({ disabledAt: new Date(), updatedAt: new Date() })
    .where(eq(user.id, id))
    .returning();
  return updated;
}

export async function enableUser(id: string): Promise<User | undefined> {
  const [updated] = await getDb()
    .update(user)
    .set({ disabledAt: null, updatedAt: new Date() })
    .where(eq(user.id, id))
    .returning();
  return updated;
}

export async function updateUserRole(id: string, role: Role): Promise<User | undefined> {
  const [updated] = await getDb()
    .update(user)
    .set({ role, ...(role === "admin" ? {} : { isVip: false }), updatedAt: new Date() })
    .where(eq(user.id, id))
    .returning();
  return updated;
}

export async function clearMustChangePassword(id: string): Promise<User | undefined> {
  const [updated] = await getDb()
    .update(user)
    .set({ mustChangePassword: false, updatedAt: new Date() })
    .where(eq(user.id, id))
    .returning();
  return updated;
}

export async function countActiveSuperadmins(): Promise<number> {
  const rows = await getDb()
    .select({ id: user.id })
    .from(user)
    .where(and(eq(user.role, "superadmin"), isNull(user.disabledAt)));
  return rows.length;
}

export async function getAdminUsers(): Promise<User[]> {
  return getDb()
    .select()
    .from(user)
    .where(and(inArray(user.role, ["superadmin", "admin"]), isNull(user.disabledAt)))
    .orderBy(user.name);
}

export async function updateAdminVip(id: string, isVip: boolean): Promise<User | undefined> {
  const [updated] = await getDb().update(user)
    .set({ isVip, updatedAt: new Date() })
    .where(and(eq(user.id, id), eq(user.role, "admin")))
    .returning();
  return updated;
}

export async function listMemberEmailSuggestions(prefix: string, actorUserId: string, actorRole: Role) {
  const db = getDb();
  const ownApp = alias(appMembers, "own_app_membership");
  const sharedApp = db.select({ one: sql`1` }).from(appMembers)
    .innerJoin(ownApp, and(eq(ownApp.appId, appMembers.appId), eq(ownApp.userId, actorUserId)))
    .where(eq(appMembers.userId, user.id));

  const sharedOrganization = db.select({ one: sql`1` }).from(organizations)
    .where(and(
      canAccessOrganizationPromotions(actorUserId),
      or(
        eq(organizations.ownerUserId, user.id),
        exists(db.select({ one: sql`1` }).from(organizationMembers).where(and(
          eq(organizationMembers.organizationId, organizations.id),
          eq(organizationMembers.userId, user.id),
        ))),
      ),
    ));

  const contactScope = actorRole === "superadmin" ? undefined : and(
    ne(user.id, actorUserId),
    or(exists(sharedApp), actorRole === "admin" ? exists(sharedOrganization) : undefined),
  );

  return db.select({ email: user.email }).from(user)
    .where(and(sql`starts_with(lower(${user.email}), ${prefix.toLowerCase()})`, contactScope))
    .orderBy(asc(user.email)).limit(8);
}
