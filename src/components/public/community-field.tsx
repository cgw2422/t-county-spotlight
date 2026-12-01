"use client";
import { useState } from "react";
import { MapPin } from "lucide-react";
import { communityChoices, OTHER_COMMUNITY, OUTSIDE_COUNTY, OUTSIDE_COUNTY_LABEL, US_STATES } from "@/lib/outside-county";
import { cn } from "@/lib/utils";

type Props = {
  /** Base field name (see readCommunity in src/lib/outside-county.ts). */
  name?: string;
  label?: string;
  required?: boolean;
  /** Offer "Outside of T County" (last in the list) — pass the section's admin setting. */
  allowOutside: boolean;
  /** Offer "Other T County community…" with a text box. */
  allowOther?: boolean;
  defaultValue?: { community?: string | null; outsideCounty?: boolean | null; state?: string | null };
  errors?: Record<string, string | undefined>;
  className?: string;
};

/**
 * Community picker used across the site: Tuscarawas County communities first (main towns, then the rest),
 * optionally "Other T County community…", and "Outside of T County" always last. Choosing Outside asks for the
 * real city or town and the state.
 */
export function CommunityField({ name = "community", label = "Community", required = true, allowOutside, allowOther = true, defaultValue, errors = {}, className }: Props) {
  const choices = communityChoices({ outside: allowOutside });
  const dv = defaultValue ?? {};
  const known = !!dv.community && choices.some((c) => c.value === dv.community);
  const initial = dv.outsideCounty ? OUTSIDE_COUNTY : !dv.community ? "" : known ? dv.community : allowOther ? OTHER_COMMUNITY : "";
  const [choice, setChoice] = useState(initial);
  const err = (f: string) => errors[f];
  const inv = (f: string) => (err(f) ? { "aria-invalid": true as const, "aria-describedby": `${f}-err` } : {});
  const errNode = (f: string) => (err(f) ? <p id={`${f}-err`} className="mt-1 text-sm text-red-600">{err(f)}</p> : null);
  return (
    <div className={cn("space-y-3", className)} data-testid={`community-field-${name}`}>
      <div>
        <label htmlFor={`f-${name}`} className="label">{label}{required && <span className="text-red-600"> *</span>}</label>
        <select id={`f-${name}`} name={name} className="input" value={choice} onChange={(e) => setChoice(e.target.value)} required={required} {...inv(name)}>
          <option value="">Choose a community…</option>
          {choices.filter((c) => c.value !== OUTSIDE_COUNTY).map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
          {allowOther && <option value={OTHER_COMMUNITY}>Other T County community…</option>}
          {/* Admins may keep editing an outside listing even if the section was switched off later. */}
          {(allowOutside || dv.outsideCounty) && <option value={OUTSIDE_COUNTY}>{OUTSIDE_COUNTY_LABEL}</option>}
        </select>
        {errNode(name)}
      </div>
      {choice === OTHER_COMMUNITY && (
        <div>
          <label htmlFor={`f-${name}Other`} className="label">Community name</label>
          <input id={`f-${name}Other`} name={`${name}Other`} className="input" maxLength={80} defaultValue={!known && !dv.outsideCounty ? dv.community ?? "" : ""} placeholder="Tuscarawas County community" {...inv(`${name}Other`)} />
          {errNode(`${name}Other`)}
        </div>
      )}
      {choice === OUTSIDE_COUNTY && (
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3" data-testid="outside-county-fields">
          <p className="flex items-center gap-1.5 text-sm text-slate-700"><MapPin className="h-4 w-4 text-slate-500" aria-hidden /> Where is it? Listings show the real town, like “Canton, OH”.</p>
          <div className="mt-2 grid gap-3 sm:grid-cols-[minmax(0,1fr)_12rem]">
            <div>
              <label htmlFor={`f-${name}OutsideCity`} className="label">City or town <span className="text-red-600">*</span></label>
              <input id={`f-${name}OutsideCity`} name={`${name}OutsideCity`} className="input" maxLength={80} required defaultValue={dv.outsideCounty ? dv.community ?? "" : ""} placeholder="e.g. Canton" {...inv(`${name}OutsideCity`)} />
              {errNode(`${name}OutsideCity`)}
            </div>
            <div>
              <label htmlFor={`f-${name}State`} className="label">State <span className="text-red-600">*</span></label>
              <select id={`f-${name}State`} name={`${name}State`} className="input" required defaultValue={dv.state ?? "OH"} {...inv(`${name}State`)}>
                {US_STATES.map(([c, n]) => <option key={c} value={c}>{n}</option>)}
              </select>
              {errNode(`${name}State`)}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
