import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "@/app/api/v1/promotions/route";
import { PATCH } from "@/app/api/admin/organizations/[organizationId]/promotions/[promotionId]/publication/route";
import { ApiError } from "@/server/api/errors";
import { getAppByIdForAuth } from "@/server/repositories/apps";
import { getInstallationByTokenHash } from "@/server/repositories/installations";
import { listEligiblePromotions, updatePromotionPublication } from "@/server/repositories/promotions";
import { resetRateLimits } from "@/server/security/rate-limit";
import { logAction } from "@/server/services/audit.service";

const { getSession } = vi.hoisted(() => ({ getSession: vi.fn() }));
vi.mock("next/headers", () => ({ headers: () => new Headers() }));
vi.mock("@/server/auth", () => ({ auth: { api: { getSession } } }));
vi.mock("@/server/repositories/apps", () => ({ getAppByIdForAuth: vi.fn() }));
vi.mock("@/server/repositories/installations", () => ({ getInstallationByTokenHash: vi.fn() }));
vi.mock("@/server/repositories/promotions", () => ({
  listEligiblePromotions: vi.fn(),
  updatePromotionPublication: vi.fn(),
}));
vi.mock("@/server/services/audit.service", () => ({ logAction: vi.fn() }));
vi.mock("@/server/env", () => ({ getEnv: () => ({ TRUST_PROXY: false, LOG_LEVEL: "fatal" }) }));

const organizationId = "00000000-0000-4000-8000-000000000001";
const promotionId = "00000000-0000-4000-8000-000000000002";
const appId = "00000000-0000-4000-8000-000000000003";
const origin = "https://publisher.example.com";

function update(isPublished: boolean) {
  return PATCH(new NextRequest(
    `https://example.com/api/admin/organizations/${organizationId}/promotions/${promotionId}/publication`,
    { method: "PATCH", body: JSON.stringify({ isPublished }) },
  ), { params: Promise.resolve({ organizationId, promotionId }) });
}

function catalog(token?: string) {
  return GET(new NextRequest(
    "https://example.com/api/v1/promotions?platform=ios&organizationId=ignored",
    { headers: { Origin: origin, ...(token ? { Authorization: `Bearer ${token}` } : {}) } },
  ));
}

beforeEach(() => {
  vi.resetAllMocks();
  resetRateLimits();
});

describe("promotion publication", () => {
  it.each(["admin", "superadmin"])("lets a %s publish and unpublish", async (role) => {
    getSession.mockResolvedValue({ user: { id: "operator", role } });
    const scope = role === "admin" ? "operator" : undefined;
    for (const isPublished of [true, false]) {
      vi.mocked(updatePromotionPublication).mockResolvedValueOnce({
        promotion: { id: promotionId, isPublished },
        changed: true,
      });
      const response = await update(isPublished);
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ id: promotionId, isPublished });
      expect(updatePromotionPublication).toHaveBeenLastCalledWith(organizationId, promotionId, isPublished, scope);
      expect(logAction).toHaveBeenLastCalledWith(expect.objectContaining({
        action: isPublished ? "promotion.published" : "promotion.unpublished",
        entityId: promotionId,
      }));
    }
  });

  it("denies viewers and returns a scoped not-found response to admins", async () => {
    getSession.mockResolvedValueOnce({ user: { id: "operator", role: "viewer" } });
    expect((await update(true)).status).toBe(403);
    expect(updatePromotionPublication).not.toHaveBeenCalled();
    getSession.mockResolvedValueOnce({ user: { id: "operator", role: "admin" } });
    vi.mocked(updatePromotionPublication).mockRejectedValueOnce(ApiError.notFound("Promotion not found"));
    expect((await update(true)).status).toBe(404);
    expect(logAction).not.toHaveBeenCalled();
  });

  it("does not duplicate the audit action when publication has not changed", async () => {
    getSession.mockResolvedValue({ user: { id: "operator", role: "admin" } });
    vi.mocked(updatePromotionPublication).mockResolvedValueOnce({
      promotion: { id: promotionId, isPublished: true },
      changed: false,
    });
    expect((await update(true)).status).toBe(200);
    expect(logAction).not.toHaveBeenCalled();
  });
});

describe("client promotion catalog", () => {
  const card = {
    appId: "00000000-0000-4000-8000-000000000004", name: "Puzzle",
    storeUrl: "https://publisher.example.com/puzzle", iconUrl: null, imageUrl: null, text: "Try Puzzle",
  };

  function installation(platform: string | null, status = "active") {
    vi.mocked(getInstallationByTokenHash).mockResolvedValue({
      id: "installation", appId, platform,
    } as NonNullable<Awaited<ReturnType<typeof getInstallationByTokenHash>>>);
    vi.mocked(getAppByIdForAuth).mockResolvedValue({
      id: appId, status,
    } as NonNullable<Awaited<ReturnType<typeof getAppByIdForAuth>>>);
  }

  it.each(["web", "ios", "android"])("uses the stored %s platform and the authenticated app", async (platform) => {
    installation(platform);
    vi.mocked(listEligiblePromotions).mockResolvedValue([card]);
    const response = await catalog("installation-token");
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ items: [card] });
    expect(listEligiblePromotions).toHaveBeenCalledWith(appId, platform);
    expect(response.headers.get("access-control-allow-origin")).toBe(origin);
    expect(response.headers.get("cache-control")).toBe("no-store");
  });

  it.each([null, "other", "unknown"])("returns only All cards for stored platform %s", async (platform) => {
    installation(platform);
    vi.mocked(listEligiblePromotions).mockResolvedValue([card]);
    const response = await catalog("installation-token");
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ items: [card] });
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(listEligiblePromotions).toHaveBeenCalledWith(appId, "all");
  });

  it("returns an uncached empty catalog when no All cards are eligible", async () => {
    installation(null);
    vi.mocked(listEligiblePromotions).mockResolvedValue([]);
    const response = await catalog("installation-token");
    expect(await response.json()).toEqual({ items: [] });
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(listEligiblePromotions).toHaveBeenCalledWith(appId, "all");
  });

  it("returns uncached authentication and inactive-app errors", async () => {
    for (const token of [undefined, "revoked-token"]) {
      const response = await catalog(token);
      expect(response.status).toBe(401);
      expect(response.headers.get("cache-control")).toBe("no-store");
    }
    installation("web", "inactive");
    const inactive = await catalog("installation-token");
    expect(inactive.status).toBe(403);
    expect(inactive.headers.get("cache-control")).toBe("no-store");
    expect(listEligiblePromotions).not.toHaveBeenCalled();
  });

  it("distinguishes repository failures from an empty catalog", async () => {
    installation("web");
    vi.mocked(listEligiblePromotions).mockRejectedValueOnce(new Error("Query failed"));
    const response = await catalog("installation-token");
    expect(response.status).toBe(500);
    expect(response.headers.get("cache-control")).toBe("no-store");
  });
});
