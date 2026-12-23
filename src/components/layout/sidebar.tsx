"use client";

import type React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Activity,
  Building2,
  ClipboardList,
  FileText,
  Inbox,
  LayoutDashboard,
  Megaphone,
  MessageSquare,
  Plug,
  ScrollText,
  Settings,
  Smartphone,
  Users,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { Role } from "@/shared/constants";

type NavItem = {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  superadminOnly?: boolean;
  adminOnly?: boolean;
};

const navItems: NavItem[] = [
  { href: "/dashboard", label: "Overview", icon: LayoutDashboard },
  { href: "/inbox", label: "Inbox", icon: Inbox },
  { href: "/questions", label: "Questions", icon: MessageSquare },
  { href: "/integration", label: "Integration", icon: Plug },
  { href: "/apps", label: "Apps", icon: Smartphone },
  { href: "/organizations", label: "Organizations", icon: Building2, adminOnly: true },
  { href: "/promotions", label: "Promotions", icon: Megaphone, adminOnly: true },
  { href: "/answers", label: "Answers", icon: ClipboardList },
  { href: "/team", label: "Team", icon: Users },
  { href: "/audit-log", label: "Audit log", icon: ScrollText, superadminOnly: true },
  { href: "/site-activity", label: "Site Activity", icon: Activity },
  { href: "/settings", label: "Settings", icon: Settings },
];

function NavLinks({
  role,
  inboxCount,
  onNavigate,
}: {
  role: Role;
  inboxCount: number;
  onNavigate?: () => void;
}) {
  const pathname = usePathname();

  return (
    <nav className="flex flex-col gap-0.5 p-3">
      {navItems.map((item) => {
        if (item.adminOnly && role === "viewer") return null;
        if (item.superadminOnly && role !== "superadmin") return null;
        const isActive =
          item.href === "/dashboard"
            ? pathname === "/dashboard"
            : pathname === item.href || pathname.startsWith(`${item.href}/`);
        const Icon = item.icon;

        return (
          <Link
            key={item.href}
            href={item.href}
            prefetch={item.href === "/settings" ? false : undefined}
            onClick={onNavigate}
            className={cn(
              "flex items-center gap-2.5 rounded-md px-3 py-2 text-sm font-medium transition-colors",
              isActive
                ? "bg-blue-50 text-blue-700"
                : "text-gray-600 hover:bg-gray-50 hover:text-gray-900",
            )}
          >
            <Icon className="h-4 w-4 shrink-0" />
            {item.label}
            {item.href === "/inbox" && inboxCount > 0 ? (
              <span className="ml-auto rounded-full bg-red-600 px-2 text-xs leading-5 text-white">
                <span className="sr-only">Conversations awaiting a reply </span>
                {inboxCount}
              </span>
            ) : null}
          </Link>
        );
      })}
    </nav>
  );
}

export function Sidebar({
  role,
  inboxCount,
  mobileOpen,
  onMobileClose,
}: {
  role: Role;
  inboxCount: number;
  mobileOpen: boolean;
  onMobileClose: () => void;
}) {
  return (
    <>
      {mobileOpen ? (
        <button
          type="button"
          aria-label="Close navigation"
          className="fixed inset-0 z-40 bg-black/40 lg:hidden"
          onClick={onMobileClose}
        />
      ) : null}

      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-50 flex w-56 flex-col border-r border-gray-200 bg-white transition-transform lg:static lg:translate-x-0",
          mobileOpen ? "translate-x-0" : "-translate-x-full",
        )}
      >
        <div className="flex h-14 items-center justify-between border-b border-gray-200 px-4">
          <Link href="/dashboard" className="flex items-center gap-2 font-semibold text-gray-900">
            <FileText className="h-5 w-5 text-blue-600" />
            Feedback Hub
          </Link>
          <button
            type="button"
            className="rounded-md p-1 text-gray-500 hover:bg-gray-100 lg:hidden"
            onClick={onMobileClose}
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <NavLinks role={role} inboxCount={inboxCount} onNavigate={onMobileClose} />
      </aside>
    </>
  );
}
