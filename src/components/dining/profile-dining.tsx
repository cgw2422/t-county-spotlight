import Link from "next/link";
import { UtensilsCrossed } from "lucide-react";
import { db } from "@/lib/db";
import { hoursDisplay, nyMoment, openAt, openLabel } from "@/lib/dining/hours";
import { promoState, usableOn } from "@/lib/dining/promos";
import { fmtDay, publicOffer } from "@/lib/dining/server";
import { getDiningSettings } from "@/lib/dining/settings";
import { addDays } from "@/lib/dining/hours";
import { GUIDE_PATH, KEF_PATH, PROMO_DISCLAIMER, SUGGEST_PATH } from "@/lib/dining/shared";
import { OfferDetails, ReportOffer } from "./offer-card";

/** Loads what a business profile needs from the Dining Guide (null when the business isn't in it). */
export async function loadProfileDining(businessId: string, now = new Date()) {
  const d = await db.diningProfile.findUnique({ where: { businessId } });
  if (!d) return null;
  const s = await getDiningSettings();
  const promos = await db.promotion.findMany({ where: { businessId, diningCategory: { not: null }, status: "APPROVED", deletedAt: null } });
  const today = nyMoment(now).date;
  // Offers that are verified and valid on at least one of the next 14 days.
  const offers = promos
    .filter((p) => ["active", "scheduled"].includes(promoState(p, s.reverifyDays, now)))
    .filter((p) => Array.from({ length: 14 }, (_, i) => addDays(today, i)).some((day) => usableOn(p, day, s.reverifyDays, now)))
    .map(publicOffer);
  const display = hoursDisplay(d, s.hoursMaxAgeDays, now);
  const check = openAt(d, nyMoment(now), s.hoursMaxAgeDays, now);
  return { d, offers, display, status: display.fresh ? openLabel(check) : null, isOpen: display.fresh ? check.open : null, verified: fmtDay(d.hoursVerifiedAt) };
}
export type ProfileDining = NonNullable<Awaited<ReturnType<typeof loadProfileDining>>>;

/** Hours card for restaurants in the guide: split, overnight, 24-hour and holiday hours, with the verified date. */
export function DiningHoursCard({ data }: { data: ProfileDining }) {
  const { d, display } = data;
  if (d.operatingStatus === "temporarily_closed" || d.operatingStatus === "permanently_closed") {
    return (
      <section aria-labelledby="hours-title" className="card p-5" data-testid="dining-hours">
        <h2 id="hours-title" className="font-semibold text-navy-900">Hours</h2>
        <p className="mt-2 text-sm font-semibold text-red-700">{d.operatingStatus === "permanently_closed" ? "Permanently closed" : `Temporarily closed${d.reopensOn ? ` · reopening ${fmtDay(new Date(`${d.reopensOn}T12:00:00Z`))}` : ""}`}</p>
        {d.closureNote && <p className="mt-1 text-sm text-slate-600">{d.closureNote}</p>}
      </section>
    );
  }
  if (!display.fresh || !display.week.length) return null;
  return (
    <section aria-labelledby="hours-title" className="card p-5" data-testid="dining-hours">
      <div className="flex items-center justify-between gap-2">
        <h2 id="hours-title" className="font-semibold text-navy-900">Hours</h2>
        {data.status && <span className={data.isOpen ? "text-sm font-semibold text-emerald-700" : "text-sm font-semibold text-slate-500"}>{data.status}</span>}
      </div>
      <table className="mt-3 w-full text-sm">
        <caption className="sr-only">Scheduled hours (Eastern Time)</caption>
        <tbody>
          {display.week.map((g) => (
            <tr key={g.days}><th scope="row" className="py-1.5 pr-3 text-left align-top font-medium">{g.days}</th><td className="py-1.5 text-right text-slate-700">{g.hours}</td></tr>
          ))}
        </tbody>
      </table>
      {!!display.special.length && (
        <div className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
          <p className="font-semibold">Holiday &amp; special hours</p>
          <ul className="mt-1 space-y-0.5">{display.special.map((x) => <li key={x}>{x}</li>)}</ul>
        </div>
      )}
      <p className="mt-3 text-xs text-slate-500">Scheduled hours{data.verified ? `, last verified ${data.verified}` : ""}. Not live status. <Link href={`${SUGGEST_PATH}?kind=hours&business=${d.businessId}`} className="underline">Report a change</Link></p>
    </section>
  );
}

/** Kids Eat Free / specials from the Dining Guide on the restaurant's profile. */
export function DiningOffersSection({ data }: { data: ProfileDining }) {
  if (!data.offers.length) return null;
  return (
    <section aria-labelledby="dining-offers-title" data-testid="dining-offers">
      <h2 id="dining-offers-title" className="section-title flex items-center gap-2"><UtensilsCrossed className="h-6 w-6 text-hillside-600" aria-hidden /> Kids Eat Free &amp; dining deals</h2>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        {data.offers.map((o) => (
          <div key={o.id} className="card space-y-3 p-4"><OfferDetails o={o} /><ReportOffer offerId={o.id} /></div>
        ))}
      </div>
      <p className="mt-3 text-xs text-slate-500">{PROMO_DISCLAIMER} More in the <Link href={GUIDE_PATH} className="underline">T County Dining Guide</Link> · <Link href={KEF_PATH} className="underline">Kids Eat Free</Link></p>
    </section>
  );
}
