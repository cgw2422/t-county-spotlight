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
import { DEAL_CATEGORIES, DEALS_PATH, GUIDE_PATH, NEWSLETTER_COPY, PROMO_CATEGORIES, PROMO_DISCLAIMER, SPONSOR_KEYS, SUGGEST_PATH } from "@/lib/dining/shared";
import { absoluteUrl } from "@/lib/utils";

export const dynamic = "force-dynamic";

const VIEWS: DayView[] = ["today", "tomorrow", "weekend", "all"];
const VIEW_LABEL: Record<string, string> = { today: "Today", tomorrow: "Tomorrow", weekend: "This Weekend", all: "All Deals" };

export async function generateMetadata({ searchParams }: { searchParams: SearchParams }): Promise<Metadata> {
  const sp = await searchParams;
  const filtered = !!(param(sp, "day") || param(sp, "city") || param(sp, "time") || param(sp, "type"));
  return buildMetadata({
    title: "Local Dining Deals & Restaurant Specials in Tuscarawas County",
    description: "Daily specials, happy hours and limited-time restaurant deals in Dover, New Philadelphia and across Tuscarawas County, verified with each restaurant.",
    path: DEALS_PATH,
    noindex: filtered,
  });
}

export default async function DealsPage({ searchParams }: { searchParams: SearchParams }) {
  const sp = await searchParams;
  const view = readDayView(param(sp, "day"), VIEWS);
  const city = param(sp, "city").slice(0, 80);
  const timeRaw = param(sp, "time");
  const time = isTimeRange(timeRaw) ? timeRaw : "any";
  const typeRaw = param(sp, "type");
  const type = (DEAL_CATEGORIES as string[]).includes(typeRaw) ? typeRaw : "all";
  const now = new Date();

  const dates = viewDates(view, now);
  const cats = type === "all" ? DEAL_CATEGORIES : [type];
  const lists = dates ? await Promise.all(dates.map((d) => offersFor(cats, d, now))) : [await offersFor(cats, null, now)];
  const seen = new Set<string>();
  const items: OfferWithRestaurant[] = lists.flat()
    .filter((i) => (seen.has(i.offer.id) ? false : (seen.add(i.offer.id), true)))
    .filter((i) => !city || (i.restaurant.city ?? "").toLowerCase() === city.toLowerCase())
    .filter((i) => overlapsRange(i.window, time));
  const communities = await communityOptions();
  const href = (o: { day?: DayView }) => `${DEALS_PATH}${qs({ day: (o.day ?? view) === "today" ? undefined : o.day ?? view, city: city || undefined, time: time === "any" ? undefined : time, type: type === "all" ? undefined : type })}`;
  const label = dayViewLabel(view, now);

  return (
    <>
      <ResourcePageView resource={SPONSOR_KEYS.deals} />
      <TrackView type="view_dining" targetType="DINING" targetId="deals" />
      {!!items.length && (
        <JsonLd data={{
          "@context": "https://schema.org", "@type": "ItemList", name: `Tuscarawas County dining deals ${label}`, url: absoluteUrl(DEALS_PATH),
          itemListElement: items.slice(0, 30).map((i, n) => ({ "@type": "ListItem", position: n + 1, name: `${i.offer.title} at ${i.restaurant.name}`, url: absoluteUrl(i.restaurant.profileUrl) })),
        }} />
      )}
      <PageHeader
        eyebrow="The T County Dining Guide"
        title="Local Dining Deals"
        subtitle="Daily specials, happy hours and limited-time deals from Tuscarawas County restaurants, checked with the restaurant before they're listed."
        crumbs={[{ label: "Guides", href: "/guides/" }, { label: "Dining", href: GUIDE_PATH }, { label: "Local Dining Deals" }]}
      />
      <div className="container-page space-y-6 py-6 sm:py-8">
        <DiningGuideNav current="deals" />
        <PresentingSponsor resource={SPONSOR_KEYS.deals} />
        <FilterPills label="When" current={view} items={VIEWS.map((v) => ({ key: v, label: VIEW_LABEL[v], href: href({ day: v }) }))} />
        <SelectFilters action={DEALS_PATH} hidden={{ day: view === "today" ? "" : view }} selects={[
          { name: "city", label: "Community", value: city, options: [{ value: "", label: "All communities" }, ...communities.map((c) => ({ value: c, label: c }))] },
          { name: "type", label: "Type", value: type === "all" ? "" : type, options: [{ value: "", label: "All deals" }, ...PROMO_CATEGORIES.filter((c) => (DEAL_CATEGORIES as string[]).includes(c.key)).map((c) => ({ value: c.key, label: c.label }))] },
          { name: "time", label: "Time", value: time === "any" ? "" : time, options: TIME_RANGES.map((t) => ({ value: t.key === "any" ? "" : t.key, label: t.label })) },
        ]} />
        <h2 className="font-display text-2xl font-bold text-navy-900">
          {items.length ? `${items.length} ${items.length === 1 ? "deal" : "deals"} ${label}` : `Dining deals ${label}`}{city ? ` in ${city}` : ""}
        </h2>
        <OfferBrowser items={items} empty={
          <div className="card space-y-3 p-6 text-center" data-testid="deals-empty">
            <p className="text-4xl" aria-hidden>🏷️</p>
            <p className="font-display text-lg font-bold text-navy-900">No verified dining deals {label}{city ? ` in ${city}` : ""} yet.</p>
            <p className="text-slate-600">We only list deals we’ve confirmed with the restaurant. Check another day, or browse every deal.</p>
            <div className="flex flex-wrap justify-center gap-2">
              {view !== "all" && <Link href={href({ day: "all" })} className="btn-secondary btn-sm">See all deals</Link>}
              <Link href={`${SUGGEST_PATH}?kind=special`} className="btn-primary btn-sm">Know a deal? Tell us</Link>
            </div>
          </div>
        } />
        <ResourceSponsors resource={SPONSOR_KEYS.deals} />
        <div className="rounded-2xl bg-cream p-4 text-sm text-slate-600">
          <p><strong>Please note:</strong> {PROMO_DISCLAIMER}</p>
          <p className="mt-2">Looking for coupons from all kinds of local businesses? See <Link href="/specials/" className="font-semibold text-hillside-700 underline">Specials</Link>.</p>
        </div>
      </div>
      <ResourceNewsletter source="dining" title="Get this weekend's dining deals by email" subtitle={NEWSLETTER_COPY} />
    </>
  );
}
