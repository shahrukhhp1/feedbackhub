"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { adminApi } from "@/lib/admin-api";
import type { Organization, OrganizationApp } from "@/lib/admin-types";

export function CreateOrganizationForm() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setMessage("");
    try {
      const organization = await adminApi.createOrganization(name);
      setName("");
      setMessage(`Created ${organization.name}.`);
      router.refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not create the organization.");
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-2">
      <label htmlFor="organization-name" className="text-sm font-medium">Organization name</label>
      <div className="flex flex-wrap gap-2">
        <Input id="organization-name" className="w-full sm:w-80" value={name}
          onChange={(event) => setName(event.target.value)} maxLength={60} required disabled={pending} />
        <Button disabled={pending || !name.trim()} type="submit">Create organization</Button>
      </div>
      <p role="status" className="text-sm text-gray-600">{message}</p>
    </form>
  );
}

export function AppOrganizationForm({ app, organizations }: {
  app: OrganizationApp;
  organizations: Organization[];
}) {
  const router = useRouter();
  const [selectedId, setSelectedId] = useState(app.organizationId ?? "");
  const [savedId, setSavedId] = useState(app.organizationId ?? "");
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setMessage("");
    try {
      const updated = await adminApi.assignAppOrganization(app.id, selectedId || null);
      setSavedId(updated.organizationId ?? "");
      setMessage("Assignment saved.");
      router.refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not save the assignment.");
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={submit} className="flex flex-wrap items-center gap-2">
      <select aria-label={`Organization for ${app.name}`} value={selectedId}
        onChange={(event) => setSelectedId(event.target.value)} disabled={pending}
        className="min-w-40 rounded-md border bg-white px-3 py-2 text-sm">
        <option value="">Unassigned</option>
        {organizations.map((organization) => (
          <option key={organization.id} value={organization.id}>{organization.name}</option>
        ))}
      </select>
      <Button type="submit" size="sm" variant="outline" disabled={pending || selectedId === savedId}>
        Save
      </Button>
      <span role="status" className="text-sm text-gray-600">{message}</span>
    </form>
  );
}
