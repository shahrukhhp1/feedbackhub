import type { NextRequest } from "next/server";
import { z } from "zod";
import { ApiError } from "@/server/api/errors";
import { handleAdminRequest } from "@/server/api/handler";
import { parseBody } from "@/server/api/request";
import { requireRole } from "@/server/auth/session";
import { updateTeamAdminVip } from "@/server/services/team.service";

const vipSchema = z.object({ isVip: z.boolean() }).strict();

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ userId: string }> },
) {
  return handleAdminRequest(request, async ({ clientIp }) => {
    const session = await requireRole(["superadmin"]);
    const userId = (await params).userId.trim();
    if (!userId) throw ApiError.validation("Invalid user ID");

    const { isVip } = await parseBody(request, vipSchema);
    return updateTeamAdminVip(userId, isVip, session.user.id, clientIp);
  });
}
