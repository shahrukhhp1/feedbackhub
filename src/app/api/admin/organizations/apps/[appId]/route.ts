import type { NextRequest } from "next/server";
import { z } from "zod";
import { ApiError } from "@/server/api/errors";
import { handleAdminRequest } from "@/server/api/handler";
import { parseBody } from "@/server/api/request";
import { requireRole } from "@/server/auth/session";
import { assignAppOrganization } from "@/server/services/organizations.service";
import { organizationAssignmentSchema } from "@/server/validation/promotions";

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ appId: string }> },
) {
  return handleAdminRequest(request, async ({ clientIp }) => {
    const session = await requireRole(["superadmin"]);
    const appId = z.uuid().safeParse((await params).appId);
    if (!appId.success) throw ApiError.validation("Invalid app ID");

    const { organizationId } = await parseBody(request, organizationAssignmentSchema);
    return assignAppOrganization(appId.data, organizationId, session.user.id, clientIp);
  });
}
