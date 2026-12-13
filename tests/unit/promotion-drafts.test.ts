import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/admin/organizations/[organizationId]/promotions/route";
import { ApiError } from "@/server/api/errors";
import { insertPromotionDraft } from "@/server/repositories/promotions";
import { logAction } from "@/server/services/audit.service";

const { getSession } = vi.hoisted(() => ({ getSession: vi.fn() }));
vi.mock("next/headers", () => ({ headers: () => new Headers() }));
vi.mock("@/server/auth", () => ({ auth: { api: { getSession } } }));
vi.mock("@/server/auth/installation", () => ({ authenticateInstallation: vi.fn() }));
vi.mock("@/server/repositories/promotions", () => ({ insertPromotionDraft: vi.fn() }));
vi.mock("@/server/services/audit.service", () => ({ logAction: vi.fn() }));
vi.mock("@/server/env", () => ({
  getEnv: () => ({
    TRUST_PROXY: false,
    LOG_LEVEL: "fatal",
  }),
}));

const organizationId = "00000000-0000-4000-8000-000000000001";
const draft = {
  promotedAppId: "00000000-0000-4000-8000-000000000002",
  audienceAppId: null,
  platform: "android",
  storeUrl: "https://play.google.com/store/apps/details?id=com.example.puzzle",
  iconUrl: null,
  imageUrl: null,
  text: "Try Puzzle",
};

function create(body: unknown = draft) {
  return POST(new NextRequest(`https://example.com/api/admin/organizations/${organizationId}/promotions`, {
    method: "POST",
    body: JSON.stringify(body),
  }), { params: Promise.resolve({ organizationId }) });
}

describe("promotion draft creation", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    getSession.mockResolvedValue({ user: { id: "operator", role: "admin" } });
    vi.mocked(insertPromotionDraft).mockResolvedValue({ id: "draft-id" });
  });

  it("scopes admin writes to their own organizations and audits creation", async () => {
    const response = await create();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ id: "draft-id" });
    expect(insertPromotionDraft).toHaveBeenCalledWith(organizationId, draft, "operator");
    expect(logAction).toHaveBeenCalledWith(expect.objectContaining({
      actorUserId: "operator", action: "promotion.created", entityId: "draft-id",
    }));
  });

  it("lets a superadmin create in any organization", async () => {
    getSession.mockResolvedValue({ user: { id: "operator", role: "superadmin" } });
    expect((await create()).status).toBe(200);
    expect(insertPromotionDraft).toHaveBeenCalledWith(organizationId, draft, undefined);
  });

  it("rejects viewers before writing", async () => {
    getSession.mockResolvedValue({ user: { id: "operator", role: "viewer" } });
    expect((await create()).status).toBe(403);
    expect(insertPromotionDraft).not.toHaveBeenCalled();
  });

  it("rejects self-targeting, non-HTTPS URLs and publishing via creation", async () => {
    expect((await create({ ...draft, audienceAppId: draft.promotedAppId })).status).toBe(400);
    expect((await create({ ...draft, iconUrl: "http://other.example.com/icon.png" })).status).toBe(400);
    expect((await create({ ...draft, storeUrl: "javascript:alert(1)" })).status).toBe(400);
    expect((await create({ ...draft, isPublished: true })).status).toBe(400);
    expect(insertPromotionDraft).not.toHaveBeenCalled();
  });

  it("accepts a long HTTPS destination and optional artwork on a custom port", async () => {
    const input = {
      ...draft,
      platform: "web",
      storeUrl: `https://publisher.example.com/puzzle?campaign=${"a".repeat(2100)}`,
      iconUrl: "https://assets.example.com:8443/icon.png",
    };
    expect((await create(input)).status).toBe(200);
    expect(insertPromotionDraft).toHaveBeenCalledWith(organizationId, input, "operator");
  });

  it("returns unavailable organizations and duplicates without writing an audit entry", async () => {
    vi.mocked(insertPromotionDraft).mockRejectedValueOnce(ApiError.notFound("Organization not found"));
    expect((await create()).status).toBe(404);
    vi.mocked(insertPromotionDraft).mockRejectedValueOnce(ApiError.conflict("Promotion already exists"));
    expect((await create()).status).toBe(409);
    expect(logAction).not.toHaveBeenCalled();
  });
});
