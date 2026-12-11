"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { adminApi } from "@/lib/admin-api";

export function PublicationButton({ organizationId, promotionId, isPublished }: {
  organizationId: string;
  promotionId: string;
  isPublished: boolean;
}) {
  const router = useRouter();
  const [published, setPublished] = useState(isPublished);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function togglePublication() {
    setPending(true);
    setError("");
    try {
      const result = await adminApi.setPromotionPublication(organizationId, promotionId, !published);
      setPublished(result.isPublished);
      router.refresh();
    } catch (error) {
      setError(error instanceof Error ? error.message : "Could not change publication.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <span role="status">{published ? "Published" : "Draft"}</span>
      <Button variant="outline" size="sm" onClick={togglePublication} disabled={pending}>
        {published ? "Unpublish" : "Publish"}
      </Button>
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
    </div>
  );
}
