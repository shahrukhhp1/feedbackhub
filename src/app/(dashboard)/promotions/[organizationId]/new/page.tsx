import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { getPromotionWorkspace } from "@/server/services/promotions.service";
import { getPromotionDashboardUser } from "../../promotion-access";
import { PromotionForm } from "../../promotion-form";

export default async function NewPromotionPage({ params }: {
  params: Promise<{ organizationId: string }>;
}) {
  const user = await getPromotionDashboardUser();
  const organizationId = z.uuid().safeParse((await params).organizationId);
  if (!organizationId.success) notFound();

  const workspace = await getPromotionWorkspace(organizationId.data, user);
  if (!workspace) notFound();
  const { organization, apps } = workspace;
  const listPath = `/promotions/${organization.id}`;
  if (apps.length === 0) redirect(listPath);

  return (
    <div className="space-y-6">
      <Button asChild variant="outline" size="icon">
        <Link href={listPath} aria-label="Back to promotions">
          <ArrowLeft aria-hidden />
        </Link>
      </Button>
      <h1 className="text-2xl font-semibold">New promotion</h1>
      <PromotionForm organizationId={organization.id} apps={apps} />
    </div>
  );
}
