import "server-only";

import { getEnv } from "@/server/env";
import {
  getOrganizationPromotionWorkspace,
  insertPromotionDraft,
  listEligiblePromotions,
  updatePromotionDetails,
  updatePromotionPublication,
} from "@/server/repositories/promotions";
import { logAction } from "@/server/services/audit.service";
import { promotionDetailsSchema, promotionPlatformSchema, type PromotionDetailsInput } from "@/server/validation/promotions";

type PromotionActor = { id: string; role: string };

export function promotionDraftSchema() {
  const env = getEnv();
  return promotionDetailsSchema({
    artwork: new Set(env.PROMOTION_ARTWORK_HOSTS),
    websites: new Set(env.PROMOTION_WEBSITE_HOSTS),
  });
}

export function getPromotionWorkspace(organizationId: string, actor: PromotionActor, promotionId?: string) {
  return getOrganizationPromotionWorkspace(organizationId, actor.role === "superadmin" ? undefined : actor.id, promotionId);
}

export async function createPromotionDraft(
  organizationId: string,
  input: PromotionDetailsInput,
  actor: PromotionActor,
  ipAddress: string,
) {
  const draft = await insertPromotionDraft(
    organizationId,
    input,
    actor.role === "superadmin" ? undefined : actor.id,
  );
  await logAction({
    actorUserId: actor.id,
    action: "promotion.created",
    entityType: "promotion",
    entityId: draft.id,
    metadata: { organizationId, platform: input.platform, promotedAppId: input.promotedAppId },
    ipAddress,
  });
  return draft;
}

export async function editPromotion(
  organizationId: string,
  promotionId: string,
  input: PromotionDetailsInput,
  actor: PromotionActor,
  ipAddress: string,
) {
  const promotion = await updatePromotionDetails(
    organizationId, promotionId, input, actor.role === "superadmin" ? undefined : actor.id,
  );
  await logAction({
    actorUserId: actor.id,
    action: "promotion.updated",
    entityType: "promotion",
    entityId: promotion.id,
    metadata: { organizationId },
    ipAddress,
  });
  return promotion;
}

export async function setPromotionPublication(
  organizationId: string,
  promotionId: string,
  isPublished: boolean,
  actor: PromotionActor,
  ipAddress: string,
) {
  const { promotion, changed } = await updatePromotionPublication(
    organizationId,
    promotionId,
    isPublished,
    actor.role === "superadmin" ? undefined : actor.id,
  );

  if (changed) {
    await logAction({
      actorUserId: actor.id,
      action: isPublished ? "promotion.published" : "promotion.unpublished",
      entityType: "promotion",
      entityId: promotion.id,
      metadata: { organizationId },
      ipAddress,
    });
  }

  return promotion;
}

export async function getPromotionCatalog(receivingAppId: string, installationPlatform: string | null) {
  const platform = promotionPlatformSchema.safeParse(installationPlatform);
  const items = platform.success ? await listEligiblePromotions(receivingAppId, platform.data) : [];
  return { items };
}
