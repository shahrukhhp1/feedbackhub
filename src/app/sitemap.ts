import type { MetadataRoute } from "next";

export default function sitemap(): MetadataRoute.Sitemap {
  const siteUrl = process.env.APP_BASE_URL ?? "http://localhost:3000";
  return ["/", "/features", "/developers"].map((path) => ({
    url: new URL(path, siteUrl).href,
  }));
}
