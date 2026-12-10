import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/public/page-header";
import { TrackView } from "@/components/public/track";
import { JsonLd } from "@/components/public/json-ld";
import { buildMetadata, param, qs, type SearchParams } from "@/components/public/seo";
import { DiningGuideNav } from "@/components/dining/guide-nav";
import { ResourceNewsletter } from "@/components/newsletter/resource-newsletter";
import { PresentingSponsor, ResourcePageView } from "@/components/sponsorships/sponsor-blocks";
import { communityOptions, cuisineOptions, getSettingsCached, loadRestaurants, toPublic } from "@/lib/dining/server";
import { promosAt } from "@/lib/dining/picker-core";
import { nyMoment, openAt } from "@/lib/dining/hours";
import { cuisineMatches, cuisineSlug, EXPLORE_PATH, FEATURE_FILTERS, GUIDE_PATH, isFeature, NEWSLETTER_COPY, PRICE_LEVELS, SPONSOR_KEYS, SUGGEST_PATH, type FeatureKey } from "@/lib/dining/shared";
import { absoluteUrl } from "@/lib/utils";
import { ExploreView } from "./explore-view";

export const dynamic = "force-dynamic";
const PAGE = 48;

export async function generateMetadata({ searchParams }: { searchParams: SearchParams }): Promise<Metadata> {
  const sp = await searchParams;
  const filtered = ["q", "cuisine", "city", "price", "f", "open", "page"].some((k) => param(sp, k));
  return buildMetadata({
    title: "Restaurants in Tuscarawas County — Explore Local Dining",
    description: "Browse restaurants in Dover, New Philadelphia, Sugarcreek, Uhrichsville and every corner of Tuscarawas County by cuisine, town, price and what's open now.",
    path: EXPLORE_PATH,
    noindex: filtered,
  });
}

const FLAG: Partial<Record<FeatureKey, string>> = { local: "locallyOwned", family: "familyFriendly", date: "dateNight", quick: "quickBite", dine_in: "dineIn", takeout: "takeout", outdoor: "outdoorSeating" };
const PROMO: Partial<Record<FeatureKey, string[]>> = { kef: ["kids_eat_free"], kids_discount: ["kids_discount"], specials: ["daily_special", "happy_hour", "deal"] };

