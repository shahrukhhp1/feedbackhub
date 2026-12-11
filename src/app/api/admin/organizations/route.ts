import type { NextRequest } from "next/server";
import { handleAdminRequest } from "@/server/api/handler";
import { parseBody } from "@/server/api/request";
import { requireRole } from "@/server/auth/session";
import { listOrganizations } from "@/server/repositories/organizations";
import { createOrganization } from "@/server/services/organizations.service";
import { organizationNameSchema } from "@/server/validation/promotions";

export async function GET(request: NextRequest) {
  return handleAdminRequest(request, async () => {
    const session = await requireRole(["admin", "superadmin"]);
    const items = await listOrganizations(session.user.role === "admin" ? session.user.id : undefined);
    return { items };
  });
}

export async function POST(request: NextRequest) {
  return handleAdminRequest(request, async ({ clientIp }) => {
    const session = await requireRole(["admin", "superadmin"]);
    const { name } = await parseBody(request, organizationNameSchema);
    return createOrganization(name, session.user.id, clientIp);
  });
}
