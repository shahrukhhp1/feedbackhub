import { and, asc, desc, DrizzleQueryError, eq, inArray, isNotNull, isNull, ne, or, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import postgres from "postgres";
import { ApiError } from "@/server/api/errors";
import { getDb, type Database } from "@/server/db";
import { apps, organizations, promotions } from "@/server/db/schema";
import { canAccessOrganizationPromotions } from "./organizations";
import type { PromotionDetailsInput, PromotionPlatform } from "@/server/validation/promotions";

function organizationScope(organizationId: string, actorUserId?: string): SQL | undefined {
  return and(
    eq(organizations.id, organizationId),
    actorUserId === undefined ? undefined : canAccessOrganizationPromotions(actorUserId),
  );
}

async function lockPromotionOrganization(
  tx: Parameters<Parameters<Database["transaction"]>[0]>[0],
  organizationId: string,
  actorUserId?: string,
) {
  const [locked] = await tx.select({ id: organizations.id }).from(organizations)
    .where(eq(organizations.id, organizationId)).for("share");
  if (!locked) return false;
  if (actorUserId === undefined) return true;

  const [allowed] = await tx.select({ id: organizations.id }).from(organizations)
    .where(organizationScope(organizationId, actorUserId));
  return allowed !== undefined;
}

export async function getOrganizationPromotionWorkspace(
  organizationId: string,
  actorUserId?: string,
  promotionId?: string,
) {
  const db = getDb();
  const scope = organizationScope(organizationId, actorUserId);
  const [organization] = await db.select({ id: organizations.id, name: organizations.name, ownerUserId: organizations.ownerUserId })
    .from(organizations).where(scope);
  if (!organization) return null;

  const [organizationApps, items] = await Promise.all([
    db.select({ id: apps.id, name: apps.name, slug: apps.slug }).from(apps)
      .innerJoin(organizations, eq(organizations.id, apps.organizationId))
      .where(scope).orderBy(asc(apps.name), asc(apps.id)),
    db.select({
      id: promotions.id,
      promotedAppId: promotions.promotedAppId,
      audienceAppId: promotions.audienceAppId,
      platform: promotions.platform,
      isPublished: promotions.isPublished,
      storeUrl: promotions.storeUrl,
      iconUrl: promotions.iconUrl,
      imageUrl: promotions.imageUrl,
      text: promotions.text,
    }).from(promotions).innerJoin(organizations, eq(organizations.id, promotions.organizationId))
      .where(and(scope, promotionId === undefined ? undefined : eq(promotions.id, promotionId)))
      .orderBy(desc(promotions.createdAt), asc(promotions.id)),
  ]);
  return { organization, apps: organizationApps, items };
}

async function lockPromotionApps(
  tx: Parameters<Parameters<Database["transaction"]>[0]>[0],
  organizationId: string,
  input: PromotionDetailsInput,
) {
  const appIds = [input.promotedAppId];
  if (input.audienceAppId !== null) appIds.push(input.audienceAppId);
  const selectedApps = await tx.select({ id: apps.id }).from(apps)
    .where(and(eq(apps.organizationId, organizationId), inArray(apps.id, appIds)))
    .orderBy(asc(apps.id)).for("key share");
  if (selectedApps.length !== appIds.length) {
    throw ApiError.validation("Choose apps assigned to this organization");
  }
}

export async function insertPromotionDraft(
  organizationId: string,
  input: PromotionDetailsInput,
  actorUserId?: string,
) {
  return getDb().transaction(async (tx) => {
    if (!(await lockPromotionOrganization(tx, organizationId, actorUserId))) {
      throw ApiError.notFound("Organization not found");
    }

    await lockPromotionApps(tx, organizationId, input);

    const [draft] = await tx.insert(promotions).values({
      ...input,
      organizationId,
      isPublished: false,
    }).onConflictDoNothing().returning({ id: promotions.id });
    if (!draft) {
      throw ApiError.conflict("A promotion for this app, platform, and audience already exists");
    }
    return draft;
  });
}

export async function updatePromotionDetails(
  organizationId: string,
  promotionId: string,
  input: PromotionDetailsInput,
  actorUserId?: string,
) {
  try {
    return await getDb().transaction(async (tx) => {
      if (!(await lockPromotionOrganization(tx, organizationId, actorUserId))) {
        throw ApiError.notFound("Promotion not found");
      }

      await lockPromotionApps(tx, organizationId, input);
      const [updated] = await tx.update(promotions).set(input)
        .where(and(eq(promotions.organizationId, organizationId), eq(promotions.id, promotionId)))
        .returning({ id: promotions.id, isPublished: promotions.isPublished });
      if (!updated) throw ApiError.notFound("Promotion not found");
      return updated;
    });
  } catch (error) {
    const cause = error instanceof DrizzleQueryError ? error.cause : error;
    if (cause instanceof postgres.PostgresError && cause.code === "23505" &&
        (cause.constraint_name === "promotions_general_unique" || cause.constraint_name === "promotions_targeted_unique")) {
      throw ApiError.conflict("A promotion for this app, platform, and audience already exists");
    }
    throw error;
  }
}

export async function updatePromotionPublication(
  organizationId: string,
  promotionId: string,
  isPublished: boolean,
  actorUserId?: string,
) {
  return getDb().transaction(async (tx) => {
    if (!(await lockPromotionOrganization(tx, organizationId, actorUserId))) {
      throw ApiError.notFound("Promotion not found");
    }
    const [current] = await tx.select({
      id: promotions.id,
      isPublished: promotions.isPublished,
    }).from(promotions)
      .where(and(eq(promotions.organizationId, organizationId), eq(promotions.id, promotionId)))
      .for("update");
    if (!current) throw ApiError.notFound("Promotion not found");
    if (current.isPublished === isPublished) return { promotion: current, changed: false };

    const [promotion] = await tx.update(promotions).set({ isPublished })
      .where(and(eq(promotions.organizationId, organizationId), eq(promotions.id, promotionId)))
      .returning({ id: promotions.id, isPublished: promotions.isPublished });
    return { promotion, changed: true };
  });
}

export async function listEligiblePromotions(receivingAppId: string, platform: PromotionPlatform | "all") {
  const db = getDb();
  const receiver = alias(apps, "receiver");
  const destination = alias(apps, "destination");

  const eligible = db.selectDistinctOn([destination.id], {
    appId: destination.id,
    name: destination.name,
    storeUrl: promotions.storeUrl,
    iconUrl: promotions.iconUrl,
    imageUrl: promotions.imageUrl,
    text: promotions.text,
  }).from(receiver)
    .innerJoin(promotions, eq(promotions.organizationId, receiver.organizationId))
    .innerJoin(destination, and(
      eq(destination.id, promotions.promotedAppId),
      eq(destination.organizationId, receiver.organizationId),
    ))
    .where(and(
      eq(receiver.id, receivingAppId),
      eq(receiver.status, "active"),
      eq(destination.status, "active"),
      ne(destination.id, receiver.id),
      platform === "all" ? eq(promotions.platform, "all") : inArray(promotions.platform, [platform, "all"]),
      eq(promotions.isPublished, true),
      or(isNull(promotions.audienceAppId), eq(promotions.audienceAppId, receiver.id)),
    ))
    .orderBy(
      asc(destination.id),
      desc(isNotNull(promotions.audienceAppId)),
      desc(eq(promotions.platform, platform)),
    )
    .as("eligible_promotions");

  return db.select().from(eligible).orderBy(asc(eligible.name), asc(eligible.appId));
}
