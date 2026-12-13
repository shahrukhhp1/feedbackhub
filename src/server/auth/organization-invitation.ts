import { z } from "zod";
import { hashToken } from "@/server/security/crypto";
import { ORGANIZATION_MEMBER_ROLES } from "@/shared/constants";

export const invitationTokenSchema = z.string().regex(/^[A-Za-z0-9_-]{43}$/);

export const invitationSchema = z.object({
  organizationId: z.uuid(),
  email: z.email(),
  role: z.enum(ORGANIZATION_MEMBER_ROLES),
  invitedBy: z.string(),
});

export function invitationIdentifier(token: string) {
  return `organization-invite:${hashToken(token)}`;
}
