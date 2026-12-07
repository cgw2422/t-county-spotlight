"use client";
import { useState } from "react";
import { Trash2 } from "lucide-react";
import type { OrgPhoto } from "@/lib/gives/constants";

/**
 * Gallery photos on an organization (e.g. carried over from a business listing): edit alt text or remove.
 * Stored as JSON in a hidden input; the server keeps only photos the listing already had.
 */
export function OrgPhotosField({ defaultValue }: { defaultValue: OrgPhoto[] }) {
  const [photos, setPhotos] = useState(defaultValue);
  return (
    <div data-testid="org-photos-field">
      <input type="hidden" name="photos" value={JSON.stringify(photos)} />
      {photos.length === 0 ? <p className="text-sm text-slate-500">No photos.</p> : (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {photos.map((p, i) => (
            <li key={p.url} className="space-y-1.5">
              <div className="relative aspect-[4/3] overflow-hidden rounded-lg bg-slate-100">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={p.url} alt="" className="h-full w-full object-cover" />
                <button type="button" onClick={() => setPhotos((x) => x.filter((_, j) => j !== i))} className="absolute right-1.5 top-1.5 grid h-9 w-9 place-items-center rounded-full bg-white/95 text-red-700 shadow" aria-label={`Remove photo ${i + 1}`}><Trash2 className="h-4 w-4" /></button>
              </div>
              <input className="input py-1.5 text-sm" maxLength={200} placeholder="Describe the photo (alt text)" aria-label={`Photo ${i + 1} description`} value={p.alt ?? ""}
                onChange={(e) => setPhotos((x) => x.map((q, j) => (j === i ? { ...q, alt: e.target.value } : q)))} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
