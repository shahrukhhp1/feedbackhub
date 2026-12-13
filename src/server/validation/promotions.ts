import { z } from "zod";

export const promotionPlatformSchema = z.enum(["android", "ios", "web"]);
export type PromotionPlatform = z.infer<typeof promotionPlatformSchema>;
export const promotionDraftPlatformSchema = z.enum([...promotionPlatformSchema.options, "all"]);

export const organizationNameSchema = z.object({
  name: z.string().trim().min(1).max(60),
}).strict();

export const organizationAssignmentSchema = z.object({
  organizationId: z.uuid().nullable(),
}).strict();

export const promotionPublicationSchema = z.object({
  isPublished: z.boolean(),
}).strict();

function parseHttpsUrl(value: string): URL | undefined {
  const url = URL.parse(value);
  if (url?.protocol === "https:" && !url.username && !url.password && !url.port) {
    return url;
  }
}

export const promotionUrlSchema = z.string().trim().max(2048)
  .refine((value) => parseHttpsUrl(value) !== undefined, "Use a valid HTTPS URL");

export function promotionDetailsSchema() {
  return z.object({
    promotedAppId: z.uuid(),
    audienceAppId: z.uuid().nullable(),
    platform: promotionDraftPlatformSchema,
    storeUrl: promotionUrlSchema,
    iconUrl: promotionUrlSchema.nullable(),
    imageUrl: promotionUrlSchema.nullable(),
    text: z.string().trim().min(1).max(500).nullable(),
  }).strict().superRefine((promotion, context) => {
    if (promotion.audienceAppId === promotion.promotedAppId) {
      context.addIssue({
        code: "custom",
        path: ["audienceAppId"],
        message: "Choose a receiving app other than the promoted app",
      });
    }
  });
}

export type PromotionDetailsInput = z.infer<ReturnType<typeof promotionDetailsSchema>>;
