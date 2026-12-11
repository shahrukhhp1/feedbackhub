import type { NextRequest } from "next/server";
import { z } from "zod";
import { ApiError } from "@/server/api/errors";
import { handleAdminRequest } from "@/server/api/handler";
import { parseBody } from "@/server/api/request";
import { requireRole } from "@/server/auth/session";
import { addOrganizationMember } from "@/server/services/organization-members.service";

const addMemberSchema = z.object({ email: z.email().max(320) }).strict();

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ organizationId: string }> },
) {
  return handleAdminRequest(request, async ({ clientIp }) => {
    const { user } = await requireRole(["admin", "superadmin"]);
    const organizationId = z.uuid().safeParse((await params).organizationId);
    if (!organizationId.success) throw ApiError.validation("Invalid organization ID");

    const { email } = await parseBody(request, addMemberSchema);
    return addOrganizationMember(organizationId.data, email, user, clientIp);
  });
}
