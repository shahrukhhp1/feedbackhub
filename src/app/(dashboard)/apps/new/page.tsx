"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { authClient } from "@/lib/auth-client";
import type { Organization } from "@/lib/admin-types";
import { adminApi } from "@/lib/admin-api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export default function NewAppPage() {
  const router = useRouter();
  const { data: session, isPending } = authClient.useSession();
  const requiresOrganization = !!session && session.user.role !== "superadmin";
  const [organizations, setOrganizations] = useState<Organization[] | null>(null);
  const [organizationId, setOrganizationId] = useState("");

  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [clientKey, setClientKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!requiresOrganization) return;
    let active = true;
    adminApi.listAppCreationOrganizations().then(({ items }) => {
      if (!active) return;
      setOrganizations(items);
      if (items.length === 1) setOrganizationId(items[0].id);
    }).catch((error: Error) => {
      if (active) setError(error.message);
    });
    return () => { active = false; };
  }, [requiresOrganization]);

  function handleNameChange(value: string) {
    setName(value);
    if (!slug || slug === slugify(name)) {
      setSlug(slugify(value));
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const result = await adminApi.createApp({ name, slug, organizationId: organizationId || undefined });
      setClientKey(result.clientKey);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create app");
      setLoading(false);
    }
  }

  if (clientKey) {
    return (
      <div className="mx-auto max-w-lg space-y-4 rounded-lg border border-green-200 bg-green-50 p-6">
        <h2 className="text-lg font-semibold text-gray-900">App created</h2>
        <p className="text-sm text-gray-600">
          Your client key is saved and always available on the app detail page.
        </p>
        <Button onClick={() => router.push("/apps")}>Continue to apps</Button>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-lg space-y-6">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-gray-900">New app</h2>
        <Button variant="ghost" asChild>
          <Link href="/apps">Cancel</Link>
        </Button>
      </div>

      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4 rounded-lg border border-gray-200 p-6">
        <div className="space-y-2">
          <Label htmlFor="name">Name</Label>
          <Input id="name" value={name} onChange={(e) => handleNameChange(e.target.value)} required />
        </div>
        <div className="space-y-2">
          <Label htmlFor="slug">Slug</Label>
          <Input
            id="slug"
            value={slug}
            onChange={(e) => setSlug(e.target.value)}
            required
            pattern="^[a-z0-9]+(?:-[a-z0-9]+)*$"
          />
          <p className="text-xs text-gray-500">Lowercase letters, numbers, and hyphens only.</p>
        </div>

        {requiresOrganization && (
          <div className="space-y-2">
            <Label htmlFor="organization">Organization</Label>
            <select id="organization" className="w-full rounded-md border bg-white px-3 py-2 text-sm"
              required value={organizationId} onChange={(event) => setOrganizationId(event.target.value)}>
              <option value="">Choose an organization</option>
              {organizations?.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
            </select>
            {organizations?.length === 0 && (
              session?.user.role === "admin" ? (
                <Link href="/organizations" className="text-sm underline">Create an organization or ask an organization admin for access.</Link>
              ) : (
                <p className="text-sm text-gray-600">Ask an organization admin for permission to create apps.</p>
              )
            )}
          </div>
        )}

        {error ? <p className="text-sm text-red-600">{error}</p> : null}

        <Button type="submit" disabled={loading || isPending || (requiresOrganization && !organizationId)}>
          {loading ? "Creating…" : "Create app"}
        </Button>
      </form>
    </div>
  );
}

function slugify(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}
