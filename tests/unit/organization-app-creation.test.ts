import { PgDialect } from "drizzle-orm/pg-core";
import type { SQL } from "drizzle-orm";
import { beforeEach, expect, it, vi } from "vitest";
import { createApp, listAppCreationOrganizations, listAppCreationQuotas } from "@/server/repositories/apps";

const mocks = vi.hoisted(() => ({
  execute: vi.fn(),
  accounts: vi.fn(),
  insert: vi.fn(),
  createAppMember: vi.fn(),
  assertAppCapacity: vi.fn(),
}));

vi.mock("@/server/db", () => ({
  getDb: () => ({
    execute: mocks.execute,
    transaction: (run: (tx: object) => unknown) => run({
      execute: mocks.execute,
      select: () => ({ from: () => ({ where: () => ({ orderBy: () => ({ for: mocks.accounts }) }) }) }),
      insert: () => ({ values: () => ({ onConflictDoNothing: () => ({ returning: mocks.insert }) }) }),
    }),
  }),
}));
vi.mock("@/server/repositories/app-members", () => ({ createAppMember: mocks.createAppMember }));
vi.mock("@/server/repositories/organization-quotas", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/server/repositories/organization-quotas")>(),
  assertAppCapacity: mocks.assertAppCapacity,
  lockOrganizationOwner: vi.fn(),
}));

const developer = { id: "developer", role: "viewer", isVip: false, disabledAt: null };
const owner = { id: "owner", role: "admin", isVip: true, disabledAt: null };
const input = {
  name: "Example app",
  slug: "example-app",
  clientKey: "synthetic-key",
  createdBy: developer.id,
  organizationId: "00000000-0000-4000-8000-000000000001",
};
const dialect = new PgDialect();

beforeEach(() => {
  vi.resetAllMocks();
  mocks.accounts.mockResolvedValue([developer, owner]);
});

it("lists eligible organizations for a developer without exposing unrelated organizations", async () => {
  mocks.execute.mockResolvedValueOnce([{ id: input.organizationId, name: "Example org" }]);
  await expect(listAppCreationOrganizations(developer.id, developer.role))
    .resolves.toEqual([{ id: input.organizationId, name: "Example org" }]);

  const query = dialect.sqlToQuery(mocks.execute.mock.calls[0]![0] as SQL);
  expect(query.sql).toContain("member.organization_id = org.id");
  expect(query.sql).toContain("member.role IN ('admin', 'developer') AND member.disabled_at IS NULL");
  expect(query.params).toContain(developer.id);
});

it("charges a developer-created app to the owner and assigns admin access to the owner", async () => {
  mocks.execute.mockResolvedValueOnce([{ owner_id: owner.id }]).mockResolvedValueOnce([{}]);
  mocks.insert.mockResolvedValueOnce([{ id: "new-app" }]);

  await expect(createApp(input)).resolves.toEqual({ id: "new-app" });
  expect(mocks.assertAppCapacity).toHaveBeenCalledWith(expect.anything(), owner);
  expect(mocks.createAppMember).toHaveBeenCalledExactlyOnceWith({
    appId: "new-app", userId: owner.id, appRole: "admin", createdBy: developer.id,
  }, expect.anything());
});

it("rejects creation before writing when the actor has no active creator role in the organization", async () => {
  mocks.execute.mockResolvedValueOnce([{ owner_id: owner.id }]).mockResolvedValueOnce([]);

  await expect(createApp(input)).rejects.toMatchObject({ status: 403 });
  expect(mocks.assertAppCapacity).not.toHaveBeenCalled();
  expect(mocks.insert).not.toHaveBeenCalled();
  expect(mocks.createAppMember).not.toHaveBeenCalled();
});

it("stops app creation when the organization owner's quota is full", async () => {
  mocks.execute.mockResolvedValueOnce([{ owner_id: owner.id }]).mockResolvedValueOnce([{}]);
  mocks.assertAppCapacity.mockRejectedValueOnce(new Error("App limit reached"));

  await expect(createApp(input)).rejects.toThrow("App limit reached");
  expect(mocks.insert).not.toHaveBeenCalled();
});

it("reports shared owner quotas once and keeps ownerless organizations separate", async () => {
  mocks.execute.mockResolvedValueOnce([
    { organizationNames: ["First", "Second"], used: 62, ownerRole: "admin", isVip: true },
    { organizationNames: ["Third"], used: 2, ownerRole: null, isVip: null },
    { organizationNames: ["Fourth"], used: 7, ownerRole: "superadmin", isVip: false },
  ]);

  await expect(listAppCreationQuotas(developer.id, developer.role)).resolves.toEqual([
    { organizationNames: ["First", "Second"], used: 62, limit: 100 },
    { organizationNames: ["Third"], used: 2, limit: 5 },
    { organizationNames: ["Fourth"], used: 7, limit: null },
  ]);

  const query = dialect.sqlToQuery(mocks.execute.mock.calls[0]![0] as SQL);
  expect(query.sql).toContain("GROUP BY org.owner_user_id");
  expect(query.sql).toContain("org.owner_user_id = quota.owner_user_id");
  expect(query.sql).toContain("org.id = quota.unowned_organization_id");
  expect(query.sql).not.toContain("app.status");
});
