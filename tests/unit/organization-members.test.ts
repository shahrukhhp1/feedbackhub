import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/admin/organizations/[organizationId]/members/route";
import { DELETE } from "@/app/api/admin/organizations/[organizationId]/members/[userId]/route";
import { ApiError } from "@/server/api/errors";
import { deleteOrganizationMember, insertOrganizationMember } from "@/server/repositories/organization-members";
import { listOrganizations } from "@/server/repositories/organizations";
import { listOrganizationAssignments } from "@/server/services/organizations.service";
import { logAction } from "@/server/services/audit.service";

const { getSession } = vi.hoisted(() => ({ getSession: vi.fn() }));
vi.mock("next/headers", () => ({ headers: () => new Headers() }));
vi.mock("@/server/auth", () => ({ auth: { api: { getSession } } }));
vi.mock("@/server/auth/installation", () => ({ authenticateInstallation: vi.fn() }));
vi.mock("@/server/env", () => ({ getEnv: () => ({ TRUST_PROXY: false, LOG_LEVEL: "fatal" }) }));
vi.mock("@/server/repositories/organization-members", () => ({
  insertOrganizationMember: vi.fn(),
  deleteOrganizationMember: vi.fn(),
}));
vi.mock("@/server/repositories/organizations", () => ({ listOrganizations: vi.fn() }));
vi.mock("@/server/services/audit.service", () => ({ logAction: vi.fn() }));

const organizationId = "00000000-0000-4000-8000-000000000001";
const url = `https://example.com/api/admin/organizations/${organizationId}/members`;
const member = { userId: "added-admin" };

function add(email = "ADMIN@EXAMPLE.COM") {
  return POST(new NextRequest(url, { method: "POST", body: JSON.stringify({ email }) }), {
    params: Promise.resolve({ organizationId }),
  });
}

function remove() {
  return DELETE(new NextRequest(`${url}/${member.userId}`, { method: "DELETE" }), {
    params: Promise.resolve({ organizationId, userId: member.userId }),
  });
}

describe("organization member management", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    getSession.mockResolvedValue({ user: { id: "operator", role: "admin" } });
    vi.mocked(insertOrganizationMember).mockResolvedValue(member);
    vi.mocked(deleteOrganizationMember).mockResolvedValue(member);
  });

  it.each(["admin", "superadmin"])("scopes %s writes and audits adding and removing members", async (role) => {
    getSession.mockResolvedValue({ user: { id: "operator", role } });
    const ownerScope = role === "admin" ? "operator" : undefined;

    expect((await add()).status).toBe(200);
    expect(insertOrganizationMember).toHaveBeenCalledWith(organizationId, "admin@example.com", "operator", ownerScope);
    expect(logAction).toHaveBeenLastCalledWith(expect.objectContaining({
      action: "organization.member_added", entityId: organizationId, metadata: member,
    }));

    expect((await remove()).status).toBe(200);
    expect(deleteOrganizationMember).toHaveBeenCalledWith(organizationId, member.userId, ownerScope);
    expect(logAction).toHaveBeenLastCalledWith(expect.objectContaining({
      action: "organization.member_removed", entityId: organizationId, metadata: member,
    }));
  });

  it("denies viewers before reaching the repository", async () => {
    getSession.mockResolvedValue({ user: { id: "operator", role: "viewer" } });
    expect((await add()).status).toBe(403);
    expect((await remove()).status).toBe(403);
    expect(insertOrganizationMember).not.toHaveBeenCalled();
    expect(deleteOrganizationMember).not.toHaveBeenCalled();
  });

  it("returns scoped not-found errors without auditing a change", async () => {
    vi.mocked(insertOrganizationMember).mockRejectedValueOnce(ApiError.notFound("Organization not found"));
    vi.mocked(deleteOrganizationMember).mockRejectedValueOnce(ApiError.notFound("Organization not found"));
    expect((await add()).status).toBe(404);
    expect((await remove()).status).toBe(404);
    expect(logAction).not.toHaveBeenCalled();
  });

  it("rejects an invalid email before writing", async () => {
    expect((await add("invalid")).status).toBe(400);
    expect(insertOrganizationMember).not.toHaveBeenCalled();
  });

  it("includes delegated organizations in the dashboard for an admin", async () => {
    const shared = { id: organizationId, name: "Shared organization" };
    vi.mocked(listOrganizations).mockResolvedValue([shared]);
    expect(await listOrganizationAssignments("operator")).toEqual({ organizations: [shared], apps: [] });
    expect(listOrganizations).toHaveBeenCalledWith("operator", true);
  });
});
