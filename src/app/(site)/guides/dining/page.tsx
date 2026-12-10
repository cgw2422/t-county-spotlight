import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Breadcrumbs } from "@/components/public/breadcrumbs";
import { TrackView } from "@/components/public/track";
import { JsonLd } from "@/components/public/json-ld";
import { buildMetadata } from "@/components/public/seo";
import { DiningGuideNav } from "@/components/dining/guide-nav";
import { OfferCard } from "@/components/dining/offer-card";
import { ResourceNewsletter } from "@/components/newsletter/resource-newsletter";
import { PresentingSponsor, ResourcePageView, ResourceSponsors } from "@/components/sponsorships/sponsor-blocks";
import { getSettingsCached, loadRestaurants, offersFor } from "@/lib/dining/server";
import { nyMoment, openAt } from "@/lib/dining/hours";
import {
  DEAL_CATEGORIES, DEALS_PATH, EXPLORE_PATH, GUIDE_NAME, GUIDE_PATH, GUIDE_TAGLINE, KEF_PATH, KIDS_CATEGORIES, NEWSLETTER_COPY, PICKER_PATH, SPONSOR_KEYS, SUGGEST_PATH,
} from "@/lib/dining/shared";
import { absoluteUrl } from "@/lib/utils";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  return buildMetadata({
    title: "The T County Dining Guide — Restaurants, Kids Eat Free & Local Deals",
    description: "Discover local food in Tuscarawas County. Find where to eat tonight, where kids eat free, and the best restaurant deals in Dover, New Philadelphia and beyond.",
    path: GUIDE_PATH,
  });
}

const SECTIONS = [
  { href: PICKER_PATH, emoji: "🎲", title: "Where Should We Eat?", text: "Can't decide? Choose a meal, cuisine and town and we'll pick an open restaurant for you.", cta: "Pick for me" },
  { href: KEF_PATH, emoji: "🧒", title: "Kids Eat Free", text: "Free and discounted kids meals around the county, sorted by day, with every condition listed.", cta: "See today's offers" },
  { href: DEALS_PATH, emoji: "🏷️", title: "Local Dining Deals", text: "Daily specials, happy hours and limited-time deals from local restaurants.", cta: "Browse deals" },
  { href: EXPLORE_PATH, emoji: "🧭", title: "Explore Restaurants", text: "Search every restaurant in the guide by cuisine, community, price and what's open now.", cta: "Explore" },
];

const FAQ = [
  { q: "How does “Where Should We Eat?” choose a restaurant?", a: "It picks at random from the restaurants that match your choices and are scheduled to be open at the time you chose. Every match has the same chance. Sponsors and paid listings never change the result." },
  { q: "How do you know a restaurant is open?", a: "We use each restaurant's verified schedule, including holiday hours and closures. If we haven't confirmed a restaurant's hours recently, it won't be suggested as open. Hours are scheduled hours, not live status, so a quick call is always a good idea." },
  { q: "Are Kids Eat Free offers verified?", a: "Yes. Offers are confirmed with the restaurant or its official website or social media before they're listed, recurring offers are checked again regularly, and expired offers come down automatically. Every listing shows its conditions and when it was last verified." },
  { q: "I own a restaurant. How do I get listed or update my hours?", a: "Claim or open your free business listing, then use the Dining Guide page in your dashboard to update hours, holiday hours, cuisines, your menu link and Kids Eat Free or specials. No paid plan is needed." },
];

