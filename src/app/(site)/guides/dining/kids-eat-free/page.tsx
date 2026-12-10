import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/public/page-header";
import { TrackView } from "@/components/public/track";
import { JsonLd } from "@/components/public/json-ld";
import { buildMetadata, param, qs, type SearchParams } from "@/components/public/seo";
import { DiningGuideNav } from "@/components/dining/guide-nav";
import { OfferBrowser } from "@/components/dining/offer-browser";
import { FilterPills, SelectFilters } from "@/components/dining/offer-filters";
import { ResourceNewsletter } from "@/components/newsletter/resource-newsletter";
import { PresentingSponsor, ResourcePageView, ResourceSponsors } from "@/components/sponsorships/sponsor-blocks";
import { communityOptions, offersFor, type OfferWithRestaurant } from "@/lib/dining/server";
import { dayViewLabel, isTimeRange, overlapsRange, readDayView, TIME_RANGES, viewDates, type DayView } from "@/lib/dining/offer-views";
import { GUIDE_PATH, KEF_PATH, KIDS_CATEGORIES, NEWSLETTER_COPY, PROMO_DISCLAIMER, SPONSOR_KEYS, SUGGEST_PATH, WEEKDAY_KEYS } from "@/lib/dining/shared";
import { absoluteUrl } from "@/lib/utils";

export const dynamic = "force-dynamic";

const VIEWS: DayView[] = ["today", ...WEEKDAY_KEYS, "all"];

export async function generateMetadata({ searchParams }: { searchParams: SearchParams }): Promise<Metadata> {
  const sp = await searchParams;
  const filtered = !!(param(sp, "day") || param(sp, "city") || param(sp, "time") || param(sp, "type"));
  return buildMetadata({
    title: "Kids Eat Free in Tuscarawas County — Today and Every Day",
    description: "Where do kids eat free near Dover and New Philadelphia, Ohio? Verified Kids Eat Free nights and discounted kids meals across Tuscarawas County, with every condition listed.",
    path: KEF_PATH,
    noindex: filtered,
  });
}

