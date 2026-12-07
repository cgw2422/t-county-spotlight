"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, ArrowRightLeft, Building2, Church, HeartHandshake, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { toast } from "./toast";
import { convertListingAction } from "@/app/admin/_actions/listing-conversion";
import type { ConversionPreview, ListingRef, ListingType } from "@/lib/listing-conversion";

const LABEL: Record<string, string> = { BUSINESS: "Business", CHURCH: "Church", NONPROFIT: "Nonprofit Organization", COMMUNITY_GROUP: "Community group", APPLICATION: "Business application" };
const ICON = { BUSINESS: Building2, CHURCH: Church, NONPROFIT: HeartHandshake } as const;
const HELP: Record<ListingType, string> = {
  BUSINESS: "Local businesses and service providers.",
  CHURCH: "Local churches and places of worship.",
  NONPROFIT: "Charities, community organizations and nonprofit groups.",
};

/**
 * "Change listing type" (admin business, organization and application pages): pick Business, Church or Nonprofit
 * Organization, read what will change, confirm. Conversions run server-side in one transaction.
 */
export function ChangeListingType({ listing, preview, className }: { listing: ListingRef; preview: ConversionPreview; className?: string }) {
  const [open, setOpen] = useState(false);
  const [to, setTo] = useState<ListingType | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  const opt = preview.options.find((o) => o.to === to) ?? null;
  const all: ListingType[] = ["BUSINESS", "CHURCH", "NONPROFIT"];
  const go = () => start(async () => {
    if (!to) return;
    const r = await convertListingAction(listing, to);
    if (!r.ok) { toast(r.error, "error"); return; }
    toast(r.message, "success");
    setOpen(false);
    router.push(`${r.adminHref}?converted=1`);
    router.refresh();
  });
  return (
    <>
      <button type="button" onClick={() => { setOpen(true); setTo(null); }} className={cn("btn-secondary btn-sm", className)} data-testid="change-listing-type">
        <ArrowRightLeft className="h-4 w-4" /> Change listing type
      </button>
      {open && (
        <div className="fixed inset-0 z-[70] flex items-end justify-center p-0 sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-labelledby="clt-title" data-testid="change-listing-type-dialog"
          onKeyDown={(e) => { if (e.key === "Escape" && !pending) setOpen(false); }}>
          <button type="button" className="absolute inset-0 bg-slate-900/50" aria-label="Cancel" onClick={() => !pending && setOpen(false)} />
          <div className="relative max-h-[92svh] w-full max-w-lg overflow-y-auto rounded-t-2xl bg-white p-5 shadow-2xl sm:rounded-2xl">
            <h2 id="clt-title" className="text-lg font-semibold text-navy-900">Change listing type</h2>
            <p className="mt-1 text-sm text-slate-600"><strong>{preview.name}</strong> is currently a <strong>{LABEL[preview.current].toLowerCase()}</strong>. The owner doesn&rsquo;t need to do anything.</p>
            <fieldset className="mt-4 grid gap-2">
              <legend className="sr-only">New listing type</legend>
              {all.map((t) => {
                const available = preview.options.some((o) => o.to === t);
                const Icon = ICON[t];
                return (
                  <label key={t} className={cn("flex items-start gap-3 rounded-xl border p-3 text-sm", !available ? "cursor-not-allowed border-slate-200 bg-slate-50 text-slate-400" : to === t ? "border-navy-900 bg-slate-50 ring-2 ring-navy-900/10" : "cursor-pointer border-slate-200 hover:border-slate-400")}>
                    <input type="radio" name="clt-to" value={t} disabled={!available || pending} checked={to === t} onChange={() => setTo(t)} className="mt-0.5 h-4 w-4" data-testid={`clt-${t}`} />
                    <Icon className="mt-0.5 h-5 w-5 shrink-0 text-slate-500" aria-hidden />
                    <span><span className="block font-semibold text-slate-900">{LABEL[t]}{!available && " (current)"}</span><span className="text-slate-500">{HELP[t]}</span></span>
                  </label>
                );
              })}
            </fieldset>
            {opt && (
              <div className="mt-4 space-y-3 text-sm" data-testid="clt-summary">
                {opt.blockers.length > 0 && (
                  <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-amber-900" role="alert" data-testid="clt-blockers">
                    <p className="flex items-center gap-1.5 font-semibold"><AlertTriangle className="h-4 w-4" /> Resolve this first</p>
                    <ul className="mt-1 list-disc space-y-1 pl-5">{opt.blockers.map((b) => <li key={b}>{b}</li>)}</ul>
                  </div>
                )}
                <div>
                  <p className="font-semibold text-slate-900">What will change</p>
                  <ul className="mt-1 list-disc space-y-1 pl-5 text-slate-700">{opt.changes.map((c) => <li key={c}>{c}</li>)}</ul>
                </div>
                {opt.keeps.length > 0 && <p className="rounded-lg bg-slate-50 p-3 text-slate-600">{opt.keeps.join(" ")}</p>}
              </div>
            )}
            <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button type="button" className="btn-ghost" onClick={() => setOpen(false)} disabled={pending}>Cancel</button>
              <button type="button" className="btn-primary" onClick={go} disabled={!opt || opt.blockers.length > 0 || pending} data-testid="clt-confirm">
                {pending && <Loader2 className="h-4 w-4 animate-spin" />} {to ? `Convert to ${LABEL[to].toLowerCase()}` : "Choose a type"}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
