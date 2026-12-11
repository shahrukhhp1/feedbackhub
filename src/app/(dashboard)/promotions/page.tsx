import Link from "next/link";
import { redirect } from "next/navigation";
import { getPromotionDashboardUser, listPromotionOrganizations } from "./promotion-access";

export default async function PromotionsPage() {
  const user = await getPromotionDashboardUser();
  const [firstOrganization] = await listPromotionOrganizations(user);
  if (firstOrganization) redirect(`/promotions/${firstOrganization.id}`);

  return (
    <div className="space-y-3">
      <h1 className="text-2xl font-semibold">Promotions</h1>
      <p className="text-sm text-gray-600">You don’t have access to any organizations yet.</p>
      <Link href="/organizations" className="text-sm underline">Go to Organizations</Link>
    </div>
  );
}
