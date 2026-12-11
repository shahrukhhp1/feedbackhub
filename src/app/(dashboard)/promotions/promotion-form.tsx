"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { adminApi } from "@/lib/admin-api";
import { promotionPlatformSchema, type PromotionDetailsInput } from "@/server/validation/promotions";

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
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setPending(true);
    setNotice("");
    setError("");
    try {
      const input: PromotionDetailsInput = {
        promotedAppId,
        audienceAppId: audienceAppId || null,
        platform: promotionPlatformSchema.parse(data.get("platform")),
        storeUrl: String(data.get("storeUrl") ?? "").trim(),
        iconUrl: String(data.get("iconUrl") ?? "").trim() || null,
        imageUrl: String(data.get("imageUrl") ?? "").trim() || null,
        text: String(data.get("text") ?? "").trim() || null,
      };
      if (promotion) {
        await adminApi.editPromotion(organizationId, promotion.id, input);
        setNotice("Promotion saved.");
      } else {
        await adminApi.createPromotionDraft(organizationId, input);
        form.reset();
        setPromotedAppId("");
        setAudienceAppId("");
        setNotice("Promotion draft created.");
      }
      router.refresh();
    } catch (error) {
      setError(error instanceof Error ? error.message : "Could not save the promotion.");
    } finally {
      setPending(false);
    }
  }

  const selectClass = "w-full rounded-md border bg-white px-3 py-2 text-sm";

  return (
    <form onSubmit={submit} className="rounded-lg border bg-white p-5">
      <fieldset disabled={pending} className="space-y-4">
        <legend className="font-semibold">{promotion ? "Promotion details" : "New promotion"}</legend>
        {promotion?.isPublished && (
          <p className="text-sm text-gray-600">This promotion is published. Saved changes appear in the client catalog.</p>
        )}
        <p className="text-sm text-gray-600">
          Use the app’s store listing for Android or iOS. Web destinations and artwork require approved HTTPS hosts.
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
            </select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="store-url">Store or website URL</Label>
            <Input id="store-url" name="storeUrl" type="url" maxLength={2048} defaultValue={promotion?.storeUrl} required />
          </div>
          <div className="space-y-2">
            <Label htmlFor="icon-url">Icon URL (optional)</Label>
            <Input
              id="icon-url" name="iconUrl" type="url" maxLength={2048} defaultValue={promotion?.iconUrl ?? ""}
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
              id="image-url" name="imageUrl" type="url" maxLength={2048} defaultValue={promotion?.imageUrl ?? ""}
              placeholder="https://play-lh.googleusercontent.com/…"
              aria-describedby="image-url-help"
            />
            <p id="image-url-help" className="text-sm text-gray-600">
              Copy the image address of a Google Play screenshot or use another approved HTTPS image host.
            </p>
          </div>
          <div className="sm:col-span-2">
            <p className="text-sm text-gray-600">
              To use Google Play artwork, add <code>play-lh.googleusercontent.com</code> to{" "}
              <code>PROMOTION_ARTWORK_HOSTS</code> on the server.
            </p>
          </div>
        </div>
        <div className="space-y-2">
          <Label htmlFor="promotion-text">Promotional text (optional)</Label>
          <textarea id="promotion-text" name="text" className={selectClass} rows={3} maxLength={500} defaultValue={promotion?.text ?? ""} />
        </div>
        <Button type="submit" disabled={!promotedAppId}>{pending ? "Saving…" : promotion ? "Save changes" : "Create draft"}</Button>
      </fieldset>
      {error && <p role="alert" className="mt-3 text-sm text-red-600">{error}</p>}
      <p role="status" className="text-sm">{notice}</p>
    </form>
  );
}
