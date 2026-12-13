import type { NextRequest } from "next/server";
import { z } from "zod";
import { ApiError } from "@/server/api/errors";
import { handleAdminRequest } from "@/server/api/handler";
import { parseBody } from "@/server/api/request";
import { requireRole, requireSession } from "@/server/auth/session";
import { checkIpRateLimit } from "@/server/security/rate-limit";
import {
  inviteOrganizationTeamMember,
  listOrganizationTeams,
  moveOrganizationTeamMember,
  updateOrganizationTeamMember,
} from "@/server/services/organization-team.service";
import { ORGANIZATION_MEMBER_ROLES } from "@/shared/constants";

const role = z.enum(ORGANIZATION_MEMBER_ROLES);
const target = { organizationId: z.uuid(), userId: z.string().min(1) };
const memberChange = z.union([
  z.strictObject({ ...target, role }),
  z.strictObject({ ...target, disabled: z.boolean() }),
]);
const invitation = z.strictObject({ organizationId: z.uuid(), email: z.email().max(320), role });
const move = z.strictObject({ userId: z.string().min(1), from: z.uuid().nullable(), to: z.uuid(), role });

export function GET(request: NextRequest) {
  return handleAdminRequest(request, async () => {
    const { user } = await requireSession();
    return { items: await listOrganizationTeams(user) };
  });
}

export function PATCH(request: NextRequest) {
  return handleAdminRequest(request, async () => {
    const { user } = await requireSession();
    const { organizationId, userId, ...change } = await parseBody(request, memberChange);
    return updateOrganizationTeamMember(organizationId, userId, change, user);
  });
}

export function POST(request: NextRequest) {
  return handleAdminRequest(request, async () => {
    const { user } = await requireSession();
    const { organizationId, email, role } = await parseBody(request, invitation);
    const rateLimit = checkIpRateLimit(user.id, "organization-invitations", { maxRequests: 20, windowMs: 60_000 });
    if (!rateLimit.allowed) throw ApiError.rateLimited("Too many invitations. Please wait a moment and try again.");
    return inviteOrganizationTeamMember(organizationId, email, role, user);
  });
}

export function PUT(request: NextRequest) {
  return handleAdminRequest(request, async () => {
    const { user } = await requireRole(["superadmin"]);
    const { userId, from, to, role } = await parseBody(request, move);
    return moveOrganizationTeamMember(userId, from, to, role, user);
  });
}
