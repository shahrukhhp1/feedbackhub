import { PgDialect } from "drizzle-orm/pg-core";
import type { SQL } from "drizzle-orm";
import { beforeEach, expect, it, vi } from "vitest";
import {
  acceptOrganizationInvitation,
  inviteOrganizationTeamMember,
  listOrganizationTeams,
  updateOrganizationTeamMember,
} from "@/server/services/organization-team.service";
import { invitationIdentifier } from "@/server/auth/organization-invitation";

const { execute, sendEmail } = vi.hoisted(() => ({ execute: vi.fn(), sendEmail: vi.fn() }));
vi.mock("@/server/db", () => ({
  getDb: () => ({ execute, transaction: (work: (tx: { execute: typeof execute }) => unknown) => work({ execute }) }),
}));
vi.mock("@/server/auth/email", () => ({ sendEmail }));
vi.mock("@/server/env", () => ({ getEnv: () => ({ APP_BASE_URL: "https://feedback.example.com" }) }));

const organizationId = "76fb560d-9553-46df-b3b4-f829d3c14d1d";
const owner = { id: "owner", role: "admin" };
const dialect = new PgDialect();

function executed(index: number) {
  return dialect.sqlToQuery(execute.mock.calls[index]![0] as SQL);
}

beforeEach(() => vi.resetAllMocks());

it("queries only organizations visible to a non-superadmin and keeps the roster read-only", async () => {
  execute.mockResolvedValueOnce([{ id: organizationId, name: "Example Org", canManage: false }])
    .mockResolvedValueOnce([{
      organizationId, userId: "member", name: "Example Member", email: "member@example.com",
      role: "developer", disabled: false, accountDisabled: false, canManage: true,
    }]);

  const [organization] = await listOrganizationTeams({ id: "developer", role: "viewer" });
  expect(executed(0).sql).toContain("membership.disabled_at IS NULL");
  expect(executed(0).params).toContain(false);
  expect(organization?.members[0]).toMatchObject({ role: "developer", canManage: false });
});

it("refuses member updates without organization management permission", async () => {
  execute.mockResolvedValueOnce([{ name: "Example Org", ownerId: owner.id }]).mockResolvedValueOnce([]);
  await expect(updateOrganizationTeamMember(organizationId, "member", { disabled: true }, {
    id: "developer", role: "viewer",
  })).rejects.toMatchObject({ status: 403 });
  expect(execute).toHaveBeenCalledTimes(2);
});

it("restricts an approved suspension update to the specified organization membership", async () => {
  execute.mockResolvedValueOnce([{ name: "Example Org", ownerId: owner.id }])
    .mockResolvedValueOnce([{}]).mockResolvedValueOnce([{}]);
  await expect(updateOrganizationTeamMember(organizationId, "member", { disabled: true }, owner))
    .resolves.toEqual({ success: true });
  expect(executed(2).sql).toContain("UPDATE organization_members");
  expect(executed(2).params).toContain(organizationId);
  expect(executed(2).params).toContain("member");
});

it("emails an invitation whose stored hash is tied to the invited email and developer role", async () => {
  execute.mockResolvedValueOnce([{ name: "Example Org", ownerId: owner.id }])
    .mockResolvedValueOnce([{}]).mockResolvedValueOnce([]);
  await inviteOrganizationTeamMember(organizationId, "Member@Example.com", "developer", owner);
  const [recipient, , body] = sendEmail.mock.calls[0]! as [string, string, string];
  const url = new URL(body.split("\n\n")[2]!);
  const token = url.searchParams.get("invite")!;
  expect(recipient).toBe("member@example.com");
  expect(executed(3).params).toContain(invitationIdentifier(token));
  expect(executed(3).params).toContain(JSON.stringify({
    organizationId, email: recipient, role: "developer", invitedBy: owner.id,
  }));
  expect(executed(3).params).not.toContain(token);
});

it("checks the invited email before granting membership or consuming a token", async () => {
  execute.mockResolvedValueOnce([{ id: "invite", value: JSON.stringify({
    organizationId, email: "member@example.com", role: "developer", invitedBy: owner.id,
  }) }]).mockResolvedValueOnce([{ name: "Example Org", ownerId: owner.id }])
    .mockResolvedValueOnce([{}]).mockResolvedValueOnce([]);
  await expect(acceptOrganizationInvitation("synthetic-token", "different-user"))
    .rejects.toMatchObject({ status: 403 });
  expect(execute).toHaveBeenCalledTimes(4);
  expect(executed(3).params).toEqual(["different-user", "member@example.com"]);
});

it("grants the bound organization role and consumes the invitation in the same transaction", async () => {
  execute.mockResolvedValueOnce([{ id: "invite", value: JSON.stringify({
    organizationId, email: "member@example.com", role: "developer", invitedBy: owner.id,
  }) }]).mockResolvedValueOnce([{ name: "Example Org", ownerId: owner.id }])
    .mockResolvedValueOnce([{}]).mockResolvedValueOnce([{ id: "member" }]);
  await expect(acceptOrganizationInvitation("synthetic-token", "member")).resolves.toEqual({ success: true });
  expect(executed(4).sql).toContain("INSERT INTO organization_members");
  expect(executed(4).params).toContain("developer");
  expect(executed(5).sql).toContain("DELETE FROM verification");
  expect(executed(5).params).toEqual(["invite"]);
});
