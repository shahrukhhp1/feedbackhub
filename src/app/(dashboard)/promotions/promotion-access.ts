import "server-only";

import { redirect } from "next/navigation";
import { getSession } from "@/server/auth/session";
import { listOrganizations } from "@/server/repositories/organizations";

export async function getPromotionDashboardUser() {
  const session = await getSession();
  if (!session?.user) redirect("/login");
  const { user } = session;
  if (user.mustChangePassword) redirect("/change-password");
  if (user.disabledAt || (user.role !== "admin" && user.role !== "superadmin")) redirect("/dashboard");
  return { id: user.id, role: user.role };
}

export function listPromotionOrganizations(user: Awaited<ReturnType<typeof getPromotionDashboardUser>>) {
  return listOrganizations(user.role === "superadmin" ? undefined : user.id, true);
}
