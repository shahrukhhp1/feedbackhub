import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "@/app/api/admin/member-email-suggestions/route";
import { listMemberEmailSuggestions } from "@/server/repositories/users";

const { getSession } = vi.hoisted(() => ({ getSession: vi.fn() }));
vi.mock("next/headers", () => ({ headers: () => new Headers() }));
vi.mock("@/server/auth", () => ({ auth: { api: { getSession } } }));
vi.mock("@/server/auth/installation", () => ({ authenticateInstallation: vi.fn() }));
vi.mock("@/server/env", () => ({ getEnv: () => ({ TRUST_PROXY: false, LOG_LEVEL: "fatal" }) }));
vi.mock("@/server/repositories/users", () => ({ listMemberEmailSuggestions: vi.fn() }));

function search(q: string) {
  const query = new URLSearchParams({ q, userId: "other-user", role: "superadmin" });
  return GET(new NextRequest(`https://example.com/api/admin/member-email-suggestions?${query}`));
}

describe("member email suggestions", () => {
  beforeEach(() => vi.resetAllMocks());

  it.each(["admin", "viewer", "superadmin"])("uses the signed-in %s account as the search scope", async (role) => {
    const items = [{ email: "contact@example.com" }];
    vi.mocked(listMemberEmailSuggestions).mockResolvedValue(items);
    getSession.mockResolvedValue({ user: { id: "operator", role } });

    const response = await search("  Co  ");
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({ items });
    expect(listMemberEmailSuggestions).toHaveBeenCalledWith("Co", "operator", role);
  });

  it("does not search for anonymous or disabled users", async () => {
    getSession.mockResolvedValueOnce(null);
    expect((await search("co")).status).toBe(401);
    getSession.mockResolvedValueOnce({ user: { id: "operator", role: "admin", disabledAt: new Date() } });
    expect((await search("co")).status).toBe(403);
    expect(listMemberEmailSuggestions).not.toHaveBeenCalled();
  });

  it("rejects empty, one-character, and oversized prefixes", async () => {
    getSession.mockResolvedValue({ user: { id: "operator", role: "superadmin" } });
    for (const prefix of ["", "x", "x".repeat(321)]) {
      expect((await search(prefix)).status).toBe(400);
    }
    expect(listMemberEmailSuggestions).not.toHaveBeenCalled();
  });
});
