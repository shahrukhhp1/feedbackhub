import { z } from "zod";

export const promotionPlatformSchema = z.enum(["android", "ios", "web"]);
export type PromotionPlatform = z.infer<typeof promotionPlatformSchema>;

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

export function promotionDetailsSchema(hosts: {
  artwork: ReadonlySet<string>;
  websites: ReadonlySet<string>;
}) {
  const artworkUrl = z.string().trim().max(2048).refine((value) => {
    const url = parseHttpsUrl(value);
    return url !== undefined && hosts.artwork.has(url.hostname);
  }, "Use an HTTPS URL on an approved artwork host");

  return z.object({
    promotedAppId: z.uuid(),
    audienceAppId: z.uuid().nullable(),
    platform: promotionPlatformSchema,
    storeUrl: z.string().trim().max(2048),
    iconUrl: artworkUrl.nullable(),
    imageUrl: artworkUrl.nullable(),
    text: z.string().trim().min(1).max(500).nullable(),
  }).strict().superRefine((promotion, context) => {
    if (promotion.audienceAppId === promotion.promotedAppId) {
      context.addIssue({
        code: "custom",
        path: ["audienceAppId"],
        message: "Choose a receiving app other than the promoted app",
      });
    }

    const destination = parseHttpsUrl(promotion.storeUrl);
    let validDestination = false;
    if (destination) {
      switch (promotion.platform) {
        case "android":
          validDestination = destination.hostname === "play.google.com" &&
            destination.pathname === "/store/apps/details" &&
            Boolean(destination.searchParams.get("id"));
          break;
        case "ios":
          validDestination = destination.hostname === "apps.apple.com" &&
            /^\/(?:[a-z]{2}\/)?app\/(?:[^/]+\/)?id\d+\/?$/i.test(destination.pathname);
          break;
        case "web":
          validDestination = hosts.websites.has(destination.hostname);
          break;
      }
    }
    if (!validDestination) {
      context.addIssue({
        code: "custom",
        path: ["storeUrl"],
        message: "Use an approved HTTPS destination for the selected platform",
      });
    }
  });
}

export type PromotionDetailsInput = z.infer<ReturnType<typeof promotionDetailsSchema>>;
