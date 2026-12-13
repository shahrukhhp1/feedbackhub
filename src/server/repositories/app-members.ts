import { and, eq, inArray, sql } from "drizzle-orm";
import { getDb, type Database } from "@/server/db";
import { appMembers, user } from "@/server/db/schema";
import type { AppAccessRole, AppMemberRole } from "@/shared/constants";

export type AppMember = typeof appMembers.$inferSelect;
export type NewAppMember = typeof appMembers.$inferInsert;

export type AppMemberWithUser = AppMember & {
  email: string;
  name: string;
};

export async function createAppMember(
  data: NewAppMember,
  executor: Pick<Database, "insert"> = getDb(),
): Promise<AppMember> {
  const [member] = await executor.insert(appMembers).values(data).returning();
  return member;
}

export async function getAppMember(appId: string, userId: string): Promise<AppMember | undefined> {
  const [member] = await getDb()
    .select()
    .from(appMembers)
    .where(and(eq(appMembers.appId, appId), eq(appMembers.userId, userId)))
    .limit(1);
  return member;
}

export async function listAppMembers(appId: string): Promise<AppMemberWithUser[]> {
  return getDb()
    .select({
      appId: appMembers.appId,
      userId: appMembers.userId,
      appRole: appMembers.appRole,
      createdBy: appMembers.createdBy,
      createdAt: appMembers.createdAt,
      email: user.email,
      name: user.name,
    })
    .from(appMembers)
    .innerJoin(user, eq(appMembers.userId, user.id))
    .where(eq(appMembers.appId, appId))
    .orderBy(user.name);
}

function appAccessForUser(userId: string) {
  return sql`
    SELECT app.id,
      CASE
        WHEN organization_member.disabled_at IS NOT NULL THEN NULL
        WHEN organization.owner_user_id = ${userId} OR organization_member.role = 'admin' THEN 'admin'
        WHEN organization_member.role = 'developer' THEN 'developer'
        ELSE app_member.app_role
      END AS app_role
    FROM apps AS app
    LEFT JOIN organizations AS organization ON organization.id = app.organization_id
    LEFT JOIN organization_members AS organization_member
      ON organization_member.organization_id = app.organization_id AND organization_member.user_id = ${userId}
    LEFT JOIN app_members AS app_member ON app_member.app_id = app.id AND app_member.user_id = ${userId}
  `;
}

export async function getAccessibleAppRole(appId: string, userId: string): Promise<AppAccessRole | null> {
  const [app] = await getDb().execute<{ app_role: AppAccessRole | null }>(sql`
    SELECT app_role FROM (${appAccessForUser(userId)}) AS access WHERE id = ${appId}
  `);
  return app?.app_role ?? null;
}

export async function listAppIdsForUser(userId: string): Promise<string[]> {
  const rows = await getDb().execute<{ id: string }>(sql`
    SELECT id FROM (${appAccessForUser(userId)}) AS access WHERE app_role IS NOT NULL
  `);
  return rows.map((row) => row.id);
}

export async function updateAppMemberRole(
  appId: string,
  userId: string,
  appRole: AppMemberRole,
): Promise<AppMember | undefined> {
  const [member] = await getDb()
    .update(appMembers)
    .set({ appRole })
    .where(and(eq(appMembers.appId, appId), eq(appMembers.userId, userId)))
    .returning();
  return member;
}

export async function deleteAppMember(appId: string, userId: string): Promise<boolean> {
  const deleted = await getDb()
    .delete(appMembers)
    .where(and(eq(appMembers.appId, appId), eq(appMembers.userId, userId)))
    .returning({ userId: appMembers.userId });
  return deleted.length > 0;
}

export async function countAppAdmins(appId: string): Promise<number> {
  const rows = await getDb()
    .select({ userId: appMembers.userId })
    .from(appMembers)
    .where(and(eq(appMembers.appId, appId), eq(appMembers.appRole, "admin")));
  return rows.length;
}

export async function listAppMembersByAppIds(appIds: string[]): Promise<AppMember[]> {
  if (appIds.length === 0) return [];
  return getDb().select().from(appMembers).where(inArray(appMembers.appId, appIds));
}
