"use client";
import { useActionState, useState } from "react";
import Link from "next/link";
import { CheckCircle2, Flag, Loader2, MapPin } from "lucide-react";
import { FormMessage } from "@/components/ui/form-message";
import { reportDiningOffer } from "@/app/(site)/guides/dining/actions";
import type { PublicOffer, PublicRestaurant } from "@/lib/dining/server";
import { promoCategoryLabel } from "@/lib/dining/shared";
import { RestaurantActions } from "./restaurant-card";

/** "Report Incorrect Information": opens a short form; reports go to the admin team. */
export function ReportOffer({ offerId }: { offerId: string }) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState(reportDiningOffer, null);
  if (state?.ok) return <p role="status" className="flex items-center gap-1.5 text-sm text-hillside-700"><CheckCircle2 className="h-4 w-4" aria-hidden />{state.message}</p>;
  if (!open) {
    return (
      <button type="button" className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-slate-500 underline-offset-2 hover:text-navy-900 hover:underline" onClick={() => setOpen(true)} data-testid="report-open">
        <Flag className="h-4 w-4" aria-hidden /> Report Incorrect Information
      </button>
    );
  }
  return (
    <form action={action} className="space-y-2 rounded-xl bg-slate-50 p-3" data-testid="report-form">
      <input type="hidden" name="promotionId" value={offerId} />
      <div className="hidden" aria-hidden><label>Website <input name="website_url" tabIndex={-1} autoComplete="off" /></label></div>
      <label className="label" htmlFor={`rep-${offerId}`}>What’s incorrect?</label>
      <textarea id={`rep-${offerId}`} name="message" required maxLength={1500} className="input min-h-20" placeholder="For example: the restaurant told us this offer ended in November." />
      <label className="label" htmlFor={`rep-e-${offerId}`}>Email (optional, kept private)</label>
      <input id={`rep-e-${offerId}`} name="email" type="email" maxLength={200} className="input" />
      <FormMessage state={state} />
      <div className="flex gap-2">
        <button className="btn-primary btn-sm" disabled={pending}>{pending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />} Send report</button>
        <button type="button" className="btn-ghost btn-sm" onClick={() => setOpen(false)}>Cancel</button>
      </div>
    </form>
  );
}

/** Full offer details: every condition is listed; "free" is never shown on its own. */
export function OfferDetails({ o }: { o: PublicOffer }) {
  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        <span className={o.category === "kids_eat_free" ? "badge-orange" : o.category === "kids_discount" ? "badge-amber" : "badge-blue"}>{promoCategoryLabel(o.category)}</span>
        {o.priceText && <span className="badge-gray">{o.priceText}</span>}
      </div>
      <h3 className="mt-2 font-display text-lg font-bold text-navy-900">{o.title}</h3>
      <p className="mt-1 text-sm font-semibold text-slate-700">{o.days}{o.time ? ` · ${o.time}` : ""}</p>
      {o.description && <p className="mt-2 text-sm text-slate-600">{o.description}</p>}
      {!!o.conditions.length && (
        <div className="mt-3">
          <p className="text-xs font-bold uppercase tracking-wide text-slate-500">Conditions</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm text-slate-700" data-testid="offer-conditions">
            {o.conditions.map((c) => <li key={c}>{c}</li>)}
          </ul>
        </div>
      )}
      <p className="mt-3 text-xs text-slate-500">
        {o.lastVerified ? <>Last verified {o.lastVerified}</> : null}
        {o.sourceUrl && <> · <a href={o.sourceUrl} target="_blank" rel="noopener noreferrer nofollow" className="underline">Source</a></>}
      </p>
    </div>
  );
}

export function OfferCard({ o, r }: { o: PublicOffer; r: PublicRestaurant }) {
  return (
    <article className="card flex flex-col gap-3 p-4 sm:p-5" data-testid="offer-card">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <Link href={r.profileUrl} className="font-display text-base font-bold text-hillside-700 hover:underline">{r.name}</Link>
          {r.city && <p className="flex items-center gap-1 text-sm text-slate-500"><MapPin className="h-3.5 w-3.5" aria-hidden />{r.city}{r.distance != null ? ` · ${r.distance} mi` : ""}</p>}
        </div>
      </div>
      <OfferDetails o={o} />
      <RestaurantActions r={r} size="sm" />
      <ReportOffer offerId={o.id} />
    </article>
  );
}
