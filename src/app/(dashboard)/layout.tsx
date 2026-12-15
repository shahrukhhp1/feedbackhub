import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import { getSession } from "@/server/auth/session";
import { getInboxUnansweredCount } from "@/server/services/inbox.service";

export const metadata: Metadata = { robots: { index: false } };

export const dynamic = "force-dynamic";

export default async function DashboardLayout({ children }: LayoutProps<"/">) {
  const session = await getSession();

  if (!session?.user) {
    redirect("/login");
  }

  if (session.user.mustChangePassword) {
    redirect("/change-password");
  }

  const inboxCount = session.user.disabledAt
    ? 0
    : await getInboxUnansweredCount(session.user.id, session.user.role ?? "viewer").catch(() => 0);
  return <DashboardShell user={session.user} inboxCount={inboxCount}>{children}</DashboardShell>;
}
