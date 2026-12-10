import Link from "next/link";
import { notFound } from "next/navigation";
import { ExternalLink, Pencil, Plus } from "lucide-react";
import { requireStaff } from "@/lib/auth";
import { db } from "@/lib/db";
import { PageHeader, Card, Notice } from "@/components/admin/page-header";
import { ActionForm, Submit } from "@/components/admin/action-form";
import { ActionButton } from "@/components/admin/action-button";
import { LightHoursEditor } from "@/components/lights/hours-editor";
import { parseSchedule } from "@/lib/lights/schedule";
import { COUNTY_CHECK_LABEL } from "@/lib/dining/county";
import { hoursFresh } from "@/lib/dining/hours";
import { getDiningSettings } from "@/lib/dining/settings";
import { fmtDay } from "@/lib/dining/server";
import { CUISINES, MEALS, PRICE_LEVELS, RESTAURANT_TYPES, VERIFICATION_METHODS, cuisineLabel, promoCategoryLabel } from "@/lib/dining/shared";
import { DiningNav } from "../../_components/nav";
import { resolveConflict, saveDiningHours, saveDiningProfile, togglePicker, verifyHoursNow } from "../../actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Edit restaurant" };

function Tri({ name, label, value }: { name: string; label: string; value: boolean | null }) {
  return (
    <label className="block text-sm">
      <span className="label">{label}</span>
      <select name={name} defaultValue={value === true ? "yes" : value === false ? "no" : ""} className="input">
        <option value="">Unknown</option><option value="yes">Yes</option><option value="no">No</option>
      </select>
    </label>
  );
}

type Conflict = { field: string; current: string; incoming: string; source?: string; at?: string; owner?: boolean };
type Source = { label: string; url: string | null; at: string };

