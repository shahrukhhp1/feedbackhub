import { PgDialect } from "drizzle-orm/pg-core";
import type { SQL } from "drizzle-orm";
import { beforeEach, expect, it, vi } from "vitest";
import {
  assertCanAssignAppMembers,
  assertCanManageApp,
  assertCanViewApp,
  getAccessibleAppIds,
  resolveAppIdFilter,
} from "@/server/auth/app-access";

const { execute } = vi.hoisted(() => ({ execute: vi.fn() }));
vi.mock("@/server/db", () => ({ getDb: () => ({ execute }) }));

const dialect = new PgDialect();

function executed(index: number) {
  return dialect.sqlToQuery(execute.mock.calls[index]![0] as SQL);
}

beforeEach(() => vi.resetAllMocks());

it("uses the same organization and app membership rules for listing and managing apps", async () => {
  execute.mockResolvedValueOnce([{ id: "app-a" }, { id: "app-b" }])
    .mockResolvedValueOnce([{ app_role: "admin" }]);

  await expect(resolveAppIdFilter("member", "viewer")).resolves.toEqual(["app-a", "app-b"]);
  await expect(assertCanManageApp("member", "viewer", "app-b")).resolves.toBeUndefined();

  const list = executed(0);
  const detail = executed(1);
  for (const query of [list, detail]) {
    expect(query.sql).toContain("organization_member.organization_id = app.organization_id");
    expect(query.sql).toContain("organization_member.role = 'admin' THEN 'admin'");
    expect(query.sql).toContain("organization_member.disabled_at IS NOT NULL THEN NULL");
    expect(query.sql).toContain("ELSE app_member.app_role");
    expect(query.params).toEqual(expect.arrayContaining(["member"]));
  }
  expect(list.sql).toContain("WHERE app_role IS NOT NULL");
  expect(detail.params).toContain("app-b");
});

it("keeps assigned viewer access read-only and denies missing app access", async () => {
  execute.mockResolvedValueOnce([{ app_role: "viewer" }])
    .mockResolvedValueOnce([{ app_role: "viewer" }])
    .mockResolvedValueOnce([{ app_role: null }]);

  await expect(assertCanViewApp("member", "admin", "assigned")).resolves.toBeUndefined();
  await expect(assertCanManageApp("member", "admin", "assigned")).rejects.toMatchObject({ code: "FORBIDDEN" });
  await expect(assertCanViewApp("member", "admin", "other")).rejects.toMatchObject({ code: "FORBIDDEN" });
});

it("preserves unrestricted access for superadmins", async () => {
  await expect(getAccessibleAppIds("operator", "superadmin")).resolves.toBeNull();
  await expect(assertCanManageApp("operator", "superadmin", "any-app")).resolves.toBeUndefined();
  expect(execute).not.toHaveBeenCalled();
});

it("allows organization developers to manage apps but forbids changing app memberships", async () => {
  execute.mockResolvedValue([{ app_role: "developer" }]);

  await expect(assertCanManageApp("developer", "viewer", "org-app")).resolves.toBeUndefined();
  await expect(assertCanAssignAppMembers("developer", "viewer", "org-app"))
    .rejects.toMatchObject({ code: "FORBIDDEN" });

  const detail = executed(1);
  expect(detail.sql.indexOf("WHEN organization_member.role = 'developer' THEN 'developer'")).toBeLessThan(
    detail.sql.indexOf("ELSE app_member.app_role"),
  );
  expect(detail.sql).toContain("WHEN organization_member.role = 'developer' THEN 'developer'");
});
