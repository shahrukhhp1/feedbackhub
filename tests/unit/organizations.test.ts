import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET, POST } from "@/app/api/admin/organizations/route";
import { PATCH } from "@/app/api/admin/organizations/apps/[appId]/route";
import { PATCH as patchVip } from "@/app/api/admin/team/[userId]/vip/route";
import { ApiError } from "@/server/api/errors";
import { insertOrganization, listOrganizations, updateAppOrganization } from "@/server/repositories/organizations";
import { logAction } from "@/server/services/audit.service";
import { updateTeamAdminVip } from "@/server/services/team.service";

const { getSession } = vi.hoisted(() => ({ getSession: vi.fn() }));

vi.mock("next/headers", () => ({ headers: () => new Headers() }));
vi.mock("@/server/auth", () => ({ auth: { api: { getSession } } }));
vi.mock("@/server/auth/installation", () => ({ authenticateInstallation: vi.fn() }));
vi.mock("@/server/env", () => ({ getEnv: () => ({ TRUST_PROXY: false, LOG_LEVEL: "fatal" }) }));
vi.mock("@/server/repositories/organizations", () => ({
  insertOrganization: vi.fn(),
  listOrganizations: vi.fn(),
  updateAppOrganization: vi.fn(),
}));
vi.mock("@/server/services/audit.service", () => ({ logAction: vi.fn() }));
vi.mock("@/server/services/team.service", () => ({ updateTeamAdminVip: vi.fn() }));

const organization = { id: "00000000-0000-4000-8000-000000000001", name: "Atlas" };
const app = {
  id: "00000000-0000-4000-8000-000000000002",
  name: "Journal",
  slug: "journal",
  organizationId: organization.id,
};
const root = "https://example.com/api/admin/organizations";

function create(name: string) {
  return POST(new NextRequest(root, { method: "POST", body: JSON.stringify({ name }) }));
}

function assign(organizationId: string | null) {
  return PATCH(new NextRequest(`${root}/apps/${app.id}`, {
    method: "PATCH",
    body: JSON.stringify({ organizationId }),
  }), { params: Promise.resolve({ appId: app.id }) });
}

describe("organization administration", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    getSession.mockResolvedValue({ user: { id: "operator", role: "superadmin" } });
  });

  it("denies a global viewer on both write routes", async () => {
    getSession.mockResolvedValue({ user: { id: "operator", role: "viewer" } });
    expect((await create("Atlas")).status).toBe(403);
    expect((await assign(organization.id)).status).toBe(403);
    expect(insertOrganization).not.toHaveBeenCalled();
    expect(updateAppOrganization).not.toHaveBeenCalled();
  });

  it("lets an admin create and list their organizations while restricting assignment", async () => {
    getSession.mockResolvedValue({ user: { id: "operator", role: "admin" } });
    vi.mocked(insertOrganization).mockResolvedValue(organization);
    vi.mocked(listOrganizations).mockResolvedValue([organization]);

    expect((await create("Atlas")).status).toBe(200);
    expect(insertOrganization).toHaveBeenCalledWith("Atlas", "operator");
    const response = await GET(new NextRequest(root));
    expect(await response.json()).toEqual({ items: [organization] });
    expect(listOrganizations).toHaveBeenCalledWith("operator");
    expect((await assign(organization.id)).status).toBe(403);
    expect(updateAppOrganization).not.toHaveBeenCalled();
  });

  it("rejects a missing session", async () => {
    getSession.mockResolvedValue(null);
    expect((await create("Atlas")).status).toBe(401);
  });

  it("validates the name and audits creation", async () => {
    vi.mocked(insertOrganization).mockResolvedValue(organization);
    expect((await create("x".repeat(61))).status).toBe(400);
    expect(insertOrganization).not.toHaveBeenCalled();
    const response = await create(" Atlas ");
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(organization);
    expect(insertOrganization).toHaveBeenCalledWith("Atlas", "operator");
    expect(logAction).toHaveBeenCalledWith(expect.objectContaining({
      actorUserId: "operator", action: "organization.created", entityId: organization.id,
    }));
  });

  it("assigns and audits an app, and accepts unassignment", async () => {
    vi.mocked(updateAppOrganization).mockResolvedValue({
      app, changed: true, previousOrganizationId: null,
    });
    const response = await assign(organization.id);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(app);
    expect(updateAppOrganization).toHaveBeenCalledWith(app.id, organization.id);
    expect(logAction).toHaveBeenCalledWith(expect.objectContaining({
      action: "app.organization_changed",
      entityId: app.id,
      metadata: { organizationId: organization.id, previousOrganizationId: null },
    }));
    vi.mocked(updateAppOrganization).mockResolvedValue({
      app: { ...app, organizationId: null }, changed: true, previousOrganizationId: organization.id,
    });
    expect((await assign(null)).status).toBe(200);
    expect(updateAppOrganization).toHaveBeenLastCalledWith(app.id, null);
  });

  it("reports a promotion conflict without auditing a change", async () => {
    vi.mocked(updateAppOrganization).mockRejectedValue(ApiError.conflict("Promotion references this app"));
    expect((await assign(null)).status).toBe(409);
    expect(logAction).not.toHaveBeenCalled();
  });
});

describe("team VIP permissions", () => {
  it("limits VIP changes to superadmins and validates the flag", async () => {
    const changeVip = (isVip: unknown) => patchVip(
      new NextRequest("https://example.com/api/admin/team/member/vip", {
        method: "PATCH",
        body: JSON.stringify({ isVip }),
      }),
      { params: Promise.resolve({ userId: "member" }) },
    );
    vi.mocked(updateTeamAdminVip).mockClear();
    getSession.mockResolvedValue({ user: { id: "operator", role: "admin" } });
    expect((await changeVip(true)).status).toBe(403);
    getSession.mockResolvedValue({ user: { id: "operator", role: "superadmin" } });
    expect((await changeVip("true")).status).toBe(400);
    expect(updateTeamAdminVip).not.toHaveBeenCalled();
    vi.mocked(updateTeamAdminVip).mockResolvedValueOnce({ isVip: true } as Awaited<ReturnType<typeof updateTeamAdminVip>>);
    expect((await changeVip(true)).status).toBe(200);
    expect(updateTeamAdminVip).toHaveBeenCalledWith("member", true, "operator", "unknown");
  });
});
