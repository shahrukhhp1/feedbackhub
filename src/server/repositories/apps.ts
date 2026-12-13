import { and, count, desc, eq, inArray, lt, or, sql } from "drizzle-orm";
import { getDb } from "@/server/db";
import { apps, user } from "@/server/db/schema";
import { ApiError } from "@/server/api/errors";
import { createAppMember } from "./app-members";
import { appLimit, assertAppCapacity, lockOrganizationOwner } from "./organization-quotas";
import type { CursorPage } from "./types";

export type App = typeof apps.$inferSelect;
export type NewApp = typeof apps.$inferInsert;

export type AppPublic = Pick<App, keyof typeof publicAppColumns>;

const publicAppColumns = {
  id: apps.id,
  name: apps.name,
  slug: apps.slug,
  clientKey: apps.clientKey,
  status: apps.status,
  createdBy: apps.createdBy,
  createdAt: apps.createdAt,
  updatedAt: apps.updatedAt,
};

function appCreationScope(userId: string, role: string) {
  return sql`(
    (${role === "admin"} AND org.owner_user_id = ${userId})
    OR EXISTS (
      SELECT 1 FROM organization_members AS member
      WHERE member.organization_id = org.id AND member.user_id = ${userId}
        AND member.role IN ('admin', 'developer') AND member.disabled_at IS NULL
    )
  )`;
}

export async function listAppCreationOrganizations(userId: string, role: string) {
  const rows = await getDb().execute<{ id: string; name: string }>(sql`
    SELECT org.id, org.name FROM organizations AS org
    WHERE ${appCreationScope(userId, role)}
    ORDER BY org.name, org.id
  `);
  return [...rows];
}

export async function listAppCreationQuotas(userId: string, role: string) {
  const rows = await getDb().execute<{
    organizationNames: string[];
    used: number;
    ownerRole: string | null;
    isVip: boolean | null;
  }>(sql`
    WITH quota_groups AS (
      SELECT org.owner_user_id,
        CASE WHEN org.owner_user_id IS NULL THEN org.id END AS unowned_organization_id,
        array_agg(org.name ORDER BY org.name, org.id) AS organization_names
      FROM organizations AS org
      WHERE ${appCreationScope(userId, role)}
      GROUP BY org.owner_user_id, CASE WHEN org.owner_user_id IS NULL THEN org.id END
    )
    SELECT quota.organization_names AS "organizationNames",
      owner.role AS "ownerRole", owner.is_vip AS "isVip",
      (
        SELECT count(*)::integer
        FROM apps AS app
        JOIN organizations AS org ON org.id = app.organization_id
        WHERE org.owner_user_id = quota.owner_user_id OR org.id = quota.unowned_organization_id
      ) AS used
    FROM quota_groups AS quota
    LEFT JOIN "user" AS owner ON owner.id = quota.owner_user_id
    ORDER BY quota.organization_names
  `);

  return rows.map(({ organizationNames, used, ownerRole, isVip }) => ({
    organizationNames,
    used,
    limit: ownerRole === "superadmin" ? null : appLimit(isVip === true),
  }));
}

export async function countAllApps(): Promise<number> {
  const [row] = await getDb().select({ total: count() }).from(apps);
  return row.total;
}

