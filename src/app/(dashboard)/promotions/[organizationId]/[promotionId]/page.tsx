import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { notFound } from "next/navigation";
import { z } from "zod";
import { getPromotionWorkspace } from "@/server/services/promotions.service";
import { getPromotionDashboardUser } from "../../promotion-access";
import { PromotionForm } from "../../promotion-form";

const pathSchema = z.object({ organizationId: z.uuid(), promotionId: z.uuid() });

export default async function EditPromotionPage({ params }: {
  params: Promise<{ organizationId: string; promotionId: string }>;
}) {
  const user = await getPromotionDashboardUser();
  const path = pathSchema.safeParse(await params);
  if (!path.success) notFound();

  const { organizationId, promotionId } = path.data;
  const workspace = await getPromotionWorkspace(organizationId, user, promotionId);
  const promotion = workspace?.items[0];
  if (!workspace || !promotion) notFound();

  return (
    <div className="space-y-6">
      <Button asChild variant="outline" size="icon">
        <Link href={`/promotions/${organizationId}`} aria-label="Back to promotions">
          <ArrowLeft aria-hidden />
        </Link>
      </Button>
      <h1 className="text-2xl font-semibold">Edit promotion</h1>
      <PromotionForm key={promotion.id} organizationId={organizationId} apps={workspace.apps} promotion={promotion} />
    </div>
  );
}