export default async function KidsEatFreePage({ searchParams }: { searchParams: SearchParams }) {
  const sp = await searchParams;
  const view = readDayView(param(sp, "day"), VIEWS);
  const city = param(sp, "city").slice(0, 80);
  const timeRaw = param(sp, "time");
  const time = isTimeRange(timeRaw) ? timeRaw : "any";
  const typeRaw = param(sp, "type");
  const type = typeRaw === "free" || typeRaw === "discount" ? typeRaw : "all";
  const now = new Date();

  const dates = viewDates(view, now);
  const cats = type === "free" ? ["kids_eat_free"] : type === "discount" ? ["kids_discount"] : KIDS_CATEGORIES;
  const lists = dates ? await Promise.all(dates.map((d) => offersFor(cats, d, now))) : [await offersFor(cats, null, now)];
  const seen = new Set<string>();
  const all: OfferWithRestaurant[] = lists.flat().filter((i) => (seen.has(i.offer.id) ? false : (seen.add(i.offer.id), true)));
  const items = all
    .filter((i) => !city || (i.restaurant.city ?? "").toLowerCase() === city.toLowerCase())
    .filter((i) => overlapsRange(i.window, time))
    .sort((a, b) => Number(b.offer.category === "kids_eat_free") - Number(a.offer.category === "kids_eat_free") || a.restaurant.name.localeCompare(b.restaurant.name));
  const communities = await communityOptions();
  const href = (o: { day?: DayView }) => `${KEF_PATH}${qs({ day: (o.day ?? view) === "today" ? undefined : o.day ?? view, city: city || undefined, time: time === "any" ? undefined : time, type: type === "all" ? undefined : type })}`;
  const label = dayViewLabel(view, now);

  return (
    <>
      <ResourcePageView resource={SPONSOR_KEYS.kef} />
      <TrackView type="view_dining" targetType="DINING" targetId="kef" />
      {!!items.length && (
        <JsonLd data={{
          "@context": "https://schema.org", "@type": "ItemList", name: `Kids Eat Free in Tuscarawas County ${label}`, url: absoluteUrl(KEF_PATH),
          itemListElement: items.slice(0, 30).map((i, n) => ({ "@type": "ListItem", position: n + 1, name: `${i.offer.title} at ${i.restaurant.name}`, url: absoluteUrl(i.restaurant.profileUrl) })),
        }} />
      )}
      <PageHeader
        eyebrow="The T County Dining Guide"
        title="Kids Eat Free"
        subtitle="Feed the family for less. Free and discounted kids meals at Tuscarawas County restaurants, checked by our team, with every condition spelled out."
        crumbs={[{ label: "Guides", href: "/guides/" }, { label: "Dining", href: GUIDE_PATH }, { label: "Kids Eat Free" }]}
      />
      <div className="container-page space-y-6 py-6 sm:py-8">
        <DiningGuideNav current="kef" />
        <PresentingSponsor resource={SPONSOR_KEYS.kef} />
        <FilterPills label="Day" current={view} items={VIEWS.map((v) => ({ key: v, label: v === "today" ? "Today" : v === "all" ? "All Days" : v, href: href({ day: v }) }))} />
        <SelectFilters action={KEF_PATH} hidden={{ day: view === "today" ? "" : view }} selects={[
          { name: "city", label: "Community", value: city, options: [{ value: "", label: "All communities" }, ...communities.map((c) => ({ value: c, label: c }))] },
          { name: "time", label: "Time", value: time === "any" ? "" : time, options: TIME_RANGES.map((t) => ({ value: t.key === "any" ? "" : t.key, label: t.label })) },
          { name: "type", label: "Offer", value: type === "all" ? "" : type, options: [{ value: "", label: "Free and discounted" }, { value: "free", label: "Kids Eat Free only" }, { value: "discount", label: "Discounted kids meals" }] },
        ]} />
        <h2 className="font-display text-2xl font-bold text-navy-900">
          {items.length ? `${items.length} ${items.length === 1 ? "offer" : "offers"} ${label}` : `Kids meal deals ${label}`}{city ? ` in ${city}` : ""}
        </h2>
        <OfferBrowser items={items} empty={
          <div className="card space-y-3 p-6 text-center" data-testid="kef-empty">
            <p className="text-4xl" aria-hidden>🧒🍽️</p>
            <p className="font-display text-lg font-bold text-navy-900">No verified kids meal offers {label}{city ? ` in ${city}` : ""} yet.</p>
            <p className="text-slate-600">We only list offers we’ve confirmed with the restaurant, so this list grows as we check them.</p>
            <div className="flex flex-wrap justify-center gap-2">
              {view !== "all" && <Link href={href({ day: "all" })} className="btn-secondary btn-sm">See all days</Link>}
              {(city || time !== "any" || type !== "all") && <Link href={`${KEF_PATH}${qs({ day: view === "today" ? undefined : view })}`} className="btn-secondary btn-sm">Clear filters</Link>}
              <Link href={`${SUGGEST_PATH}?kind=kids_eat_free`} className="btn-primary btn-sm">Know one? Tell us</Link>
            </div>
          </div>
        } />
        <ResourceSponsors resource={SPONSOR_KEYS.kef} />
        <div className="rounded-2xl bg-cream p-4 text-sm text-slate-600">
          <p><strong>Please note:</strong> {PROMO_DISCLAIMER} Most kids meal offers need a paying adult and have age limits, which are listed on each offer.</p>
          <p className="mt-2">Restaurant owner? <Link href="/dashboard/" className="font-semibold text-hillside-700 underline">Add or confirm your Kids Eat Free offer</Link> from your free business dashboard, or <Link href={`${SUGGEST_PATH}?kind=kids_eat_free`} className="font-semibold text-hillside-700 underline">send it to us</Link>.</p>
        </div>
      </div>
      <ResourceNewsletter source="dining" title="Never miss a Kids Eat Free night" subtitle={NEWSLETTER_COPY} />
    </>
  );
}
