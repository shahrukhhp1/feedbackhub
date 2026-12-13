import { count, eq } from "drizzle-orm";
import { ApiError } from "@/server/api/errors";
import type { Database } from "@/server/db";
import { apps, organizations, user } from "@/server/db/schema";

type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];

export async function lockOrganizationOwner(tx: Transaction, userId: string) {
  const [owner] = await tx.select({
    id: user.id,
    role: user.role,
    isVip: user.isVip,
    disabledAt: user.disabledAt,
  }).from(user).where(eq(user.id, userId)).for("update");
  return owner;
}

export async function assertOrganizationCapacity(tx: Transaction, owner: { id: string; isVip: boolean }) {
  const limit = owner.isVip ? 10 : 1;
  const [usage] = await tx.select({ total: count() }).from(organizations)
    .where(eq(organizations.ownerUserId, owner.id));
  if (usage.total >= limit) {
    throw ApiError.conflict(`Organization limit reached (${limit})`);
  }
}

export function appLimit(isVip: boolean): number {
  return isVip ? 100 : 5;
}

export async function assertAppCapacity(tx: Transaction, owner: { id: string; isVip: boolean }) {
  const limit = appLimit(owner.isVip);
  const [usage] = await tx.select({ total: count() }).from(apps)
    .innerJoin(organizations, eq(apps.organizationId, organizations.id))
    .where(eq(organizations.ownerUserId, owner.id));
  if (usage.total >= limit) {
    throw ApiError.conflict(`App limit reached (${limit} across your organizations)`);
  }
}
