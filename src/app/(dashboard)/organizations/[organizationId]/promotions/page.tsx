import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { getSession } from "@/server/auth/session";
import { getPromotionWorkspace } from "@/server/services/promotions.service";
import { PromotionForm } from "./promotion-form";
import { PublicationButton } from "./publication-button";

export default async function OrganizationPromotionsPage({ params }: {
  params: Promise<{ organizationId: string }>;
}) {
  const session = await getSession();
  if (!session?.user) redirect("/login");
  const { user } = session;
  if (user.mustChangePassword) redirect("/change-password");
  if (user.disabledAt || (user.role !== "admin" && user.role !== "superadmin")) redirect("/dashboard");

  const organizationId = z.uuid().safeParse((await params).organizationId);
  if (!organizationId.success) notFound();

  const workspace = await getPromotionWorkspace(organizationId.data, { id: user.id, role: user.role });
  if (!workspace) notFound();
  const { organization, apps, items } = workspace;
  const appNames = new Map(apps.map((app) => [app.id, app.name]));

  return (
    <div className="space-y-6">
      <Link href="/organizations" className="text-sm underline">Organizations</Link>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold">{organization.name} promotions</h1>
        {(user.role === "superadmin" || organization.ownerUserId === user.id) && (
          <Link href={`/organizations/${organization.id}/members`} className="text-sm underline">
            Manage members
          </Link>
        )}
      </div>
      {apps.length > 0 ? (
        <PromotionForm organizationId={organization.id} apps={apps} />
      ) : (
        <p className="text-sm text-gray-600">This organization needs an app before you can create a promotion.</p>
      )}
      <section className="space-y-2" aria-labelledby="promotion-list">
        <h2 id="promotion-list" className="text-lg font-medium">Promotions</h2>
        {items.some((item) => item.audienceAppId !== null) && (
          <p className="text-sm text-gray-600">
            Unpublishing a targeted promotion can reveal a published promotion for the same app and platform that targets all other apps.
          </p>
        )}
        {items.length === 0 ? <p className="text-sm text-gray-600">No promotions yet.</p> : (
          <ul className="divide-y rounded-md border bg-white">
            {items.map((item) => (
              <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm">
                <div>
                  <p className="font-medium">{appNames.get(item.promotedAppId) ?? item.promotedAppId}</p>
                  <p className="text-gray-600">
                    {item.platform} · {item.audienceAppId === null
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
