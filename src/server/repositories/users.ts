import { and, asc, eq, exists, inArray, isNull, ne, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { getDb } from "@/server/db";
import { appMembers, organizationMembers, organizations, user } from "@/server/db/schema";
import { canAccessOrganizationPromotions } from "./organizations";
import type { Role } from "@/shared/constants";

export type User = typeof user.$inferSelect;
export type NewUser = typeof user.$inferInsert;

const userColumns = sql`
  id, name, email, email_verified AS "emailVerified", image,
  created_at AS "createdAt", updated_at AS "updatedAt", role,
  is_vip AS "isVip", must_change_password AS "mustChangePassword", disabled_at AS "disabledAt"
`;

type SqlUser = Omit<User, "createdAt" | "updatedAt" | "disabledAt"> & {
  createdAt: string;
  updatedAt: string;
  disabledAt: string | null;
};

function mapUser(row: SqlUser): User {
  return {
    ...row,
    createdAt: new Date(row.createdAt),
    updatedAt: new Date(row.updatedAt),
    disabledAt: row.disabledAt ? new Date(row.disabledAt) : null,
  };
}

export async function listUsers(): Promise<User[]> {
  const rows = await getDb().execute<SqlUser>(sql`
    SELECT ${userColumns} FROM "user" ORDER BY name
  `);
  return rows.map(mapUser);
}

export async function getUserById(id: string): Promise<User | undefined> {
  const [found] = await getDb().execute<SqlUser>(sql`
    SELECT ${userColumns} FROM "user" WHERE id = ${id} LIMIT 1
  `);
  return found && mapUser(found);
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
  const disabledAt = new Date().toISOString();
  const updatedAt = new Date().toISOString();
  const [updated] = await getDb().execute<SqlUser>(sql`
    UPDATE "user" SET disabled_at = ${disabledAt}, updated_at = ${updatedAt}
    WHERE id = ${id}
    RETURNING ${userColumns}
  `);
  return updated && mapUser(updated);
}

export async function enableUser(id: string): Promise<User | undefined> {
  const [updated] = await getDb().execute<SqlUser>(sql`
    UPDATE "user" SET disabled_at = NULL, updated_at = ${new Date().toISOString()}
    WHERE id = ${id}
    RETURNING ${userColumns}
  `);
  return updated && mapUser(updated);
}

export async function updateUserRole(id: string, role: Role): Promise<User | undefined> {
  const [updated] = await getDb().execute<SqlUser>(sql`
    UPDATE "user"
    SET role = ${role}, updated_at = ${new Date().toISOString()}
        ${role === "admin" ? sql`` : sql`, is_vip = FALSE`}
    WHERE id = ${id}
    RETURNING ${userColumns}
  `);
  return updated && mapUser(updated);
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
  const rows = await getDb().execute(sql`
    SELECT id FROM "user" WHERE role = 'superadmin' AND disabled_at IS NULL
  `);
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
  const [updated] = await getDb().execute<SqlUser>(sql`
    UPDATE "user" SET is_vip = ${isVip}, updated_at = ${new Date().toISOString()}
    WHERE id = ${id} AND role = 'admin'
    RETURNING ${userColumns}
  `);
  return updated && mapUser(updated);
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
