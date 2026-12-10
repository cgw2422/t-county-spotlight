"use client";
import { useState } from "react";
import { ActionForm, Submit } from "@/components/admin/action-form";
import type { FormAction } from "@/components/admin/action-form";
import { PROMO_CATEGORIES, VERIFICATION_METHODS, WEEKDAY_KEYS, WEEKDAY_NAMES } from "@/lib/dining/shared";

export type OfferDefaults = {
  id?: string; businessId?: string; title?: string; description?: string | null; diningCategory?: string | null; isFree?: boolean | null; priceText?: string | null;
  recurring?: boolean; daysOfWeek?: string[]; startTime?: string | null; endTime?: string | null; startDate?: string; endDate?: string;
  minAge?: number | null; maxAge?: number | null; adultPurchaseRequired?: boolean | null; adultPurchaseNote?: string | null; kidsPerAdult?: number | null;
  serviceRestriction?: string | null; terms?: string | null; holidayExclusions?: string | null; excludedDates?: string[]; sourceUrl?: string | null;
  verificationMethod?: string | null; reverifyDays?: number | null; sourceType?: string | null;
};

const triVal = (v: boolean | null | undefined) => (v === true ? "yes" : v === false ? "no" : "");

/**
 * Kids Eat Free / discounted kids meals / specials / deals form. Kids offers always ask for the conditions families
 * need (ages, adult purchase, kids per adult, dine-in). `mode` "owner" hides staff-only verification fields.
 */
