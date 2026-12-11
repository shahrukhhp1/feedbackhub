import { describe, expect, it, vi } from "vitest";
import { assertAppCapacity, assertOrganizationCapacity } from "@/server/repositories/organization-quotas";

type Transaction = Parameters<typeof assertAppCapacity>[0];

function transactionWithUsage(total: number) {
  const query = {
    from: vi.fn().mockReturnThis(),
    innerJoin: vi.fn().mockReturnThis(),
    where: vi.fn().mockResolvedValue([{ total }]),
  };
  return { tx: { select: vi.fn().mockReturnValue(query) } as unknown as Transaction, query };
}

describe("organization quotas", () => {
  it.each([[false, 1, 5], [true, 10, 100]] as const)(
    "enforces account limits with VIP status %s",
    async (isVip, organizationLimit, appLimit) => {
      const owner = { id: "owner", isVip };
      await expect(assertOrganizationCapacity(transactionWithUsage(organizationLimit - 1).tx, owner))
        .resolves.toBeUndefined();
      await expect(assertOrganizationCapacity(transactionWithUsage(organizationLimit).tx, owner))
        .rejects.toMatchObject({ status: 409 });
      const available = transactionWithUsage(appLimit - 1);
      await expect(assertAppCapacity(available.tx, owner)).resolves.toBeUndefined();
      expect(available.query.innerJoin).toHaveBeenCalledOnce();
      await expect(assertAppCapacity(transactionWithUsage(appLimit).tx, owner))
        .rejects.toMatchObject({ status: 409 });
    },
  );

  it("blocks more apps after removing VIP from an over-quota account", async () => {
    await expect(assertAppCapacity(transactionWithUsage(50).tx, { id: "owner", isVip: false }))
      .rejects.toMatchObject({ status: 409 });
  });
});