export default async function ExplorePage({ searchParams }: { searchParams: SearchParams }) {
  const sp = await searchParams;
  const q = param(sp, "q").trim().slice(0, 80);
  const cuisine = cuisineSlug(param(sp, "cuisine"));
  const city = param(sp, "city").slice(0, 80);
  const priceN = Number(param(sp, "price"));
  const price = priceN === 1 || priceN === 2 || priceN === 3 ? priceN : null;
  const feature = isFeature(param(sp, "f")) ? (param(sp, "f") as FeatureKey) : null;
  const openNow = param(sp, "open") === "1";
  const pageN = Math.max(1, Math.min(50, Number(param(sp, "page")) || 1));
  const now = new Date();
  const at = nyMoment(now);

  const [all, s, cuisines, communities] = await Promise.all([loadRestaurants(), getSettingsCached(), cuisineOptions(), communityOptions()]);
  const opts = { hoursMaxAgeDays: s.hoursMaxAgeDays, reverifyDays: s.reverifyDays, now };
  const ql = q.toLowerCase();
  const filtered = all.filter((r) => {
    if (r.profile.operatingStatus === "permanently_closed") return false;
    if (ql && ![r.name, r.city, r.row.tagline, r.row.dining?.summary, ...r.profile.cuisines, ...(r.row.dining?.popularItems ?? [])].some((v) => v?.toLowerCase().includes(ql))) return false;
    if (cuisine && !r.profile.cuisines.some((c) => cuisineMatches(cuisine).includes(c))) return false;
    if (city && (r.city ?? "").toLowerCase() !== city.toLowerCase()) return false;
    if (price && r.profile.priceLevel !== price) return false;
    if (feature) {
      if (PROMO[feature]) { if (!r.promos.some((p) => PROMO[feature]!.includes(p.diningCategory ?? "")) || !promosAtAnyDay(r)) return false; }
      else if ((r.profile as Record<string, unknown>)[FLAG[feature]!] !== true) return false;
    }
    if (openNow && !openAt(r.profile, at, s.hoursMaxAgeDays, now).open) return false;
    return true;
    function promosAtAnyDay(x: typeof r) {
      // An offer counts when it's verified and active on any of the next 7 days.
      for (let i = 0; i < 7; i++) {
        const d = new Date(now.getTime() + i * 86400_000);
        if (promosAt(x, PROMO[feature!]!, { date: nyMoment(d).date, minutes: 12 * 60 }, opts).length || promosAt(x, PROMO[feature!]!, { date: nyMoment(d).date, minutes: 18 * 60 }, opts).length) return true;
      }
      return false;
    }
  });
  const items = filtered.slice(0, PAGE * pageN).map((r) => toPublic(r, s, at, null, now));
  const base = { q: q || undefined, cuisine: cuisine || undefined, city: city || undefined, price: price ?? undefined, f: feature ?? undefined, open: openNow ? "1" : undefined };
  const anyFilter = Object.values(base).some(Boolean);

  return (
    <>
      <ResourcePageView resource={SPONSOR_KEYS.guide} />
      <TrackView type="view_dining" targetType="DINING" targetId="explore" />
      {!anyFilter && !!items.length && (
        <JsonLd data={{
          "@context": "https://schema.org", "@type": "ItemList", name: "Restaurants in Tuscarawas County", url: absoluteUrl(EXPLORE_PATH),
          itemListElement: items.slice(0, 50).map((r, n) => ({ "@type": "ListItem", position: n + 1, name: r.name, url: absoluteUrl(r.profileUrl) })),
        }} />
      )}
      <PageHeader
        eyebrow="The T County Dining Guide"
        title="Explore Restaurants"
        subtitle="Every restaurant in the guide, from village diners to downtown favorites. Search, filter, or switch to the map."
        crumbs={[{ label: "Guides", href: "/guides/" }, { label: "Dining", href: GUIDE_PATH }, { label: "Explore Restaurants" }]}
      />
      <div className="container-page space-y-6 py-6 sm:py-8">
        <DiningGuideNav current="explore" />
        <PresentingSponsor resource={SPONSOR_KEYS.guide} />
        <form action={EXPLORE_PATH} method="get" className="card grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-6 lg:items-end" role="search" data-testid="explore-filters">
          <div className="sm:col-span-2">
            <label className="label" htmlFor="q">Search</label>
            <input id="q" name="q" defaultValue={q} className="input" placeholder="Name, dish or cuisine" maxLength={80} />
          </div>
          <div>
            <label className="label" htmlFor="cuisine">Cuisine</label>
            <select id="cuisine" name="cuisine" defaultValue={cuisine} className="input"><option value="">Any cuisine</option>{cuisines.map((c) => <option key={c.slug} value={c.slug}>{c.label}</option>)}</select>
          </div>
          <div>
            <label className="label" htmlFor="city">Community</label>
            <select id="city" name="city" defaultValue={city} className="input"><option value="">All communities</option>{communities.map((c) => <option key={c} value={c}>{c}</option>)}</select>
          </div>
          <div>
            <label className="label" htmlFor="price">Price</label>
            <select id="price" name="price" defaultValue={price ?? ""} className="input"><option value="">Any price</option>{PRICE_LEVELS.map((p) => <option key={p.level} value={p.level}>{p.symbol} {p.label}</option>)}</select>
          </div>
          <div>
            <label className="label" htmlFor="f">Features</label>
            <select id="f" name="f" defaultValue={feature ?? ""} className="input"><option value="">Any</option>{FEATURE_FILTERS.map((f) => <option key={f.key} value={f.key}>{f.label}</option>)}</select>
          </div>
          <label className="flex min-h-11 items-center gap-2 text-sm font-semibold text-slate-700 lg:col-span-2">
            <input type="checkbox" name="open" value="1" defaultChecked={openNow} className="h-5 w-5" /> Open now (verified hours)
          </label>
          <div className="flex gap-2 lg:col-span-4 lg:justify-end">
            {anyFilter && <Link href={EXPLORE_PATH} className="btn-ghost">Clear</Link>}
            <button className="btn-primary">Show restaurants</button>
          </div>
        </form>
        <p className="text-sm text-slate-600" role="status">{filtered.length} {filtered.length === 1 ? "restaurant" : "restaurants"}{anyFilter ? " match" : " in the guide"}</p>
        {items.length ? (
          <ExploreView items={items} fitKey={JSON.stringify(base)} />
        ) : (
          <div className="card space-y-3 p-6 text-center" data-testid="explore-empty">
            <p className="text-4xl" aria-hidden>🧭</p>
            <p className="font-display text-lg font-bold text-navy-900">{all.length ? "No restaurants match those filters." : "The restaurant guide is being filled in right now."}</p>
            <p className="text-slate-600">{all.length ? "Try clearing a filter or two." : "Check back soon, or tell us about your favorite spot."}</p>
            <div className="flex justify-center gap-2">{anyFilter && <Link href={EXPLORE_PATH} className="btn-secondary btn-sm">Clear filters</Link>}<Link href={SUGGEST_PATH} className="btn-primary btn-sm">Suggest a restaurant</Link></div>
          </div>
        )}
        {filtered.length > items.length && (
          <div className="text-center"><Link href={`${EXPLORE_PATH}${qs({ ...base, page: pageN + 1 })}`} scroll={false} className="btn-secondary">Show more restaurants</Link></div>
        )}
        <p className="text-sm text-slate-500">Missing a favorite or spotted a mistake? <Link href={SUGGEST_PATH} className="font-semibold text-hillside-700 underline">Let us know</Link>. Restaurant owners can update hours and offers for free from their <Link href="/dashboard/" className="font-semibold text-hillside-700 underline">business dashboard</Link>.</p>
      </div>
      <ResourceNewsletter source="dining" title="Discover a new favorite restaurant" subtitle={NEWSLETTER_COPY} />
    </>
  );
}
