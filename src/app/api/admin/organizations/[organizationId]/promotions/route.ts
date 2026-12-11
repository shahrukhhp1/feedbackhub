import type { NextRequest } from "next/server";
import { z } from "zod";
import { ApiError } from "@/server/api/errors";
import { handleAdminRequest } from "@/server/api/handler";
import { parseBody } from "@/server/api/request";
import { requireRole } from "@/server/auth/session";
import { createPromotionDraft, promotionDraftSchema } from "@/server/services/promotions.service";

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ organizationId: string }> },
) {
  return handleAdminRequest(request, async ({ clientIp }) => {
    const { user } = await requireRole(["admin", "superadmin"]);
    const organizationId = z.uuid().safeParse((await params).organizationId);
    if (!organizationId.success) throw ApiError.validation("Invalid organization ID");

    const input = await parseBody(request, promotionDraftSchema());
    return createPromotionDraft(organizationId.data, input, user, clientIp);
  });
}