export async function createApp(data: NewApp & { createdBy: string }): Promise<AppPublic> {
  return getDb().transaction(async (tx) => {
    let initialAdminId: string | null;
    if (!data.organizationId) {
      const actor = await lockOrganizationOwner(tx, data.createdBy);
      if (!actor || actor.disabledAt) throw ApiError.forbidden();
      if (actor.role !== "superadmin") {
        if (actor.role === "admin") throw ApiError.validation("Choose an organization before creating an app");
        throw ApiError.forbidden();
      }
      initialAdminId = actor.id;
    } else {
      const [organization] = await tx.execute<{ owner_id: string | null }>(sql`
        SELECT owner_user_id AS owner_id FROM organizations WHERE id = ${data.organizationId} FOR NO KEY UPDATE
      `);
      if (!organization) throw ApiError.notFound("Organization not found");

      const accounts = await tx.select({
        id: user.id, role: user.role, isVip: user.isVip, disabledAt: user.disabledAt,
      }).from(user).where(inArray(user.id, [data.createdBy, ...(organization.owner_id ? [organization.owner_id] : [])]))
        .orderBy(user.id).for("update");
      const actor = accounts.find(({ id }) => id === data.createdBy);
      if (!actor || actor.disabledAt) throw ApiError.forbidden();

      if (actor.role === "superadmin") {
        initialAdminId = actor.id;
      } else {
        const [allowed] = await tx.execute(sql`
          SELECT 1 FROM organizations AS org
          WHERE org.id = ${data.organizationId} AND ${appCreationScope(actor.id, actor.role)}
        `);
        if (!allowed) throw ApiError.forbidden("You do not have permission to create apps in this organization");

        const owner = accounts.find(({ id }) => id === organization.owner_id);
        if (owner) {
          if (owner.role !== "superadmin") await assertAppCapacity(tx, owner);
        } else {
          const limit = appLimit(false);
          const [atCapacity] = await tx.execute(sql`
            SELECT 1 FROM apps WHERE organization_id = ${data.organizationId} LIMIT 1 OFFSET ${limit - 1}
          `);
          if (atCapacity) throw ApiError.conflict(`This organization has reached its limit of ${limit} apps`);
        }
        initialAdminId = owner?.id ?? null;
      }
    }

    const [app] = await tx.insert(apps).values(data)
      .onConflictDoNothing({ target: apps.slug }).returning(publicAppColumns);
    if (!app) throw ApiError.conflict("An app with this slug already exists");
    if (initialAdminId) {
      await createAppMember({
        appId: app.id,
        userId: initialAdminId,
        appRole: "admin",
        createdBy: data.createdBy,
      }, tx);
    }
    return app;
  });
}

export async function getAppById(id: string): Promise<AppPublic | undefined> {
  const [app] = await getDb()
    .select(publicAppColumns)
    .from(apps)
    .where(eq(apps.id, id))
    .limit(1);
  return app;
}

export async function listApps(): Promise<AppPublic[]> {
  return getDb().select(publicAppColumns).from(apps).orderBy(apps.name);
}

export type ListAppsFilters = {
  status?: string;
  cursor?: string;
  limit?: number;
  appIds?: string[];
};

function encodeAppCursor(updatedAt: Date, id: string): string {
  return `${updatedAt.getTime()}:${id}`;
}

function decodeAppCursor(cursor: string): { updatedAt: Date; id: string } {
  const separatorIndex = cursor.indexOf(":");
  return {
    updatedAt: new Date(Number(cursor.slice(0, separatorIndex))),
    id: cursor.slice(separatorIndex + 1),
  };
}

export async function listAppsPaginated(
  filters: ListAppsFilters = {},
): Promise<CursorPage<AppPublic>> {
  const limit = filters.limit ?? 20;
  const conditions = [];

  if (filters.status) {
    conditions.push(eq(apps.status, filters.status));
  }
  if (filters.appIds) {
    if (filters.appIds.length === 0) {
      return { items: [], nextCursor: null };
    }
    conditions.push(inArray(apps.id, filters.appIds));
  }
  if (filters.cursor) {
    const { updatedAt, id } = decodeAppCursor(filters.cursor);
    conditions.push(
      or(
        lt(apps.updatedAt, updatedAt),
        and(eq(apps.updatedAt, updatedAt), lt(apps.id, id)),
      )!,
    );
  }

  const rows = await getDb()
    .select(publicAppColumns)
    .from(apps)
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(apps.updatedAt), desc(apps.id))
    .limit(limit + 1);

  const hasMore = rows.length > limit;
  const items = hasMore ? rows.slice(0, limit) : rows;
  const last = items.at(-1);

  return {
    items,
    nextCursor: hasMore && last ? encodeAppCursor(last.updatedAt, last.id) : null,
  };
}

export async function updateApp(
  id: string,
  data: Partial<Pick<App, "name" | "slug" | "status">>,
): Promise<AppPublic | undefined> {
  const [app] = await getDb()
    .update(apps)
    .set({ ...data, updatedAt: new Date() })
    .where(eq(apps.id, id))
    .returning(publicAppColumns);
  return app;
}

export async function deactivateApp(id: string): Promise<AppPublic | undefined> {
  const [app] = await getDb()
    .update(apps)
    .set({ status: "inactive", updatedAt: new Date() })
    .where(eq(apps.id, id))
    .returning(publicAppColumns);
  return app;
}

export async function rotateClientKey(
  id: string,
  clientKey: string,
): Promise<AppPublic | undefined> {
  const [app] = await getDb()
    .update(apps)
    .set({ clientKey, updatedAt: new Date() })
    .where(eq(apps.id, id))
    .returning(publicAppColumns);
  return app;
}

export async function getAppByIdForAuth(id: string): Promise<App | undefined> {
  const [app] = await getDb().select().from(apps).where(eq(apps.id, id)).limit(1);
  return app;
}
