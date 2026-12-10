import type { Metadata } from "next";
import Link from "next/link";
import { Plus, UtensilsCrossed } from "lucide-react";
import { db } from "@/lib/db";
import { requireBusinessAccess } from "@/lib/auth";
import { Hint, PageHeader, Panel } from "@/components/dashboard/shell";
import { ActionForm, Submit } from "@/components/admin/action-form";
import { ActionButton } from "@/components/admin/action-button";
import { LightHoursEditor } from "@/components/lights/hours-editor";
import { parseSchedule } from "@/lib/lights/schedule";
import { hoursFresh } from "@/lib/dining/hours";
import { promoState, PROMO_STATE_LABEL } from "@/lib/dining/promos";
import { fmtDay } from "@/lib/dining/server";
import { getDiningSettings } from "@/lib/dining/settings";
import { CUISINES, GUIDE_PATH, MEALS, PRICE_LEVELS, cuisineLabel, promoCategoryLabel } from "@/lib/dining/shared";
import { endOwnerOffer, joinDiningGuide, reconfirmDining, saveOwnerDetails, saveOwnerHours } from "./actions";

export const metadata: Metadata = { title: "Dining Guide" };
export const dynamic = "force-dynamic";

function Tri({ name, label, value }: { name: string; label: string; value: boolean | null }) {
  return (
    <label className="block text-sm">
      <span className="label">{label}</span>
      <select name={name} defaultValue={value === true ? "yes" : value === false ? "no" : ""} className="input">
        <option value="">Not sure</option><option value="yes">Yes</option><option value="no">No</option>
      </select>
    </label>
  );
}

