import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { getSession } from "@/server/auth/session";
import { listOrganizationMembers } from "@/server/services/organization-members.service";
import { AddOrganizationMemberForm, RemoveOrganizationMemberButton } from "./member-forms";

export default async function OrganizationMembersPage({ params }: {
  params: Promise<{ organizationId: string }>;
}) {
  const session = await getSession();
  if (!session?.user) redirect("/login");
  const { user } = session;
  if (user.mustChangePassword) redirect("/change-password");
  if (user.disabledAt || (user.role !== "admin" && user.role !== "superadmin")) redirect("/dashboard");

  const organizationId = z.uuid().safeParse((await params).organizationId);
  if (!organizationId.success) notFound();

  const workspace = await listOrganizationMembers(organizationId.data, { id: user.id, role: user.role });
  if (!workspace) notFound();
  const { organization, members } = workspace;

  return (
    <div className="space-y-6">
      <Link href={`/organizations/${organization.id}/promotions`} className="text-sm underline">
        Back to promotions
      </Link>
      <h1 className="text-2xl font-semibold">{organization.name} members</h1>
      <p className="text-sm text-gray-600">
        Organization admins can create, publish, and unpublish promotions. App access is managed separately.
      </p>
      <AddOrganizationMemberForm organizationId={organization.id} />
      <section className="space-y-2" aria-labelledby="organization-admins">
        <h2 id="organization-admins" className="text-lg font-medium">Organization admins</h2>
        {members.length === 0 ? (
          <p className="text-sm text-gray-600">No additional admins.</p>
        ) : (
          <ul className="divide-y rounded-md border bg-white">
            {members.map((member) => (
              <li key={member.userId} className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm">
                <div>
                  <p className="font-medium">{member.name}</p>
                  <p className="text-gray-600">{member.email}</p>
                  {(member.disabledAt || member.role !== "admin") && (
                    <p className="text-gray-600">Access inactive</p>
                  )}
                </div>
                <RemoveOrganizationMemberButton organizationId={organization.id}
                  userId={member.userId} email={member.email} />
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