export function OfferForm({ action, d = {}, mode, businessField, submitLabel = "Save", extraButtons }: {
  action: FormAction; d?: OfferDefaults; mode: "admin" | "owner"; businessField?: React.ReactNode; submitLabel?: string; extraButtons?: React.ReactNode;
}) {
  const [cat, setCat] = useState(d.diningCategory ?? "kids_eat_free");
  const [recurring, setRecurring] = useState(d.recurring ?? true);
  const kids = cat === "kids_eat_free" || cat === "kids_discount";
  return (
    <ActionForm action={action} className="space-y-5" warnUnsaved>
      {d.id && <input type="hidden" name="id" value={d.id} />}
      {mode === "owner" && d.businessId && <input type="hidden" name="businessId" value={d.businessId} />}
      {businessField}
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm"><span className="label">Type of offer</span>
          <select name="diningCategory" className="input" value={cat} onChange={(e) => setCat(e.target.value)} data-testid="offer-category">
            {PROMO_CATEGORIES.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
          </select>
        </label>
        <label className="text-sm"><span className="label">Title</span>
          <input name="title" required maxLength={140} className="input" defaultValue={d.title ?? ""} placeholder={kids ? "Kids Eat Free Tuesdays" : "Taco Tuesday"} />
        </label>
      </div>
      <label className="block text-sm"><span className="label">Details</span>
        <textarea name="description" rows={3} maxLength={600} className="input" defaultValue={d.description ?? ""} placeholder={kids ? "One free kids meal from the kids menu with each adult entrée." : "$2 tacos all day."} />
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        {cat === "kids_eat_free" && (
          <label className="text-sm"><span className="label">Free or discounted?</span>
            <select name="isFree" className="input" defaultValue={d.isFree === false ? "no" : "yes"}><option value="yes">Completely free</option><option value="no">Discounted</option></select>
          </label>
        )}
        <label className="text-sm"><span className="label">Price or discount (optional)</span>
          <input name="priceText" maxLength={120} className="input" defaultValue={d.priceText ?? ""} placeholder={kids ? "$1.99 kids meals" : "Half-price wings"} />
        </label>
      </div>

      <fieldset className="rounded-xl border border-slate-200 p-3">
        <legend className="px-1 text-sm font-semibold text-navy-900">When</legend>
        <div className="flex flex-wrap gap-3 text-sm">
          <label className="flex min-h-10 items-center gap-2"><input type="radio" name="recurring" value="weekly" checked={recurring} onChange={() => setRecurring(true)} /> Every week</label>
          <label className="flex min-h-10 items-center gap-2"><input type="radio" name="recurring" value="one_time" checked={!recurring} onChange={() => setRecurring(false)} /> One time / date range</label>
        </div>
        {recurring && (
          <div className="mt-2 flex flex-wrap gap-2" data-testid="offer-days">
            {WEEKDAY_KEYS.map((k) => (
              <label key={k} className="flex min-h-10 items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 text-sm">
                <input type="checkbox" name="daysOfWeek" value={k} defaultChecked={d.daysOfWeek?.includes(k)} /> {WEEKDAY_NAMES[k].slice(0, 3)}
              </label>
            ))}
          </div>
        )}
        <div className="mt-3 grid gap-3 sm:grid-cols-4">
          <label className="text-sm"><span className="label">From (time)</span><input type="time" name="startTime" className="input" defaultValue={d.startTime ?? ""} /></label>
          <label className="text-sm"><span className="label">Until (time)</span><input type="time" name="endTime" className="input" defaultValue={d.endTime ?? ""} /></label>
          <label className="text-sm"><span className="label">{recurring ? "Starts on (optional)" : "Date"}</span><input type="date" name="startDate" className="input" defaultValue={d.startDate ?? ""} /></label>
          <label className="text-sm"><span className="label">{recurring ? "Ends on (optional)" : "Through (optional)"}</span><input type="date" name="endDate" className="input" defaultValue={d.endDate ?? ""} /></label>
        </div>
        <p className="help">Leave the times blank if the offer runs whenever the restaurant is open.</p>
        <div className="mt-2 grid gap-3 sm:grid-cols-2">
          <label className="text-sm"><span className="label">Not valid on these dates</span><input name="excludedDates" className="input" defaultValue={(d.excludedDates ?? []).join(", ")} placeholder="2026-12-25, 2027-01-01" /></label>
          <label className="text-sm"><span className="label">Holiday exclusions (in words)</span><input name="holidayExclusions" maxLength={200} className="input" defaultValue={d.holidayExclusions ?? ""} placeholder="Not valid on holidays" /></label>
        </div>
      </fieldset>

      {kids && (
        <fieldset className="rounded-xl border border-orange-200 bg-orange-50/40 p-3" data-testid="kids-conditions">
          <legend className="px-1 text-sm font-semibold text-navy-900">Conditions for families</legend>
          <div className="grid gap-3 sm:grid-cols-4">
            <label className="text-sm"><span className="label">Minimum age</span><input type="number" min={0} max={21} name="minAge" className="input" defaultValue={d.minAge ?? ""} /></label>
            <label className="text-sm"><span className="label">Maximum age</span><input type="number" min={0} max={21} name="maxAge" className="input" defaultValue={d.maxAge ?? ""} /></label>
            <label className="text-sm"><span className="label">Kids per paying adult</span><input type="number" min={1} max={10} name="kidsPerAdult" className="input" defaultValue={d.kidsPerAdult ?? ""} /></label>
            <label className="text-sm"><span className="label">Adult purchase required?</span>
              <select name="adultPurchaseRequired" className="input" defaultValue={triVal(d.adultPurchaseRequired)}><option value="">Not sure</option><option value="yes">Yes</option><option value="no">No</option></select>
            </label>
          </div>
          <label className="mt-3 block text-sm"><span className="label">What the adult must buy</span><input name="adultPurchaseNote" maxLength={160} className="input" defaultValue={d.adultPurchaseNote ?? ""} placeholder="with each adult entrée" /></label>
        </fieldset>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm"><span className="label">Dine-in or takeout</span>
          <select name="serviceRestriction" className="input" defaultValue={d.serviceRestriction ?? ""}><option value="">Not stated</option><option value="any">Dine-in or takeout</option><option value="dine_in_only">Dine-in only</option><option value="takeout_only">Takeout only</option></select>
        </label>
        <label className="text-sm"><span className="label">Other limits or fine print</span><input name="terms" maxLength={500} className="input" defaultValue={d.terms ?? ""} placeholder="Kids menu only. Drinks not included." /></label>
      </div>

      {mode === "admin" ? (
        <fieldset className="rounded-xl border border-slate-200 p-3">
          <legend className="px-1 text-sm font-semibold text-navy-900">Source and verification</legend>
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="text-sm sm:col-span-2"><span className="label">Source link (official website, Facebook page, menu…)</span><input name="sourceUrl" className="input" defaultValue={d.sourceUrl ?? ""} placeholder="https://" /></label>
            <label className="text-sm"><span className="label">Found by</span>
              <select name="sourceType" className="input" defaultValue={d.sourceType ?? "staff"}><option value="staff">Staff</option><option value="research">Research (AI-assisted)</option><option value="owner">Owner</option><option value="public_suggestion">Public suggestion</option></select>
            </label>
            <label className="text-sm"><span className="label">Verified by</span>
              <select name="verificationMethod" className="input" defaultValue={d.verificationMethod ?? ""}><option value="">Not verified yet</option>{Object.entries(VERIFICATION_METHODS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
            </label>
            <label className="text-sm"><span className="label">Re-verify every (days)</span><input type="number" min={1} max={365} name="reverifyDays" className="input" defaultValue={d.reverifyDays ?? ""} placeholder="Guide default" /></label>
            <label className="flex min-h-11 items-end gap-2 pb-2 text-sm font-medium"><input type="checkbox" name="verifyNow" className="h-4 w-4" data-testid="verify-now" /> I verified this offer today</label>
          </div>
          <p className="help mt-2">Google Maps alone isn&apos;t enough to verify an offer, and a national chain&apos;s promotion only counts once this location&apos;s participation is confirmed.</p>
        </fieldset>
      ) : (
        <label className="block text-sm"><span className="label">Link where customers can see this offer (optional)</span><input name="sourceUrl" className="input" defaultValue={d.sourceUrl ?? ""} placeholder="Your website or Facebook post" /></label>
      )}
      <div className="flex flex-wrap gap-2">
        <Submit className="btn-primary" name="intent" value="save">{submitLabel}</Submit>
        {extraButtons}
      </div>
    </ActionForm>
  );
}