export default async function EditRestaurant({ params }: { params: Promise<{ id: string }> }) {
  await requireStaff();
  const { id } = await params;
  const b = await db.business.findFirst({
    where: { id, deletedAt: null },
    include: {
      dining: true, _count: { select: { owners: true } },
      promotions: { where: { diningCategory: { not: null }, deletedAt: null }, orderBy: { updatedAt: "desc" }, select: { id: true, title: true, diningCategory: true, status: true, verificationStatus: true, lastVerifiedAt: true } },
    },
  });
  if (!b || !b.dining) notFound();
  const d = b.dining;
  const s = await getDiningSettings();
  const conflicts = (Array.isArray(d.conflicts) ? d.conflicts : []) as Conflict[];
  const sources = (Array.isArray(d.sources) ? d.sources : []) as Source[];
  const fresh = hoursFresh(d.hoursVerifiedAt, s.hoursMaxAgeDays);
  const otherCuisines = d.cuisines.filter((c) => !CUISINES.some((x) => x.slug === c));
  const year = new Date().getFullYear();
  return (
    <>
      <PageHeader
        title={b.name}
        back={{ href: "/admin/dining/restaurants/", label: "Restaurants" }}
        description={`${b.city ?? "No community"} · ${b._count.owners ? "Claimed by its owner" : "Unclaimed listing"}`}
        actions={<div className="flex flex-wrap gap-2">
          <Link href={`/business/${b.slug}/`} target="_blank" className="btn-secondary btn-sm"><ExternalLink className="h-4 w-4" /> Public profile</Link>
          <Link href={`/admin/businesses/${b.id}/`} className="btn-ghost btn-sm"><Pencil className="h-4 w-4" /> Listing details (address, phone, photos)</Link>
        </div>}
      />
      <DiningNav active="restaurants" />

      {conflicts.length > 0 && (
        <Card title="Conflicts to review" description="An import disagreed with what's on the listing. Nothing was overwritten. Choose what to keep." className="mb-4">
          <ul className="divide-y divide-slate-100">
            {conflicts.map((c, i) => (
              <li key={i} className="flex flex-wrap items-center gap-3 py-3 text-sm" data-testid="dining-conflict">
                <div className="min-w-0 flex-1">
                  <p className="font-semibold capitalize text-navy-900">{c.field === "operatingStatus" ? "Operating status" : c.field}</p>
                  <p className="text-slate-600">Current: <strong>{c.current}</strong>{c.owner ? " (owner-managed listing)" : ""}</p>
                  <p className="text-slate-600">From {c.source ?? "import"}{c.at ? ` (${c.at})` : ""}: <strong>{c.incoming}</strong></p>
                </div>
                <ActionButton action={resolveConflict} fields={{ businessId: b.id, index: String(i), apply: "0" }} className="btn-secondary btn-sm">Keep current</ActionButton>
                <ActionButton action={resolveConflict} fields={{ businessId: b.id, index: String(i), apply: "1" }} className="btn-ghost btn-sm" confirm={c.owner ? { title: "Replace the owner's information?", body: "This listing is managed by its owner. Only apply this if you confirmed it with the restaurant.", confirmLabel: "Apply" } : undefined}>Use imported value</ActionButton>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="space-y-4">
          <Card title="Hours" description="Scheduled hours in New York time. Split hours, hours past midnight, 24-hour days and holiday or special dates are supported.">
            {!fresh && <Notice tone="warn">{d.hoursVerifiedAt ? `These hours were last verified ${fmtDay(d.hoursVerifiedAt)}, more than ${s.hoursMaxAgeDays} days ago. The restaurant is left out of time-based results until they're verified again.` : "No verified hours: the restaurant can't appear in “open at…” results yet."}</Notice>}
            <ActionForm action={saveDiningHours} className="mt-3 space-y-4">
              <input type="hidden" name="businessId" value={b.id} />
              <LightHoursEditor name="schedule" defaultValue={parseSchedule(d.schedule)} season={year} variant="restaurant" />
              <div className="grid gap-3 rounded-xl bg-slate-50 p-3 sm:grid-cols-2">
                <label className="flex min-h-11 items-center gap-2 text-sm font-medium"><input type="checkbox" name="verifiedNow" className="h-4 w-4" data-testid="hours-verified-now" /> Verified today</label>
                <label className="text-sm"><span className="label">How</span>
                  <select name="verifiedBy" className="input" defaultValue="website">{Object.entries(VERIFICATION_METHODS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
                </label>
              </div>
              <p className="text-xs text-slate-500">Source: {d.hoursSource ?? "none"} · Last verified: {fmtDay(d.hoursVerifiedAt) ?? "never"}</p>
              <Submit className="btn-primary">Save hours</Submit>
            </ActionForm>
            {d.schedule && <div className="mt-3"><ActionButton action={verifyHoursNow} fields={{ businessId: b.id }} className="btn-ghost btn-sm">Hours unchanged: mark verified today</ActionButton></div>}
          </Card>

          <Card title="Restaurant details">
            <ActionForm action={saveDiningProfile} className="space-y-4">
              <input type="hidden" name="businessId" value={b.id} />
              <fieldset>
                <legend className="label">Cuisines</legend>
                <div className="grid grid-cols-2 gap-1 sm:grid-cols-3">
                  {CUISINES.map((c) => <label key={c.slug} className="flex min-h-9 items-center gap-2 text-sm"><input type="checkbox" name="cuisines" value={c.slug} defaultChecked={d.cuisines.includes(c.slug)} className="h-4 w-4" /> {c.label}</label>)}
                </div>
                <label className="mt-2 block text-sm"><span className="label">Other cuisines (comma-separated)</span><input name="otherCuisines" className="input" defaultValue={otherCuisines.map(cuisineLabel).join(", ")} placeholder="Greek, Wings, Ice Cream" /></label>
              </fieldset>
              <div className="grid gap-3 sm:grid-cols-3">
                <label className="text-sm"><span className="label">Type</span>
                  <select name="restaurantType" className="input" defaultValue={d.restaurantType ?? ""}><option value="">Not set</option>{Object.entries(RESTAURANT_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
                </label>
                <label className="text-sm"><span className="label">Price</span>
                  <select name="priceLevel" className="input" defaultValue={d.priceLevel ?? ""}><option value="">Unknown</option>{PRICE_LEVELS.map((p) => <option key={p.level} value={p.level}>{p.symbol} {p.label}</option>)}</select>
                </label>
                <label className="text-sm"><span className="label">Menu link</span><input name="menuUrl" className="input" defaultValue={b.menuUrl ?? ""} placeholder="https://" /></label>
              </div>
              <fieldset>
                <legend className="label">Meals served</legend>
                <div className="flex flex-wrap gap-3">{MEALS.map((m) => <label key={m.key} className="flex min-h-9 items-center gap-2 text-sm"><input type="checkbox" name="meals" value={m.key} defaultChecked={d.meals.includes(m.key)} className="h-4 w-4" /> {m.label}</label>)}</div>
                <p className="help">Leave all unticked if unknown: the picker then uses each meal&apos;s usual hours.</p>
              </fieldset>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <Tri name="locallyOwned" label="Locally owned" value={d.locallyOwned} />
                <Tri name="familyFriendly" label="Family-friendly" value={d.familyFriendly} />
                <Tri name="dineIn" label="Dine-in" value={d.dineIn} />
                <Tri name="takeout" label="Takeout" value={d.takeout} />
                <Tri name="delivery" label="Delivery" value={d.delivery} />
                <Tri name="outdoorSeating" label="Outdoor seating" value={d.outdoorSeating} />
                <Tri name="dateNight" label="Date night" value={d.dateNight} />
                <Tri name="quickBite" label="Quick bite" value={d.quickBite} />
              </div>
              <label className="block text-sm"><span className="label">Chain or franchise name (if any)</span><input name="chainName" className="input" defaultValue={d.chainName ?? ""} /></label>
              <label className="block text-sm"><span className="label">Short description for the guide</span><textarea name="summary" rows={3} maxLength={400} className="input" defaultValue={d.summary ?? ""} placeholder="Facts only, e.g. “Family diner known for breakfast all day.”" /></label>
              <label className="block text-sm"><span className="label">Popular items (one per line)</span><textarea name="popularItems" rows={3} className="input" defaultValue={d.popularItems.join("\n")} /></label>
              <div className="grid gap-3 sm:grid-cols-3">
                <label className="text-sm"><span className="label">Operating status</span>
                  <select name="operatingStatus" className="input" defaultValue={d.operatingStatus}>
                    <option value="operational">Open for business</option><option value="temporarily_closed">Temporarily closed</option><option value="permanently_closed">Permanently closed</option><option value="unknown">Unknown</option>
                  </select>
                </label>
                <label className="text-sm"><span className="label">Reopens on (temporary closures)</span><input type="date" name="reopensOn" className="input" defaultValue={d.reopensOn ?? ""} /></label>
                <label className="text-sm"><span className="label">Closure note</span><input name="closureNote" className="input" defaultValue={d.closureNote ?? ""} /></label>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="text-sm"><span className="label">Location check</span>
                  <select name="countyCheck" className="input" defaultValue={d.countyCheck}>{Object.entries(COUNTY_CHECK_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
                </label>
                <label className="text-sm"><span className="label">Location note</span><input name="countyCheckNote" className="input" defaultValue={d.countyCheckNote ?? ""} /></label>
              </div>
              <div className="rounded-xl bg-slate-50 p-3 text-sm">
                <label className="flex min-h-10 items-center gap-2 font-medium"><input type="checkbox" name="pickerEligible" defaultChecked={d.pickerEligible} className="h-4 w-4" /> Include in “Where Should We Eat?”</label>
                <label className="mt-1 block"><span className="label">Note (staff only)</span><input name="pickerNote" className="input" defaultValue={d.pickerNote ?? ""} /></label>
                <label className="mt-2 flex min-h-10 items-center gap-2"><input type="checkbox" name="markVerified" className="h-4 w-4" /> I checked these details today (marks the restaurant verified)</label>
              </div>
              <Submit className="btn-primary">Save details</Submit>
            </ActionForm>
          </Card>
        </div>

        <div className="space-y-4">
          <Card title="Status">
            <dl className="space-y-2 text-sm">
              <div><dt className="text-slate-500">Verification</dt><dd className="font-medium">{d.verificationStatus.replace(/_/g, " ")}{d.lastVerifiedAt ? ` · ${fmtDay(d.lastVerifiedAt)}` : ""}</dd></div>
              <div><dt className="text-slate-500">Location</dt><dd className="font-medium">{COUNTY_CHECK_LABEL[d.countyCheck as keyof typeof COUNTY_CHECK_LABEL] ?? d.countyCheck}</dd></div>
              <div><dt className="text-slate-500">Picker</dt><dd className="flex items-center gap-2 font-medium">{d.pickerEligible ? "Included" : "Left out"}
                <ActionButton action={togglePicker} fields={{ businessId: b.id, value: d.pickerEligible ? "0" : "1" }} className="btn-ghost btn-sm">{d.pickerEligible ? "Leave out" : "Include"}</ActionButton></dd></div>
            </dl>
          </Card>
          <Card title="Offers" actions={<Link href={`/admin/dining/promotions/new/?businessId=${b.id}`} className="btn-secondary btn-sm"><Plus className="h-4 w-4" /> Add</Link>}>
            {b.promotions.length ? (
              <ul className="space-y-2 text-sm">{b.promotions.map((p) => (
                <li key={p.id}><Link href={`/admin/dining/promotions/${p.id}/`} className="font-medium text-brand-700 hover:underline">{p.title}</Link>
                  <span className="block text-xs text-slate-500">{promoCategoryLabel(p.diningCategory)} · {p.status.toLowerCase()} · {p.verificationStatus.replace(/_/g, " ")}{p.lastVerifiedAt ? ` ${fmtDay(p.lastVerifiedAt)}` : ""}</span></li>
              ))}</ul>
            ) : <p className="text-sm text-slate-500">No Kids Eat Free offers or specials yet.</p>}
          </Card>
          <Card title="Sources">
            {sources.length ? <ul className="space-y-1.5 text-sm">{sources.map((x, i) => <li key={i}>{x.url ? <a href={x.url} target="_blank" rel="noopener noreferrer" className="text-brand-700 hover:underline">{x.label}</a> : x.label} <span className="text-slate-500">· {x.at}</span></li>)}</ul> : <p className="text-sm text-slate-500">Added by staff.</p>}
          </Card>
        </div>
      </div>
    </>
  );
}
