import type { Metadata } from "next";
import Link from "next/link";
import { Camera, ShieldCheck, Sparkles, TriangleAlert } from "lucide-react";
import { buildMetadata } from "@/components/public/seo";
import { JsonLd } from "@/components/public/json-ld";
import { ChristmasCountdown } from "@/components/lights/countdown";
import { LightsGuide, ShareButton } from "@/components/lights/guide";
import { absoluteUrl } from "@/lib/utils";
import { getLightsSettings, publicDisplays } from "@/lib/lights/server";
import { ResourcePageView, ResourceSponsors, SponsorBand } from "@/components/sponsorships/sponsor-blocks";
import { ResourceNewsletter } from "@/components/newsletter/resource-newsletter";
import { lightHref, SAFETY_REMINDER } from "@/lib/lights/shared";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const s = await getLightsSettings();
  return buildMetadata({
    title: `${s.title} ${s.season}: Map, Tours & Favorites`,
    description: "Find Christmas light displays across Tuscarawas County on a map: homes, neighborhoods, drive-throughs and music shows. Plan a driving tour, save favorites and vote for the best.",
    path: "/lights/",
    image: absoluteUrl("/lights/share-image.png"),
  });
}

function Bulbs() {
  const colors = ["#ef4444", "#22c55e", "#facc15", "#3b82f6", "#f97316"];
  return (
    <div className="pointer-events-none absolute inset-x-0 top-0 flex justify-between px-2" aria-hidden>
      {Array.from({ length: 24 }, (_, i) => (
        <span key={i} className="mt-1 h-3 w-2 rounded-b-full motion-safe:animate-pulse" style={{ background: colors[i % colors.length], boxShadow: `0 0 10px ${colors[i % colors.length]}`, animationDelay: `${(i % 5) * 0.3}s` }} />
      ))}
    </div>
  );
}

export default async function LightsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const settings = await getLightsSettings();
  const displays = await publicDisplays(settings.season);
  const tourParam = typeof sp.tour === "string" ? sp.tour : "";
  const initialTour = tourParam.split(",").map((s) => s.trim()).filter((s) => /^[a-z0-9-]{1,90}$/.test(s)).slice(0, 40);
  const communities = [...new Set(displays.map((d) => d.community))].sort();
  const site = absoluteUrl("/").replace(/\/$/, "");

  return (
    <>
      <ResourcePageView resource="christmas-lights" />
      <JsonLd data={{
        "@context": "https://schema.org", "@type": "ItemList", name: `${settings.title} ${settings.season}`,
        itemListElement: displays.slice(0, 100).map((d, i) => ({ "@type": "ListItem", position: i + 1, url: absoluteUrl(lightHref(d)), name: d.name })),
      }} />
      <section className="relative overflow-hidden bg-gradient-to-b from-[#0b1f3a] via-[#122b52] to-[#7a0f1d] text-white">
        <Bulbs />
        <div className="container-page relative py-12 sm:py-16">
          <p className="eyebrow text-amber-300">{settings.season} season · Tuscarawas County</p>
          <h1 className="mt-2 font-display text-4xl font-bold text-balance sm:text-6xl">{settings.title}</h1>
          <p className="mt-4 max-w-2xl text-lg text-slate-100">{settings.intro}</p>
          <div className="mt-8"><ChristmasCountdown /></div>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href="/lights/submit/" className="btn-accent"><Camera className="h-4 w-4" /> Submit a display</Link>
            <ShareButton url={`${site}/lights/`} title={settings.title} label="Share the guide" event="share_lights" className="border-white/30 bg-white/10 text-white hover:border-white/60" />
          </div>
        </div>
      </section>

      <div className="container-page py-6 sm:py-8">
        <SponsorBand resource="christmas-lights" className="mb-5" />
        <div className="mb-6 flex gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900" data-testid="safety-reminder">
          <TriangleAlert className="mt-0.5 h-5 w-5 shrink-0" />
          <p><strong>Be a good neighbor.</strong> {SAFETY_REMINDER}</p>
        </div>
        <LightsGuide
          displays={displays} season={settings.season} siteUrl={site} communities={communities} initialTour={initialTour} serverNow={new Date().toISOString()}
        />
        <section className="mt-12 grid gap-4 sm:grid-cols-2">
          <div className="card p-6">
            <h2 className="flex items-center gap-2 font-display text-xl font-bold text-navy-900"><Sparkles className="h-5 w-5 text-amber-500" /> Know a display we’re missing?</h2>
            <p className="mt-2 text-slate-600">Share your own display or nominate a favorite. No account needed. Every submission is reviewed before it appears, and private homes are only listed with the owner’s OK.</p>
            <Link href="/lights/submit/" className="btn-primary mt-4">Submit a display</Link>
          </div>
          <div className="card p-6">
            <h2 className="flex items-center gap-2 font-display text-xl font-bold text-navy-900"><ShieldCheck className="h-5 w-5 text-hillside-600" /> Your privacy</h2>
            <p className="mt-2 text-slate-600">We never show homeowner names, emails or phone numbers. Is your home listed and you’d like changes or for it to be removed?</p>
            <Link href="/lights/report/" className="btn-secondary mt-4">Request a correction or removal</Link>
          </div>
        </section>
        <ResourceSponsors resource="christmas-lights" className="mt-10" />
      </div>
      <ResourceNewsletter source="lights" title="Don't Miss the Best Christmas Lights!" subtitle="Get updates when new light displays are added to the map, plus holiday events happening around Tuscarawas County. Free, and you can unsubscribe anytime." />
    </>
  );
}
