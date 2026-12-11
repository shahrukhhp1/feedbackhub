import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/server/auth/session";
import { listOrganizationAssignments } from "@/server/services/organizations.service";
import { AppOrganizationForm, CreateOrganizationForm } from "./organization-forms";

export default async function OrganizationsPage() {
  const session = await getSession();
  if (!session?.user) redirect("/login");
  if (session.user.mustChangePassword) redirect("/change-password");
  const isSuperadmin = session.user.role === "superadmin";
  if (session.user.disabledAt || (!isSuperadmin && session.user.role !== "admin")) {
    redirect("/dashboard");
  }

  const { organizations, apps } = await listOrganizationAssignments(isSuperadmin ? undefined : session.user.id);

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Organizations</h1>
      <CreateOrganizationForm />
      {organizations.length > 0 && (
        <ul aria-label="Existing organizations" className="flex flex-wrap gap-2">
          {organizations.map((organization) => (
            <li key={organization.id} className="rounded-md border bg-white px-3 py-1 text-sm">
              <Link className="underline" href={`/organizations/${organization.id}/promotions`}>
                {organization.name}
              </Link>
            </li>
          ))}
        </ul>
      )}
      {isSuperadmin && <section className="space-y-3" aria-labelledby="app-assignments">
        <h2 id="app-assignments" className="text-lg font-medium">App assignments</h2>
        <p className="text-sm text-gray-600">
          Each app can belong to one organization. App permissions are managed separately.
        </p>
        {apps.length === 0 ? (
          <p className="text-sm text-gray-600">There are no apps to assign yet.</p>
        ) : (
          <ul className="divide-y rounded-md border bg-white">
            {apps.map((app) => (
              <li key={app.id} className="flex flex-wrap items-center justify-between gap-3 p-3">
                <div>
                  <div className="font-medium">{app.name}</div>
                  <div className="text-sm text-gray-600">{app.slug}</div>
                </div>
                <AppOrganizationForm key={app.organizationId} app={app} organizations={organizations} />
              </li>
            ))}
          </ul>
        )}
      </section>}
    </div>
  );
}
