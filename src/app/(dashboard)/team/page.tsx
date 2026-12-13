"use client";

import { useCallback, useEffect, useState } from "react";
import { Plus } from "lucide-react";
import { authClient } from "@/lib/auth-client";
import { adminApi } from "@/lib/admin-api";
import type { OrganizationTeam, TeamUser } from "@/lib/admin-types";
import { formatDate } from "@/lib/format";
import {
  ADMIN_PASSWORD_MAX_LENGTH,
  ADMIN_PASSWORD_MIN_LENGTH,
  ROLES,
  type OrganizationMemberRole,
  type Role,
} from "@/shared/constants";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { OrganizationRoleOptions, OrganizationTeamSection } from "@/components/team/organization-team-section";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import {
  EmptyState,
  ErrorState,
  LoadingState,
} from "@/components/shared/page-states";

export default function TeamPage() {
  const { data: session } = authClient.useSession();
  const [users, setUsers] = useState<TeamUser[]>([]);
  const [organizations, setOrganizations] = useState<OrganizationTeam[]>([]);
  const [moveUser, setMoveUser] = useState<{ id: string; email: string; from: string | null } | null>(null);
  const [destination, setDestination] = useState("");
  const [destinationRole, setDestinationRole] = useState<OrganizationMemberRole>("viewer");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<TeamUser | null>(null);
  const [confirmDisable, setConfirmDisable] = useState<string | null>(null);
  const [createdCredentials, setCreatedCredentials] = useState<{
    email: string;
    password: string;
  } | null>(null);
  const [createError, setCreateError] = useState<string | null>(null);
  const [passwordUser, setPasswordUser] = useState<TeamUser | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [passwordSaving, setPasswordSaving] = useState(false);
  const [passwordUpdatedFor, setPasswordUpdatedFor] = useState<string | null>(null);
  const [actionLoading, setActionLoading] = useState(false);

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Role>("admin");

  const isSuperadmin = session?.user?.role === "superadmin";

  const load = useCallback(() => Promise.all([
    isSuperadmin ? adminApi.listTeam() : Promise.resolve({ items: [] }),
    adminApi.listOrganizationTeams(),
  ])
    .then(([team, roster]) => {
      setUsers(team.items);
      setOrganizations(roster.items);
      setError(null);
    })
    .catch((err: unknown) => setError(err instanceof Error ? err.message : "Failed to load team"))
    .finally(() => setLoading(false)), [isSuperadmin]);

  useEffect(() => {
    if (session?.user.id) void load();
  }, [load, session?.user.id]);

  async function handleCreate() {
    setCreateError(null);
    setActionLoading(true);
    try {
      const result = await adminApi.createTeamUser({ name, email, role });
      setCreatedCredentials({
        email: result.user.email,
        password: result.temporaryPassword,
      });
      setCreateOpen(false);
      setName("");
      setEmail("");
      setRole("admin");
      await load();
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : "Failed to create user");
    } finally {
      setActionLoading(false);
    }
  }

  function closePasswordDialog() {
    setPasswordUser(null);
    setNewPassword("");
    setPasswordError(null);
  }

  async function handlePasswordUpdate() {
    if (!passwordUser || passwordSaving) return;

    setPasswordSaving(true);
    setPasswordError(null);
    setPasswordUpdatedFor(null);
    try {
      await adminApi.updateTeamPassword(passwordUser.id, newPassword);
      closePasswordDialog();
      if (passwordUser.id === session?.user.id) {
        window.location.replace("/login");
        return;
      }
      setPasswordUpdatedFor(passwordUser.email);
    } catch (err) {
      setPasswordError(err instanceof Error ? err.message : "Failed to update password");
    } finally {
      setPasswordSaving(false);
    }
  }

  async function handleDisable(userId: string) {
    setActionLoading(true);
    try {
      await adminApi.disableTeamUser(userId);
      setConfirmDisable(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to disable user");
    } finally {
      setActionLoading(false);
    }
  }

  async function handleDelete(userId: string) {
    setError(null);
    setActionLoading(true);
    try {
      await adminApi.deleteTeamUser(userId);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete user");
    } finally {
      setConfirmDelete(null);
      setActionLoading(false);
    }
  }

  async function handleEnable(userId: string) {
    setActionLoading(true);
    try {
      await adminApi.enableTeamUser(userId);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to enable user");
    } finally {
      setActionLoading(false);
    }
  }

  async function handleRoleChange(userId: string, newRole: Role) {
    try {
      await adminApi.updateTeamRole(userId, newRole);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update role");
    }
  }

  async function handleVipChange(user: TeamUser) {
    setActionLoading(true);
    setError(null);
    try {
      const updated = await adminApi.updateTeamVip(user.id, !user.isVip);
      setUsers((current) => current.map((item) => item.id === updated.id ? updated : item));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update VIP status");
    } finally {
      setActionLoading(false);
    }
  }

  const assignedUsers = new Set(organizations.flatMap((organization) =>
    organization.members.map((member) => member.userId),
  ));
  const unassignedUsers = isSuperadmin ? users.filter((user) => !assignedUsers.has(user.id)) : [];

  function openMove(user: { id: string; email: string }, from: string | null, role: OrganizationMemberRole) {
    setDestination("");
    setDestinationRole(role);
    setMoveUser({ id: user.id, email: user.email, from });
  }

  async function handleMove(event: React.FormEvent) {
    event.preventDefault();
    if (!moveUser || !destination) return;
    setActionLoading(true);
    setError(null);
    try {
      await adminApi.moveOrganizationTeamMember(moveUser.id, moveUser.from, destination, destinationRole);
      setMoveUser(null);
      await load();
    } catch (err) {
      setMoveUser(null);
      setError(err instanceof Error ? err.message : "Failed to change organization.");
    } finally {
      setActionLoading(false);
    }
  }

  function globalRoleControl(user: TeamUser) {
    return (
      <Select value={user.role} onValueChange={(value) => void handleRoleChange(user.id, value as Role)}>
        <SelectTrigger className="h-8 w-32" aria-label={`Global role for ${user.email}`}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {ROLES.map((role) => <SelectItem key={role} value={role}>{role}</SelectItem>)}
        </SelectContent>
      </Select>
    );
  }

  function vipControl(user: TeamUser) {
    if (user.role !== "admin") return null;
    return (
      <Button size="sm" variant="outline" aria-pressed={user.isVip}
        aria-label={user.isVip ? `Remove VIP from ${user.name}` : `Mark ${user.name} as VIP`}
        onClick={() => void handleVipChange(user)} disabled={actionLoading}>
        {user.isVip ? "Remove VIP" : "Mark VIP"}
      </Button>
    );
  }

  function accountActions(user: TeamUser) {
    return (
      <>
        <Button variant="ghost" size="sm" onClick={() => setPasswordUser(user)}>
          Edit password
        </Button>
        {user.disabledAt ? (
          <Button variant="ghost" size="sm" onClick={() => void handleEnable(user.id)}>Enable account</Button>
        ) : (
          <Button variant="ghost" size="sm" onClick={() => setConfirmDisable(user.id)}>Disable account</Button>
        )}
        {user.id !== session?.user?.id && (
          <Button variant="ghost" size="sm" className="text-red-600" disabled={actionLoading}
            onClick={() => setConfirmDelete(user)}>
            Delete permanently
          </Button>
        )}
      </>
    );
  }

  return (
    <div className="space-y-4">
      {isSuperadmin && <div className="flex justify-end">
        <Button
          onClick={() => {
            setCreateError(null);
            setCreateOpen(true);
          }}
        >
          <Plus className="h-4 w-4" />
          Add user
        </Button>
      </div>}

      {createdCredentials ? (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-4">
          <p className="text-sm font-medium text-gray-900">Temporary password for {createdCredentials.email}</p>
          <p className="mt-1 text-sm text-gray-700">Copy this password before dismissing. The user must change it on first sign-in.</p>
          <code className="mt-2 block font-mono text-sm">{createdCredentials.password}</code>
          <Button className="mt-3" variant="outline" size="sm" onClick={() => setCreatedCredentials(null)}>
            Dismiss
          </Button>
        </div>
      ) : null}

      {passwordUpdatedFor ? (
        <p role="status" className="text-sm">Password updated for {passwordUpdatedFor}.</p>
      ) : null}

      {error && (organizations.length > 0 || users.length > 0) && (
        <p role="alert" className="text-sm text-red-600">{error}</p>
      )}
      {loading ? (
        <LoadingState />
      ) : error && organizations.length === 0 && users.length === 0 ? (
        <ErrorState message={error} onRetry={() => void load()} />
      ) : (
        <>
          {organizations.map((organization) => (
            <OrganizationTeamSection key={organization.id} organization={organization} onChange={() => void load()}
              accountActions={isSuperadmin ? (member) => {
                const account = users.find((user) => user.id === member.userId);
                if (!account) return null;
                const memberRole = member.role;
                return (
                  <>
                    {memberRole !== "owner" && organizations.length > 1 && (
                      <Button variant="ghost" size="sm" onClick={() => openMove(account, organization.id, memberRole)}>
                        Change organization
                      </Button>
                    )}
                    {globalRoleControl(account)}
                    {vipControl(account)}
                    {accountActions(account)}
                  </>
                );
              } : undefined}
            />
          ))}
          {organizations.length === 0 && !isSuperadmin && (
            <EmptyState title="No organizations" description="Your organizations will appear here after you join or create one." />
          )}
        </>
      )}

      {isSuperadmin && !loading && unassignedUsers.length > 0 && (
        <div className="space-y-2">
          <h2 className="text-lg font-medium">Without an organization</h2>
          <div className="rounded-lg border border-gray-200">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Email</TableHead>
                  <TableHead>Role</TableHead>
                  <TableHead>VIP</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Created</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {unassignedUsers.map((user) => (
                  <TableRow key={user.id}>
                    <TableCell className="font-medium">{user.name}</TableCell>
                    <TableCell>{user.email}</TableCell>
                    <TableCell>
                      {globalRoleControl(user)}
                    </TableCell>
                    <TableCell>
                      {vipControl(user)}
                    </TableCell>
                    <TableCell>
                      <Badge variant={user.disabledAt ? "destructive" : "success"}>
                        {user.disabledAt ? "Disabled" : "Active"}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-gray-500">{formatDate(user.createdAt)}</TableCell>
                    <TableCell>
                      {organizations.length > 0 && (
                        <Button variant="ghost" size="sm" onClick={() => openMove(user, null, "viewer")}>
                          Assign organization
                        </Button>
                      )}
                      {accountActions(user)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </div>
      )}

      <Dialog open={!!moveUser} onOpenChange={(open) => !open && !actionLoading && setMoveUser(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{moveUser?.from ? "Change organization" : "Assign organization"}</DialogTitle>
            <DialogDescription>Choose an organization and role for {moveUser?.email}.</DialogDescription>
          </DialogHeader>
          <form className="space-y-3" onSubmit={(event) => void handleMove(event)}>
            <div className="space-y-1">
              <Label htmlFor="destination">Organization</Label>
              <select id="destination" className="block h-9 w-full rounded-md border px-2" required
                value={destination} onChange={(event) => setDestination(event.target.value)}>
                <option value="">Choose an organization</option>
                {organizations.filter((organization) => organization.id !== moveUser?.from)
                  .map((organization) => <option key={organization.id} value={organization.id}>{organization.name}</option>)}
              </select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="destination-role">Organization role</Label>
              <select id="destination-role" className="block h-9 w-full rounded-md border px-2" value={destinationRole}
                onChange={(event) => setDestinationRole(event.target.value as OrganizationMemberRole)}>
                <OrganizationRoleOptions />
              </select>
            </div>
            <DialogFooter>
              <Button type="submit" disabled={actionLoading || !destination}>Save organization</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add team member</DialogTitle>
            <DialogDescription>
              A temporary password will appear on the Team page after you create the account.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="name">Name</Label>
              <Input id="name" value={name} onChange={(e) => setName(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="email">Email</Label>
              <Input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label>Role</Label>
              <Select value={role} onValueChange={(v) => setRole(v as Role)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {ROLES.map((r) => (
                    <SelectItem key={r} value={r}>
                      {r}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          {createError ? <p role="alert" className="text-sm text-red-600">{createError}</p> : null}
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button onClick={() => void handleCreate()} disabled={actionLoading || !name || !email}>
              {actionLoading ? "Creating…" : "Create user"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={!!passwordUser}
        onOpenChange={(open) => {
          if (!open && !passwordSaving) closePasswordDialog();
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit password</DialogTitle>
            <DialogDescription>
              Set a temporary password for {passwordUser?.email}. This signs the user out
              and requires them to change it at their next sign-in.
            </DialogDescription>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              void handlePasswordUpdate();
            }}
          >
            <div className="space-y-2">
              <Label htmlFor="team-new-password">New password</Label>
              <Input
                id="team-new-password"
                type="password"
                autoComplete="new-password"
                value={newPassword}
                onChange={(event) => setNewPassword(event.target.value)}
                minLength={ADMIN_PASSWORD_MIN_LENGTH}
                maxLength={ADMIN_PASSWORD_MAX_LENGTH}
                required
                disabled={passwordSaving}
              />
              <p className="text-sm text-gray-600">
                Use {ADMIN_PASSWORD_MIN_LENGTH}–{ADMIN_PASSWORD_MAX_LENGTH} characters.
              </p>
            </div>
            {passwordError ? <p role="alert" className="text-sm text-red-600">{passwordError}</p> : null}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={closePasswordDialog} disabled={passwordSaving}>
                Cancel
              </Button>
              <Button type="submit" disabled={passwordSaving || newPassword.length < ADMIN_PASSWORD_MIN_LENGTH}>
                {passwordSaving ? "Saving…" : "Save password"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={!!confirmDisable}
        onOpenChange={(open) => !open && setConfirmDisable(null)}
        title="Disable user"
        description="This user will no longer be able to sign in."
        confirmLabel="Disable"
        destructive
        loading={actionLoading}
        onConfirm={() => {
          if (confirmDisable) void handleDisable(confirmDisable);
        }}
      />
      <ConfirmDialog
        open={!!confirmDelete}
        onOpenChange={(open) => {
          if (!open && !actionLoading) setConfirmDelete(null);
        }}
        title="Permanently delete user?"
        description={`Delete the account for ${confirmDelete?.email ?? ""}, including its sign-in credentials and memberships. This cannot be undone.`}
        confirmLabel="Delete permanently"
        destructive
        loading={actionLoading}
        onConfirm={() => {
          if (confirmDelete) void handleDelete(confirmDelete.id);
        }}
      />
    </div>
  );
}
