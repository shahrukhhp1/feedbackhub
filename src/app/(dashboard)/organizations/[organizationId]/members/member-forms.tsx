"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { adminApi } from "@/lib/admin-api";

export function AddOrganizationMemberForm({ organizationId }: { organizationId: string }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setNotice("");
    setError("");
    try {
      await adminApi.addOrganizationMember(organizationId, email.trim());
      setEmail("");
      setNotice("Organization admin added.");
      router.refresh();
    } catch (error) {
      setError(error instanceof Error ? error.message : "Could not add the organization admin.");
    } finally {
      setPending(false);
    }
  }

  return (
    <form className="space-y-2" onSubmit={submit}>
      <Label htmlFor="member-email">Existing admin email</Label>
      <div className="flex flex-wrap gap-2">
        <Input id="member-email" type="email" className="w-full sm:w-80"
          value={email} onChange={(event) => setEmail(event.target.value)} required maxLength={320} disabled={pending} />
        <Button type="submit" disabled={pending || !email.trim()}>Add admin</Button>
      </div>
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      <p role="status" className="text-sm">{notice}</p>
    </form>
  );
}

export function RemoveOrganizationMemberButton({ organizationId, userId, email }: {
  organizationId: string;
  userId: string;
  email: string;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function remove() {
    setPending(true);
    setError("");
    try {
      await adminApi.removeOrganizationMember(organizationId, userId);
      router.refresh();
    } catch (error) {
      setError(error instanceof Error ? error.message : "Could not remove the organization admin.");
      setPending(false);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button type="button" size="sm" variant="outline" onClick={remove}
        disabled={pending} aria-label={`Remove organization access for ${email}`}>
        {pending ? "Removing…" : "Remove"}
      </Button>
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
    </div>
  );
}
