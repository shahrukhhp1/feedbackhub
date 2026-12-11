import type { NextRequest } from "next/server";
import { handleMobileRoute } from "@/server/api/handler";
import { getPromotionCatalog } from "@/server/services/promotions.service";

export async function GET(request: NextRequest) {
  const response = await handleMobileRoute(request, "promotions", ({ app, installation }) =>
    getPromotionCatalog(app.id, installation.platform),
  );
  response.headers.set("Cache-Control", "no-store");
  return response;
}