export default async function DiningGuidePage() {
  const now = new Date();
  const today = nyMoment(now);
  const [rows, s, kids, deals] = await Promise.all([loadRestaurants(), getSettingsCached(), offersFor(KIDS_CATEGORIES, today.date, now), offersFor(DEAL_CATEGORIES, today.date, now)]);
  const active = rows.filter((r) => r.profile.operatingStatus !== "permanently_closed");
  const openNow = active.filter((r) => openAt(r.profile, today, s.hoursMaxAgeDays, now).open).length;
  const byCity = new Map<string, number>();
  for (const r of active) if (r.city) byCity.set(r.city, (byCity.get(r.city) ?? 0) + 1);
  const cities = [...byCity.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));

  return (
    <>
      <ResourcePageView resource={SPONSOR_KEYS.guide} />
      <TrackView type="view_dining" targetType="DINING" targetId="hub" />
      <JsonLd data={[
        { "@context": "https://schema.org", "@type": "CollectionPage", name: GUIDE_NAME, description: GUIDE_TAGLINE, url: absoluteUrl(GUIDE_PATH), about: { "@type": "AdministrativeArea", name: "Tuscarawas County, Ohio" } },
        { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: FAQ.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })) },
      ]} />
      <section className="bg-navy-900 text-white">
        <div className="container-page py-10 sm:py-14">
          <Breadcrumbs items={[{ label: "Guides", href: "/guides/" }, { label: "Dining" }]} className="mb-4" invert />
          <p className="font-display text-sm font-bold uppercase tracking-widest text-sunset-400">T County Connect Guides</p>
          <h1 className="mt-2 font-display text-4xl font-bold leading-tight sm:text-5xl">{GUIDE_NAME}</h1>
          <p className="mt-3 max-w-2xl text-lg text-slate-200">{GUIDE_TAGLINE}</p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link href={PICKER_PATH} className="btn-accent min-h-12 text-base font-bold">🎲 Where Should We Eat?</Link>
            <Link href={KEF_PATH} className="btn min-h-12 border border-white/40 text-white hover:bg-white/10">Kids Eat Free today</Link>
          </div>
          {active.length > 0 && (
            <p className="mt-6 text-sm text-slate-300">{active.length} restaurants across {byCity.size} {byCity.size === 1 ? "community" : "communities"} · {openNow} open right now by verified hours</p>
          )}
        </div>
      </section>
      <div className="container-page space-y-10 py-6 sm:py-8">
        <DiningGuideNav current="hub" />
        <PresentingSponsor resource={SPONSOR_KEYS.guide} />

        <section aria-labelledby="sections" className="space-y-4">
          <h2 id="sections" className="section-title">Four ways to find your next meal</h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {SECTIONS.map((x) => (
              <Link key={x.href} href={x.href} className="card group flex flex-col gap-2 p-5 transition hover:-translate-y-0.5 hover:shadow-md">
                <span className="text-4xl" aria-hidden>{x.emoji}</span>
                <h3 className="font-display text-xl font-bold text-navy-900">{x.title}</h3>
                <p className="flex-1 text-sm text-slate-600">{x.text}</p>
                <span className="inline-flex items-center gap-1 text-sm font-bold text-hillside-700">{x.cta} <ArrowRight className="h-4 w-4 transition group-hover:translate-x-0.5" aria-hidden /></span>
              </Link>
            ))}
          </div>
        </section>

        <section aria-labelledby="kef-today" className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <h2 id="kef-today" className="section-title">Kids Eat Free today</h2>
            <Link href={KEF_PATH} className="text-sm font-bold text-hillside-700">See every day →</Link>
          </div>
          {kids.length ? (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{kids.slice(0, 3).map((i) => <OfferCard key={i.offer.id} o={i.offer} r={i.restaurant} />)}</div>
          ) : (
            <p className="card p-5 text-slate-600">No verified kids meal offers for today yet. <Link href={`${KEF_PATH}?day=all`} className="font-semibold text-hillside-700 underline">See offers on other days</Link> or <Link href={`${SUGGEST_PATH}?kind=kids_eat_free`} className="font-semibold text-hillside-700 underline">tell us about one</Link>.</p>
          )}
        </section>

        <ResourceSponsors resource={SPONSOR_KEYS.guide} />

        <section aria-labelledby="deals-today" className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <h2 id="deals-today" className="section-title">Today’s dining deals</h2>
            <Link href={DEALS_PATH} className="text-sm font-bold text-hillside-700">All deals →</Link>
          </div>
          {deals.length ? (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{deals.slice(0, 3).map((i) => <OfferCard key={i.offer.id} o={i.offer} r={i.restaurant} />)}</div>
          ) : (
            <p className="card p-5 text-slate-600">No verified deals for today yet. <Link href={`${DEALS_PATH}?day=weekend`} className="font-semibold text-hillside-700 underline">Check this weekend</Link>.</p>
          )}
        </section>

        {cities.length > 0 && (
          <section aria-labelledby="by-town" className="space-y-4">
            <h2 id="by-town" className="section-title">Restaurants by community</h2>
            <ul className="flex flex-wrap gap-2" role="list">
              {cities.map(([c, n]) => (
                <li key={c}><Link href={`${EXPLORE_PATH}?city=${encodeURIComponent(c)}`} className="inline-flex min-h-11 items-center gap-2 rounded-full border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 hover:border-navy-900">{c} <span className="text-slate-400">{n}</span></Link></li>
              ))}
            </ul>
          </section>
        )}

        <section aria-labelledby="owners" className="grid gap-4 rounded-2xl bg-cream p-6 sm:grid-cols-[1fr_auto] sm:items-center">
          <div>
            <h2 id="owners" className="font-display text-2xl font-bold text-navy-900">Own a restaurant?</h2>
            <p className="mt-1 text-slate-600">Keep your hours, holiday hours, menu link and Kids Eat Free offers up to date for free from your business dashboard. Not listed yet? Tell us and we’ll add you.</p>
          </div>
          <div className="flex flex-wrap gap-2"><Link href="/dashboard/" className="btn-primary">Business dashboard</Link><Link href={SUGGEST_PATH} className="btn-secondary">Suggest a restaurant</Link></div>
        </section>

        <section aria-labelledby="faq" className="space-y-3">
          <h2 id="faq" className="section-title">About the guide</h2>
          {FAQ.map((f) => (
            <details key={f.q} className="card p-4">
              <summary className="cursor-pointer font-semibold text-navy-900">{f.q}</summary>
              <p className="mt-2 text-slate-600">{f.a}</p>
            </details>
          ))}
        </section>
      </div>
      <ResourceNewsletter source="dining" title="Love discovering new places to eat?" subtitle={NEWSLETTER_COPY} />
    </>
  );
}
