import "server-only";

import { headers } from "next/headers";
import { cache } from "react";
import { auth } from "@/server/auth";
import { ApiError } from "@/server/errors";
import type { Role } from "@/shared/constants";
import { recordSiteActivity } from "@/server/site-activity";

export const getSession = cache(async () => {
  const requestHeaders = await headers();
  const session = await auth.api.getSession({ headers: requestHeaders });
  const activityPath = requestHeaders.get("x-fh-count-activity");
  if (session?.user?.id && !session.user.disabledAt && (activityPath === "1" || activityPath?.startsWith("/"))) {
    recordSiteActivity("users", session.user.id, activityPath.startsWith("/") ? activityPath : undefined);
  }
  return session;
});

export async function requireSession() {
  const session = await getSession();

  if (!session?.user?.id) {
    throw new ApiError("UNAUTHORIZED", "Authentication required");
  }

  if (session.user.disabledAt) {
    throw new ApiError("FORBIDDEN", "Account is disabled");
  }

  return session as typeof session & {
    user: typeof session.user & { id: string; role: Role };
  };
}

export async function requireRole(roles: Role[]) {
  const session = await requireSession();
  const userRole = session.user.role as Role;

  if (!roles.includes(userRole)) {
    throw new ApiError("FORBIDDEN", "Insufficient permissions");
  }

  return session;
}
