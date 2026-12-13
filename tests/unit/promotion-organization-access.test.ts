import { PgDialect } from "drizzle-orm/pg-core";
import { expect, it, vi } from "vitest";
import { canAccessOrganizationPromotions } from "@/server/repositories/organizations";

vi.mock("@/server/db", () => ({ getDb: vi.fn() }));

it("wraps the promotion membership subquery in parentheses", () => {
  const condition = canAccessOrganizationPromotions("test-admin");
  if (!condition) throw new Error("Expected a promotion access condition");

  const { sql } = new PgDialect().sqlToQuery(condition);
  expect(sql).toMatch(/exists\s*\(\s*select 1 from "organization_members"[\s\S]*"disabled_at" is null\s*\)/);
});
