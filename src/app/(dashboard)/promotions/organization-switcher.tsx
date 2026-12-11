"use client";

import { useRouter } from "next/navigation";
import { Label } from "@/components/ui/label";
import type { Organization } from "@/lib/admin-types";

export function PromotionOrganizationSwitcher({ selectedId, organizations }: {
  selectedId: string;
  organizations: Organization[];
}) {
  const router = useRouter();

  return (
    <div className="space-y-2">
      <Label htmlFor="promotion-organization">Organization</Label>
      <select id="promotion-organization" value={selectedId}
        className="block w-full rounded-md border bg-white px-3 py-2 text-sm sm:w-72"
        onChange={(event) => router.push(`/promotions/${event.target.value}`)}>
        {organizations.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
      </select>
    </div>
  );
}
