"use client";

import { useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { adminApi } from "@/lib/admin-api";
import { promotionDraftPlatformSchema, type PromotionDetailsInput } from "@/server/validation/promotions";

import { PromotionPreview } from "./promotion-preview";
import { PublicationButton } from "./publication-button";

type AppOption = { id: string; name: string; slug: string };

type EditablePromotion = Omit<PromotionDetailsInput, "platform"> & {
  id: string;
  platform: string;
  isPublished: boolean;
};

export function PromotionForm({ organizationId, apps, promotion }: {
  organizationId: string;
  apps: AppOption[];
  promotion?: EditablePromotion;
}) {
  const router = useRouter();
  const [promotedAppId, setPromotedAppId] = useState(promotion?.promotedAppId ?? "");
  const [audienceAppId, setAudienceAppId] = useState(promotion?.audienceAppId ?? "");
  const [storeUrl, setStoreUrl] = useState(promotion?.storeUrl ?? "");
  const [iconUrl, setIconUrl] = useState(promotion?.iconUrl ?? "");
  const [imageUrl, setImageUrl] = useState(promotion?.imageUrl ?? "");
  const [text, setText] = useState(promotion?.text ?? "");
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [openingDraft, startOpeningDraft] = useTransition();
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setPending(true);
    setNotice("");
    setError("");
    try {
      const input: PromotionDetailsInput = {
        promotedAppId,
        audienceAppId: audienceAppId || null,
        platform: promotionDraftPlatformSchema.parse(data.get("platform")),
        storeUrl: storeUrl.trim(),
        iconUrl: iconUrl.trim() || null,
        imageUrl: imageUrl.trim() || null,
        text: text.trim() || null,
      };
      if (promotion) {
        await adminApi.editPromotion(organizationId, promotion.id, input);
        setHasUnsavedChanges(false);
        setNotice("Promotion saved.");
        router.refresh();
      } else {
        const draft = await adminApi.createPromotionDraft(organizationId, input);
        startOpeningDraft(() => router.replace(`/promotions/${organizationId}/${draft.id}`));
      }
    } catch (error) {
      setError(error instanceof Error ? error.message : "Could not save the promotion.");
    } finally {
      setPending(false);
    }
  }

  const selectClass = "w-full rounded-md border bg-white px-3 py-2 text-sm";

  return (
    <form onSubmit={submit} onChange={() => setHasUnsavedChanges(true)} className="rounded-lg border bg-white p-5">
      <fieldset disabled={pending || openingDraft} className="space-y-4">
        <legend className="font-semibold">Promotion details</legend>
        {promotion?.isPublished && (
          <p className="text-sm text-gray-600">This promotion is published. Saved changes appear in the client catalog.</p>
        )}
        <p className="text-sm text-gray-600">
          Use HTTPS links for the destination and any artwork.
        </p>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="promoted-app">Promoted app</Label>
            <select id="promoted-app" className={selectClass} value={promotedAppId} required
              onChange={(event) => {
                const id = event.target.value;
                setPromotedAppId(id);
                if (id === audienceAppId) setAudienceAppId("");
              }}>
              <option value="">Choose an app</option>
              {apps.map((app) => <option key={app.id} value={app.id}>{app.name} ({app.slug})</option>)}
            </select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="audience-app">Audience</Label>
            <select id="audience-app" className={selectClass} value={audienceAppId}
              onChange={(event) => setAudienceAppId(event.target.value)}>
              <option value="">All other apps in this organization</option>
              {apps.filter((app) => app.id !== promotedAppId).map((app) => (
                <option key={app.id} value={app.id}>Only {app.name} ({app.slug})</option>
              ))}
            </select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="platform">Platform</Label>
            <select id="platform" name="platform" className={selectClass} defaultValue={promotion?.platform ?? "android"}>
              <option value="android">Android</option>
              <option value="ios">iOS</option>
              <option value="web">Web</option>
              <option value="all">All</option>
            </select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="store-url">Store or website URL</Label>
            <Input id="store-url" name="storeUrl" type="url" maxLength={2048}
              value={storeUrl} onChange={(event) => setStoreUrl(event.target.value)} aria-describedby="store-url-help" required />
            <p id="store-url-help" className="text-sm text-gray-600">
              To distinguish traffic by source app, use a different campaign link for each source.
              Add a <code>referrer</code> parameter to Google Play links for{" "}
              <a href="https://developer.android.com/google/play/installreferrer" className="underline">Install Referrer</a>,
              or paste a{" "}
              <a href="https://developer.apple.com/help/app-store-connect-analytics/acquisition/campaign-links" className="underline">
                campaign link from App Store Connect
              </a>{" "}for iOS.
            </p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="icon-url">Icon URL (optional)</Label>
            <Input
              id="icon-url" name="iconUrl" type="url" maxLength={2048} value={iconUrl} onChange={(event) => setIconUrl(event.target.value)}
              placeholder="https://play-lh.googleusercontent.com/…"
              aria-describedby="icon-url-help"
            />
            <p id="icon-url-help" className="text-sm text-gray-600">
              Right-click your app icon on Google Play and choose Copy image address.
            </p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="image-url">Image URL (optional)</Label>
            <Input
              id="image-url" name="imageUrl" type="url" maxLength={2048} value={imageUrl} onChange={(event) => setImageUrl(event.target.value)}
              placeholder="https://play-lh.googleusercontent.com/…"
              aria-describedby="image-url-help"
            />
            <p id="image-url-help" className="text-sm text-gray-600">
              Copy the image address of a Google Play screenshot or use any HTTPS image URL.
            </p>
          </div>
        </div>
        <div className="space-y-2">
          <Label htmlFor="promotion-text">Promotional text (optional)</Label>
          <textarea id="promotion-text" name="text" className={selectClass} rows={3} maxLength={500} value={text} onChange={(event) => setText(event.target.value)} />
        </div>
        <PromotionPreview
          appName={apps.find((app) => app.id === promotedAppId)?.name}
          storeUrl={storeUrl}
          iconUrl={iconUrl}
          imageUrl={imageUrl}
          text={text}
        />
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" disabled={!promotedAppId}>
            {openingDraft ? "Opening draft…" : pending ? "Saving…" : promotion ? "Save changes" : "Create draft"}
          </Button>
          {promotion && (
            <PublicationButton
              organizationId={organizationId}
              promotionId={promotion.id}
              isPublished={promotion.isPublished}
              disablePublish={hasUnsavedChanges}
            />
          )}
        </div>
      </fieldset>
      {error && <p role="alert" className="mt-3 text-sm text-red-600">{error}</p>}
      <p role="status" className="text-sm">{notice}</p>
    </form>
  );
}
