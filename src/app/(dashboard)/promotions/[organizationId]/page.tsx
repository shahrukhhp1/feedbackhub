import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { getPromotionWorkspace } from "@/server/services/promotions.service";
import { Button } from "@/components/ui/button";
import { PublicationButton } from "../publication-button";
import { getPromotionDashboardUser, listPromotionOrganizations } from "../promotion-access";
import { PromotionOrganizationSwitcher } from "../organization-switcher";

export default async function OrganizationPromotionsPage({ params }: {
  params: Promise<{ organizationId: string }>;
}) {
  const user = await getPromotionDashboardUser();
  const organizationId = z.uuid().safeParse((await params).organizationId);
  if (!organizationId.success) notFound();

  const [workspace, organizations] = await Promise.all([
    getPromotionWorkspace(organizationId.data, user),
    listPromotionOrganizations(user),
  ]);
  if (!workspace) notFound();
  const { organization, apps, items } = workspace;
  const appNames = new Map(apps.map((app) => [app.id, app.name]));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold">Promotions</h1>
        <div className="flex flex-wrap items-center gap-4">
          {(user.role === "superadmin" || organization.ownerUserId === user.id) && (
            <Link href={`/organizations/${organization.id}/members`} className="text-sm underline">
              Manage members
            </Link>
          )}
          {apps.length > 0 && (
            <Button asChild>
              {/* Load the editor document so its image policy takes effect. */}
              <a href={`/promotions/${organization.id}/new`}>New promotion</a>
            </Button>
          )}
        </div>
      </div>
      <PromotionOrganizationSwitcher selectedId={organization.id} organizations={organizations} />
      <section className="space-y-2" aria-labelledby="promotion-list">
        <h2 id="promotion-list" className="text-lg font-medium">All promotions</h2>
        {items.some((item) => item.audienceAppId !== null) && (
          <p className="text-sm text-gray-600">
            Unpublishing a targeted promotion can reveal a another published promotion for the same app that targets all other apps.
          </p>
        )}
        {items.length === 0 ? (
          <p className="text-sm text-gray-600">
            {apps.length > 0 ? "No promotions yet." : "Assign an app to this organization before creating a promotion."}
          </p>
        ) : (
          <ul className="divide-y rounded-md border bg-white">
            {items.map((item) => (
              <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm">
                <div>
                  <a className="font-medium underline" href={`/promotions/${organization.id}/${item.id}`}>
                    {appNames.get(item.promotedAppId) ?? item.promotedAppId}
                  </a>
                  <p className="text-gray-600">
                    {item.platform === "all" ? "All" : item.platform} · {item.audienceAppId === null
                      ? "All other apps"
                      : (appNames.get(item.audienceAppId) ?? item.audienceAppId)}
                  </p>
                </div>
                <PublicationButton
                  key={String(item.isPublished)}
                  organizationId={organization.id}
                  promotionId={item.id}
                  isPublished={item.isPublished}
                />
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
