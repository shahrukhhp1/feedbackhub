import type { NextRequest } from "next/server";
import { handleAdminRequest } from "@/server/api/handler";
import { requireSession } from "@/server/auth/session";
import { listAppCreationOrganizations } from "@/server/repositories/apps";

export function GET(request: NextRequest) {
  return handleAdminRequest(request, async () => {
    const { user } = await requireSession();
    return { items: await listAppCreationOrganizations(user.id, user.role) };
  });
}
