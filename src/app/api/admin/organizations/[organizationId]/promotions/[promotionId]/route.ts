import type { NextRequest } from "next/server";
import { z } from "zod";
import { ApiError } from "@/server/api/errors";
import { handleAdminRequest } from "@/server/api/handler";
import { parseBody } from "@/server/api/request";
import { requireRole } from "@/server/auth/session";
import { editPromotion, promotionDraftSchema } from "@/server/services/promotions.service";

const pathSchema = z.object({ organizationId: z.uuid(), promotionId: z.uuid() });

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ organizationId: string; promotionId: string }> },
) {
  return handleAdminRequest(request, async ({ clientIp }) => {
    const { user } = await requireRole(["admin", "superadmin"]);
    const path = pathSchema.safeParse(await params);
    if (!path.success) throw ApiError.validation("Invalid organization or promotion ID");

    const input = await parseBody(request, promotionDraftSchema());
    return editPromotion(path.data.organizationId, path.data.promotionId, input, user, clientIp);
  });
}