export default async function OwnerDiningPage({ params, searchParams }: { params: Promise<{ businessId: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { businessId } = await params;
  const sp = await searchParams;
  const { business } = await requireBusinessAccess(businessId);
  const [d, isRestaurant, offers, s] = await Promise.all([
    db.diningProfile.findUnique({ where: { businessId: business.id } }),
    db.business.count({ where: { id: business.id, categories: { some: { slug: "food-dining" } } } }),
    db.promotion.findMany({ where: { businessId: business.id, diningCategory: { not: null }, deletedAt: null }, orderBy: { updatedAt: "desc" } }),
    getDiningSettings(),
  ]);
  const root = `/dashboard/${business.id}/dining/`;

  if (!d) {
    return (
      <>
        <PageHeader title="Dining Guide" description="Free for every restaurant on T County Connect." />
        <Panel>
          <div className="flex flex-col items-start gap-3">
            <UtensilsCrossed className="h-10 w-10 text-hillside-600" aria-hidden />
            <p className="text-slate-700">The <Link href={GUIDE_PATH} className="font-semibold text-brand-700 underline">T County Dining Guide</Link> helps neighbors decide where to eat, find Kids Eat Free nights and discover local deals. Listing your restaurant, hours and offers is free; no paid plan is needed.</p>
            {isRestaurant ? (
              <ActionForm action={joinDiningGuide}><input type="hidden" name="businessId" value={business.id} /><Submit className="btn-primary">Add my restaurant to the Dining Guide</Submit></ActionForm>
            ) : (
              <p className="text-sm text-slate-600">The guide is for restaurants and other food businesses. If yours is one, <Link href={`/guides/dining/suggest/?business=${business.id}`} className="font-semibold text-brand-700 underline">let us know</Link> and we’ll add it.</p>
            )}
          </div>
        </Panel>
      </>
    );
  }

  const fresh = hoursFresh(d.hoursVerifiedAt, s.hoursMaxAgeDays);
  const otherCuisines = d.cuisines.filter((c) => !CUISINES.some((x) => x.slug === c));
  return (
    <>
      <PageHeader title="Dining Guide" description="Your hours, details and offers in the T County Dining Guide. Free for every restaurant." action={<Link href={GUIDE_PATH} className="btn-secondary btn-sm" target="_blank">View the guide</Link>} />
      {sp.offer === "sent" && <Hint className="mb-4">Thanks! Your offer was sent to our team. It appears in the guide once it’s reviewed, usually within a business day.</Hint>}
      <Panel title="Is everything still correct?" description="Tap once every month or so. It tells families your hours and offers are current, and keeps them in the guide." className="mb-6">
        <div className="flex flex-wrap items-center gap-3">
          <ActionButton action={reconfirmDining} fields={{ businessId: business.id }} className="btn-primary">Yes, everything is still correct</ActionButton>
          <p className="text-sm text-slate-500">Last confirmed: {fmtDay(d.lastVerifiedAt) ?? "never"}{d.hoursVerifiedAt ? ` · Hours: ${fmtDay(d.hoursVerifiedAt)}` : ""}</p>
        </div>
      </Panel>

      <Panel title="Hours" description="Regular weekly hours, split shifts, late nights, and holiday or special hours. All times are Eastern time." className="mb-6">
        {!d.schedule && <Hint className="mb-3">Add your hours so you can appear in “Where Should We Eat?”. We only suggest restaurants whose hours are confirmed.</Hint>}
        {d.schedule && !fresh && <Hint className="mb-3">Your hours were last confirmed {fmtDay(d.hoursVerifiedAt) ?? "a while ago"}. Please check and save them so you keep appearing in time-based results.</Hint>}
        <ActionForm action={saveOwnerHours} className="space-y-4">
          <input type="hidden" name="businessId" value={business.id} />
          <LightHoursEditor name="schedule" defaultValue={parseSchedule(d.schedule)} season={new Date().getFullYear()} variant="restaurant" />
          <label className="flex min-h-11 items-center gap-2 text-sm font-medium"><input type="checkbox" name="confirm" className="h-4 w-4" required /> These are our current hours</label>
          <Submit className="btn-primary">Save hours</Submit>
        </ActionForm>
      </Panel>

      <Panel title="Kids Eat Free, specials and deals" description="New and edited offers are checked by our team before they appear (usually within a business day)." className="mb-6">
        <div className="mb-3"><Link href={`${root}offers/new/`} className="btn-primary btn-sm"><Plus className="h-4 w-4" aria-hidden /> Add an offer</Link></div>
        {offers.length ? (
          <ul className="divide-y divide-slate-100">
            {offers.map((p) => {
              const st = p.status === "APPROVED" ? PROMO_STATE_LABEL[promoState(p, s.reverifyDays)] : p.status === "PENDING" ? "Waiting for review" : p.status === "REJECTED" ? "Not approved" : "Ended";
              return (
                <li key={p.id} className="flex flex-wrap items-center gap-3 py-3 text-sm" data-testid="owner-offer">
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-navy-900">{p.title}</p>
                    <p className="text-slate-500">{promoCategoryLabel(p.diningCategory)} · {st}{p.lastVerifiedAt ? ` · confirmed ${fmtDay(p.lastVerifiedAt)}` : ""}</p>
                    {p.status === "REJECTED" && p.rejectionReason && <p className="text-red-700">{p.rejectionReason}</p>}
                  </div>
                  <Link href={`${root}offers/${p.id}/`} className="btn-secondary btn-sm">Edit</Link>
                  {p.status !== "UNPUBLISHED" && <ActionButton action={endOwnerOffer} fields={{ businessId: business.id, offerId: p.id }} className="btn-ghost btn-sm" confirm={{ title: "End this offer?", body: "It will be removed from the guide right away.", confirmLabel: "End offer" }}>End</ActionButton>}
                </li>
              );
            })}
          </ul>
        ) : <p className="text-sm text-slate-500">No offers yet. Running a Kids Eat Free night or a weekly special? Add it so local families can find it.</p>}
      </Panel>

      <Panel title="Restaurant details" description="Helps the picker and filters match you with the right diners. Leave anything you're unsure about as “Not sure”.">
        <ActionForm action={saveOwnerDetails} className="space-y-4">
          <input type="hidden" name="businessId" value={business.id} />
          <fieldset>
            <legend className="label">Cuisines</legend>
            <div className="grid grid-cols-2 gap-1 sm:grid-cols-3">
              {CUISINES.map((c) => <label key={c.slug} className="flex min-h-9 items-center gap-2 text-sm"><input type="checkbox" name="cuisines" value={c.slug} defaultChecked={d.cuisines.includes(c.slug)} className="h-4 w-4" /> {c.label}</label>)}
            </div>
            <label className="mt-2 block text-sm"><span className="label">Other cuisines (comma-separated)</span><input name="otherCuisines" className="input" defaultValue={otherCuisines.map(cuisineLabel).join(", ")} /></label>
          </fieldset>
          <fieldset>
            <legend className="label">Meals you serve</legend>
            <div className="flex flex-wrap gap-3">{MEALS.map((m) => <label key={m.key} className="flex min-h-9 items-center gap-2 text-sm"><input type="checkbox" name="meals" value={m.key} defaultChecked={d.meals.includes(m.key)} className="h-4 w-4" /> {m.label}</label>)}</div>
          </fieldset>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-sm"><span className="label">Price range</span>
              <select name="priceLevel" className="input" defaultValue={d.priceLevel ?? ""}><option value="">Not sure</option>{PRICE_LEVELS.map((p) => <option key={p.level} value={p.level}>{p.symbol} {p.label}</option>)}</select>
            </label>
            <label className="text-sm"><span className="label">Menu link</span><input name="menuUrl" className="input" defaultValue={business.menuUrl ?? ""} placeholder="https://" /></label>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <Tri name="locallyOwned" label="Locally owned" value={d.locallyOwned} />
            <Tri name="familyFriendly" label="Family-friendly" value={d.familyFriendly} />
            <Tri name="dineIn" label="Dine-in" value={d.dineIn} />
            <Tri name="takeout" label="Takeout" value={d.takeout} />
            <Tri name="delivery" label="Delivery" value={d.delivery} />
            <Tri name="outdoorSeating" label="Outdoor seating" value={d.outdoorSeating} />
          </div>
          <label className="block text-sm"><span className="label">Short description</span><textarea name="summary" rows={3} maxLength={400} className="input" defaultValue={d.summary ?? ""} placeholder="e.g. Family diner serving breakfast all day." /></label>
          <label className="block text-sm"><span className="label">Popular items (one per line)</span><textarea name="popularItems" rows={3} className="input" defaultValue={d.popularItems.join("\n")} /></label>
          {d.operatingStatus !== "permanently_closed" && (
            <div className="grid gap-3 rounded-xl bg-slate-50 p-3 sm:grid-cols-3">
              <label className="text-sm"><span className="label">Status</span>
                <select name="operatingStatus" className="input" defaultValue={d.operatingStatus === "temporarily_closed" ? "temporarily_closed" : "operational"}>
                  <option value="operational">Open for business</option><option value="temporarily_closed">Temporarily closed</option>
                </select>
              </label>
              <label className="text-sm"><span className="label">Reopening date (if known)</span><input type="date" name="reopensOn" className="input" defaultValue={d.reopensOn ?? ""} /></label>
              <label className="text-sm"><span className="label">Note for diners</span><input name="closureNote" className="input" maxLength={200} defaultValue={d.closureNote ?? ""} placeholder="e.g. Closed for remodeling" /></label>
            </div>
          )}
          <Submit className="btn-primary">Save details</Submit>
        </ActionForm>
      </Panel>
    </>
  );
}
