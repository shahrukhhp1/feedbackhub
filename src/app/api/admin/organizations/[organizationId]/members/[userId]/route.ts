import type { NextRequest } from "next/server";
import { z } from "zod";
import { ApiError } from "@/server/api/errors";
import { handleAdminRequest } from "@/server/api/handler";
import { requireRole } from "@/server/auth/session";
import { removeOrganizationMember } from "@/server/services/organization-members.service";

const pathSchema = z.object({ organizationId: z.uuid(), userId: z.string().trim().min(1) });

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ organizationId: string; userId: string }> },
) {
  return handleAdminRequest(request, async ({ clientIp }) => {
    const { user } = await requireRole(["admin", "superadmin"]);
    const path = pathSchema.safeParse(await params);
    if (!path.success) throw ApiError.validation("Invalid organization or user ID");
    return removeOrganizationMember(path.data.organizationId, path.data.userId, user, clientIp);
  });
}
