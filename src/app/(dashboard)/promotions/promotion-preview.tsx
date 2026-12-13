"use client";

import { useState } from "react";
import { Check, X } from "lucide-react";
import { promotionUrlSchema } from "@/server/validation/promotions";

function ArtworkPreview({ url, label, className }: {
  url: string;
  label: string;
  className: string;
}) {
  const [status, setStatus] = useState<"loading" | "ready" | "failed">("loading");
  const image = promotionUrlSchema.safeParse(url);
  const failed = !image.success || status === "failed";

  return (
    <div className="space-y-2">
      {image.success && status !== "failed" && (
        // Preview the exact URL in the browser without using the server-side image optimizer.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={image.data} alt={label} className={className} referrerPolicy="no-referrer"
          onLoad={() => setStatus("ready")} onError={() => setStatus("failed")} />
      )}
      <p role="status" className={`flex items-center gap-1.5 text-sm ${failed ? "text-red-700" : status === "ready" ? "text-green-700" : "text-gray-600"}`}>
        {failed && <X className="h-4 w-4" aria-hidden />}
        {status === "ready" && <Check className="h-4 w-4" aria-hidden />}
        {!image.success ? `${label} needs a valid HTTPS URL.` :
          status === "failed" ? `${label} could not load.` :
          status === "ready" ? `${label} loaded.` : `Loading ${label.toLowerCase()}…`}
      </p>
    </div>
  );
}

export function PromotionPreview({ appName, storeUrl, iconUrl, imageUrl, text }: {
  appName?: string;
  storeUrl: string;
  iconUrl: string;
  imageUrl: string;
  text: string;
}) {
  const destination = promotionUrlSchema.safeParse(storeUrl);

  return (
    <section aria-labelledby="promotion-preview-heading" className="space-y-3 border-t border-gray-200 pt-5">
      <h2 id="promotion-preview-heading" className="font-semibold">Preview</h2>
      <div className="max-w-lg space-y-4 rounded-xl border border-gray-200 bg-gray-50 p-4">
        <div className="flex flex-wrap items-start gap-3">
          {iconUrl.trim() && (
            <ArtworkPreview key={iconUrl.trim()} url={iconUrl} label="Icon"
              className="h-14 w-14 rounded-xl border border-gray-200 bg-white object-contain" />
          )}
          <div className="min-w-0 flex-1">
            <h3 className="break-words font-medium">{appName ?? "Choose an app to preview"}</h3>
            {text.trim() && <p className="mt-1 whitespace-pre-wrap break-words text-sm text-gray-700">{text.trim()}</p>}
          </div>
        </div>
        {imageUrl.trim() && (
          <ArtworkPreview key={imageUrl.trim()} url={imageUrl} label="Image"
            className="max-h-64 w-full rounded-lg border border-gray-200 bg-white object-contain" />
        )}
        {destination.success ? (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <a href={destination.data} target="_blank" rel="noopener noreferrer"
              className="font-medium text-blue-700 underline">Open destination (new tab)</a>
            <span role="status" className="flex items-center gap-1.5 text-sm text-green-700">
              <Check className="h-4 w-4" aria-hidden /> HTTPS link ready to test
            </span>
          </div>
        ) : storeUrl.trim() ? (
          <p role="status" className="flex items-center gap-1.5 text-sm text-red-700">
            <X className="h-4 w-4" aria-hidden /> Destination needs a valid HTTPS URL.
          </p>
        ) : (
          <p className="text-sm text-gray-600">Enter a destination URL to test the link.</p>
        )}
      </div>
    </section>
  );
}
