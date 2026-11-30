import type { Metadata } from "next";
import Link from "next/link";
import { Camera, ShieldCheck, Sparkles, TriangleAlert } from "lucide-react";
import { buildMetadata } from "@/components/public/seo";
import { JsonLd } from "@/components/public/json-ld";
import { NewsletterSignup } from "@/components/newsletter/newsletter-signup";
import { ChristmasCountdown } from "@/components/lights/countdown";
import { LightsGuide, ShareButton } from "@/components/lights/guide";
import { absoluteUrl } from "@/lib/utils";
import { activeSponsors, getLightsSettings, publicDisplays } from "@/lib/lights/server";
import { lightHref, SAFETY_REMINDER } from "@/lib/lights/shared";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const s = await getLightsSettings();
  return buildMetadata({
    title: `${s.title} ${s.season}: Map, Tours & Favorites`,
    description: "Find Christmas light displays across Tuscarawas County on a map: homes, neighborhoods, drive-throughs and music shows. Plan a driving tour, save favorites and vote for the best.",
    path: "/lights/",
    image: absoluteUrl("/api/lights/og/"),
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
  const [displays, sponsors] = await Promise.all([publicDisplays(settings.season), activeSponsors(settings.season)]);
  const tourParam = typeof sp.tour === "string" ? sp.tour : "";
  const initialTour = tourParam.split(",").map((s) => s.trim()).filter((s) => /^[a-z0-9-]{1,90}$/.test(s)).slice(0, 40);
  const communities = [...new Set(displays.map((d) => d.community))].sort();
  const presenting = sponsors.find((s) => s.tier === "presenting");
  const heroSupporting = sponsors.filter((s) => s.position === "hero" && s.id !== presenting?.id);
  const footerSponsors = sponsors.filter((s) => s.position === "footer" && s.id !== presenting?.id);
  const site = absoluteUrl("/").replace(/\/$/, "");

  return (
    <>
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
          {presenting && (
            <div className="mt-8 inline-flex items-center gap-3 rounded-2xl bg-white/95 px-4 py-2 text-navy-900" data-testid="presenting-sponsor">
              <span className="text-xs font-bold uppercase tracking-wide text-slate-500">Presented by</span>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {presenting.url ? <a href={presenting.url} target="_blank" rel="sponsored noopener noreferrer">{presenting.logoUrl ? <img src={presenting.logoUrl} alt={presenting.name} className="h-9 w-auto max-w-[180px] object-contain" /> : <strong>{presenting.name}</strong>}</a>
                // eslint-disable-next-line @next/next/no-img-element
                : presenting.logoUrl ? <img src={presenting.logoUrl} alt={presenting.name} className="h-9 w-auto max-w-[180px] object-contain" /> : <strong>{presenting.name}</strong>}
            </div>
          )}
          {heroSupporting.length > 0 && (
            <p className="mt-3 text-sm text-slate-200">With support from {heroSupporting.map((s, i) => <span key={s.id}>{i ? ", " : ""}{s.url ? <a className="underline" href={s.url} target="_blank" rel="sponsored noopener noreferrer">{s.name}</a> : s.name}</span>)}</p>
          )}
        </div>
      </section>

      <div className="container-page py-8">
        <div className="mb-6 flex gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900" data-testid="safety-reminder">
          <TriangleAlert className="mt-0.5 h-5 w-5 shrink-0" />
          <p><strong>Be a good neighbor.</strong> {SAFETY_REMINDER}</p>
        </div>
        <LightsGuide
          displays={displays} season={settings.season} siteUrl={site} communities={communities} initialTour={initialTour}
          sponsors={sponsors.filter((s) => s.position === "below_filters" || s.position === "list").map((s) => ({ ...s }))}
          newsletter={<NewsletterSignup source="lights" variant="compact" title="Get holiday happenings in your inbox" subtitle="Light displays, holiday events and what's happening around Tuscarawas County. Optional: the guide is free to use either way." />}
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
        {footerSponsors.length > 0 && (
          <section className="mt-10" aria-label="Sponsors" data-testid="footer-sponsors">
            <h2 className="text-center text-xs font-bold uppercase tracking-wide text-slate-500">Thank you to our sponsors</h2>
            <ul className="mt-4 flex flex-wrap items-center justify-center gap-6">
              {footerSponsors.map((s) => (
                <li key={s.id}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {s.url ? <a href={s.url} target="_blank" rel="sponsored noopener noreferrer" title={s.tagline ?? s.name}>{s.logoUrl ? <img src={s.logoUrl} alt={s.name} className="h-12 w-auto max-w-[180px] object-contain" loading="lazy" /> : <span className="font-display font-bold text-navy-900">{s.name}</span>}</a>
                    // eslint-disable-next-line @next/next/no-img-element
                    : s.logoUrl ? <img src={s.logoUrl} alt={s.name} className="h-12 w-auto max-w-[180px] object-contain" loading="lazy" /> : <span className="font-display font-bold text-navy-900">{s.name}</span>}
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </>
  );
}
