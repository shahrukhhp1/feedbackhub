import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PATCH } from "@/app/api/admin/organizations/[organizationId]/promotions/[promotionId]/route";
import { ApiError } from "@/server/api/errors";
import { getOrganizationPromotionWorkspace, updatePromotionDetails } from "@/server/repositories/promotions";
import { logAction } from "@/server/services/audit.service";
import { getPromotionWorkspace } from "@/server/services/promotions.service";

const { getSession } = vi.hoisted(() => ({ getSession: vi.fn() }));
vi.mock("next/headers", () => ({ headers: () => new Headers() }));
vi.mock("@/server/auth", () => ({ auth: { api: { getSession } } }));
vi.mock("@/server/auth/installation", () => ({ authenticateInstallation: vi.fn() }));
vi.mock("@/server/repositories/promotions", () => ({
  getOrganizationPromotionWorkspace: vi.fn(),
  updatePromotionDetails: vi.fn(),
}));
vi.mock("@/server/services/audit.service", () => ({ logAction: vi.fn() }));
vi.mock("@/server/env", () => ({
  getEnv: () => ({ TRUST_PROXY: false, LOG_LEVEL: "fatal", PROMOTION_ARTWORK_HOSTS: [], PROMOTION_WEBSITE_HOSTS: [] }),
}));

const organizationId = "00000000-0000-4000-8000-000000000001";
const promotionId = "00000000-0000-4000-8000-000000000002";
const details = {
  promotedAppId: "00000000-0000-4000-8000-000000000003",
  audienceAppId: null,
  platform: "ios",
  storeUrl: "https://apps.apple.com/us/app/puzzle/id123456789",
  iconUrl: null,
  imageUrl: null,
  text: "Try our latest puzzle",
};

function edit(body: unknown = details) {
  return PATCH(new NextRequest(
    `https://example.com/api/admin/organizations/${organizationId}/promotions/${promotionId}`,
    { method: "PATCH", body: JSON.stringify(body) },
  ), { params: Promise.resolve({ organizationId, promotionId }) });
}

describe("promotion editing", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    getSession.mockResolvedValue({ user: { id: "operator", role: "admin" } });
  });

  it.each(["admin", "superadmin"])("scopes a %s edit and preserves publication status", async (role) => {
    getSession.mockResolvedValue({ user: { id: "operator", role } });
    const updated = { id: promotionId, isPublished: true };
    vi.mocked(updatePromotionDetails).mockResolvedValue(updated);

    const response = await edit();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(updated);
    expect(updatePromotionDetails).toHaveBeenCalledWith(
      organizationId, promotionId, details, role === "admin" ? "operator" : undefined,
    );
    expect(logAction).toHaveBeenCalledWith(expect.objectContaining({
      actorUserId: "operator", action: "promotion.updated", entityId: promotionId,
    }));
  });

  it("rejects viewers and keeps publication separate from detail edits", async () => {
    getSession.mockResolvedValueOnce({ user: { id: "operator", role: "viewer" } });
    expect((await edit()).status).toBe(403);
    expect((await edit({ ...details, isPublished: false })).status).toBe(400);
    expect(updatePromotionDetails).not.toHaveBeenCalled();
  });

  it("propagates cross-organization and duplicate conflicts without auditing an edit", async () => {
    vi.mocked(updatePromotionDetails).mockRejectedValueOnce(ApiError.notFound("Promotion not found"));
    vi.mocked(updatePromotionDetails).mockRejectedValueOnce(ApiError.conflict("Promotion already exists"));
    expect((await edit()).status).toBe(404);
    expect((await edit()).status).toBe(409);
    expect(logAction).not.toHaveBeenCalled();
  });

  it("loads a single promotion within the selected organization and actor scope", async () => {
    await getPromotionWorkspace(organizationId, { id: "operator", role: "admin" }, promotionId);
    expect(getOrganizationPromotionWorkspace).toHaveBeenCalledWith(organizationId, "operator", promotionId);
  });
});
