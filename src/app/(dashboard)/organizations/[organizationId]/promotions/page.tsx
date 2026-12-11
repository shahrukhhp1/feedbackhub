import { redirect } from "next/navigation";

export default async function OrganizationPromotionsRedirect({ params }: {
  params: Promise<{ organizationId: string }>;
}) {
  const { organizationId } = await params;
  redirect(`/promotions/${encodeURIComponent(organizationId)}`);
}
