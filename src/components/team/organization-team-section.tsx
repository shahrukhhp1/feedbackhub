"use client";

import { useState, type ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import { adminApi } from "@/lib/admin-api";
import type { OrganizationTeam, OrganizationTeamMember } from "@/lib/admin-types";
import { SERVICE_ERROR_MESSAGE } from "@/lib/error-messages";
import { ORGANIZATION_MEMBER_ROLES, type OrganizationMemberRole } from "@/shared/constants";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";

const roleLabels = { owner: "Owner", admin: "Admin", developer: "Developer", viewer: "Viewer" };

export function OrganizationRoleOptions() {
  return ORGANIZATION_MEMBER_ROLES.map((role) => (
    <option key={role} value={role}>{roleLabels[role]}</option>
  ));
}

export function OrganizationTeamSection({ organization, onChange, accountActions }: {
  organization: OrganizationTeam;
  onChange: () => void;
  accountActions?: (member: OrganizationTeamMember) => ReactNode;
}) {
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<OrganizationMemberRole>("viewer");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<string | null>(null);

  async function update(userId: string, change: { role: OrganizationMemberRole } | { disabled: boolean }) {
    setError(null);
    setBusy(true);
    try {
      await adminApi.updateOrganizationTeamMember(organization.id, userId, change);
      onChange();
    } catch (err) {
      setError(err instanceof Error ? err.message : SERVICE_ERROR_MESSAGE);
    } finally {
      setBusy(false);
    }
  }

  async function invite(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setConfirmation(null);
    setBusy(true);
    try {
      await adminApi.inviteOrganizationTeamMember(organization.id, email.trim(), role);
      setConfirmation(`Invitation sent to ${email.trim()}.`);
      setEmail("");
    } catch (err) {
      setError(err instanceof Error ? err.message : SERVICE_ERROR_MESSAGE);
    } finally {
      setBusy(false);
    }
  }

  return (
    <details className="group rounded-lg border bg-white">
      <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-3 font-medium">
        <ChevronRight className="size-4 group-open:rotate-90" aria-hidden />
        {organization.name}
      </summary>
      <div className="space-y-3 border-t px-4 py-3">
        {organization.canManage && (
          <form className="flex flex-wrap items-center gap-2" onSubmit={(event) => void invite(event)}>
            <Input className="w-auto flex-1" aria-label="Invite by email" placeholder="Email address"
              type="email" value={email} onChange={(event) => setEmail(event.target.value)} required />
            <select aria-label="Invitation role" className="h-9 rounded-md border px-2 text-sm"
              value={role} onChange={(event) => setRole(event.target.value as OrganizationMemberRole)}>
              <OrganizationRoleOptions />
            </select>
            <Button type="submit" disabled={busy}>Send invitation</Button>
          </form>
        )}
        {confirmation && <p role="status" className="text-sm text-gray-600">{confirmation}</p>}
        {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
        {organization.members.length === 0 ? (
          <p className="text-sm text-gray-600">No organization members yet.</p>
        ) : (
          <ul className="divide-y">
            {organization.members.map((member) => (
              <li key={member.userId} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                <div>
                  <p className="font-medium">{member.name}</p>
                  <p className="text-gray-600">{member.email}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {member.accountDisabled && <Badge variant="destructive">Account disabled</Badge>}
                  {member.disabled && <Badge variant="destructive">Access suspended</Badge>}
                  {member.canManage ? (
                    <>
                      <select aria-label={`Organization role for ${member.email}`}
                        className="h-8 rounded-md border px-2" disabled={busy} value={member.role}
                        onChange={(event) => void update(member.userId, { role: event.target.value as OrganizationMemberRole })}>
                        <OrganizationRoleOptions />
                      </select>
                      <Button variant="outline" size="sm" disabled={busy}
                        onClick={() => void update(member.userId, { disabled: !member.disabled })}>
                        {member.disabled ? "Restore access" : "Suspend access"}
                      </Button>
                    </>
                  ) : (
                    <Badge variant="secondary">{roleLabels[member.role]}</Badge>
                  )}
                  {accountActions?.(member)}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </details>
  );
}
