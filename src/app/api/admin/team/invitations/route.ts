import type { NextRequest } from "next/server";
import { z } from "zod";
import { handleAdminRequest } from "@/server/api/handler";
import { parseBody } from "@/server/api/request";
import { invitationTokenSchema } from "@/server/auth/organization-invitation";
import { requireSession } from "@/server/auth/session";
import { acceptOrganizationInvitation } from "@/server/services/organization-team.service";

export function POST(request: NextRequest) {
  return handleAdminRequest(request, async () => {
    const { user } = await requireSession();
    const { token } = await parseBody(request, z.strictObject({ token: invitationTokenSchema }));
    return acceptOrganizationInvitation(token, user.id);
  });
}
