import { NextRequest } from "next/server";
import { beforeEach, expect, it, vi } from "vitest";
import { DELETE } from "@/app/api/admin/team/[userId]/route";
import { deleteTeamUser } from "@/server/services/team.service";

const { getSession } = vi.hoisted(() => ({ getSession: vi.fn() }));

vi.mock("next/headers", () => ({ headers: () => new Headers() }));
vi.mock("@/server/auth", () => ({ auth: { api: { getSession } } }));
vi.mock("@/server/auth/installation", () => ({ authenticateInstallation: vi.fn() }));
vi.mock("@/server/env", () => ({ getEnv: () => ({ TRUST_PROXY: false, LOG_LEVEL: "fatal" }) }));
vi.mock("@/server/services/team.service", () => ({ deleteTeamUser: vi.fn() }));

function requestDeletion() {
  return DELETE(new NextRequest("https://example.com/api/admin/team/member", { method: "DELETE" }), {
    params: Promise.resolve({ userId: "member" }),
  });
}

beforeEach(() => vi.resetAllMocks());

it.each(["admin", "viewer"])("rejects deletion by a %s", async (role) => {
  getSession.mockResolvedValue({ user: { id: "operator", role } });
  expect((await requestDeletion()).status).toBe(403);
  expect(deleteTeamUser).not.toHaveBeenCalled();
});

it("requires a session to delete a user", async () => {
  getSession.mockResolvedValue(null);
  expect((await requestDeletion()).status).toBe(401);
  expect(deleteTeamUser).not.toHaveBeenCalled();
});

it("passes the target and authenticated superadmin to the delete service", async () => {
  getSession.mockResolvedValue({ user: { id: "operator", role: "superadmin" } });
  vi.mocked(deleteTeamUser).mockResolvedValue({ success: true });

  const response = await requestDeletion();
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ success: true });
  expect(deleteTeamUser).toHaveBeenCalledWith("member", "operator", expect.any(String));
});
