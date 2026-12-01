import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ExternalLink, Flag, Navigation, Radio, Ticket, TriangleAlert } from "lucide-react";
import { buildMetadata } from "@/components/public/seo";
import { JsonLd } from "@/components/public/json-ld";
import { TrackView } from "@/components/public/track";
import { Breadcrumbs } from "@/components/public/breadcrumbs";
import { PhotoGallery } from "@/components/public/photo-gallery";
import { SaveButton } from "@/components/public/save-button";
import { SmartImage } from "@/components/ui/smart-image";
import { LoveButton, ShareButton } from "@/components/lights/guide";
import { AddToTourButton, SingleMap } from "@/components/lights/display-actions";
import { LightScheduleCard } from "@/components/lights/schedule-view";
import { openingHoursSpec } from "@/components/public/hours";
import { toHoursRows } from "@/lib/lights/schedule";
import { absoluteUrl, truncate } from "@/lib/utils";
import { getLightsSettings, publicDisplayBySlug, publicDisplays } from "@/lib/lights/server";
import { ADMISSION_LABEL, CATEGORY_EMOJI, CATEGORY_LABEL, SAFETY_REMINDER, appleDirections, distanceKm, googleDirections, lightHref } from "@/lib/lights/shared";

export const dynamic = "force-dynamic";

async function load(slug: string) {
  const s = await getLightsSettings();
  return { s, d: await publicDisplayBySlug(slug, s.season) };
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { d } = await load((await params).slug);
  if (!d) return { title: "Display not found", robots: { index: false } };
  return buildMetadata({
    title: `${d.name} – Christmas Lights in ${d.place}`,
    description: truncate(`${CATEGORY_LABEL[d.category]} in ${d.place}. ${d.description}`, 200),
    path: lightHref(d),
    image: d.photos[0] ? absoluteUrl(d.photos[0]) : absoluteUrl(`/lights/share-image.png?d=${encodeURIComponent(d.slug)}`),
  });
}

export default async function LightDisplayPage({ params }: { params: Promise<{ slug: string }> }) {
  const { s, d } = await load((await params).slug);
  if (!d) notFound();
  const all = await publicDisplays(s.season);
  const nearby = all.filter((x) => x.id !== d.id).map((x) => ({ x, km: distanceKm(d, x) })).sort((a, b) => a.km - b.km).slice(0, 4);
  const url = absoluteUrl(lightHref(d));
  return (
    <>
      <TrackView type="view_light_display" targetType="LIGHT_DISPLAY" targetId={d.id} />
      <JsonLd data={{
        "@context": "https://schema.org", "@type": "TouristAttraction", name: d.name, description: d.description, url,
        address: { "@type": "PostalAddress", streetAddress: d.address, addressLocality: d.community, addressRegion: d.state ?? "OH", addressCountry: "US" },
        geo: { "@type": "GeoCoordinates", latitude: d.lat, longitude: d.lng }, isAccessibleForFree: d.admission !== "paid", ...(d.photos[0] ? { image: absoluteUrl(d.photos[0]) } : {}),
        ...(toHoursRows(d.schedule).length ? { openingHoursSpecification: openingHoursSpec(toHoursRows(d.schedule)) } : {}),
      }} />
      <div className="bg-gradient-to-b from-[#0b1f3a] to-[#122b52] text-white">
        <div className="container-page py-8 sm:py-10">
          <Breadcrumbs invert items={[{ label: "Christmas Lights", href: "/lights/" }, { label: truncate(d.name, 50) }]} />
          <p className="mt-4 text-sm font-bold uppercase tracking-wide text-amber-300">{CATEGORY_EMOJI[d.category]} {CATEGORY_LABEL[d.category]} · {d.place}</p>
          <h1 className="mt-1 font-display text-3xl font-bold text-balance sm:text-5xl">{d.name}</h1>
          <p className="mt-2 text-slate-200" data-testid="display-address">{d.address}, {d.place}</p>
          {d.featured && <span className="mt-3 inline-block rounded-full bg-amber-400 px-3 py-1 text-xs font-bold text-navy-900">Featured display</span>}
        </div>
      </div>
      <div className="container-page grid gap-8 py-8 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-6">
          {d.photos.length > 1 ? <PhotoGallery photos={d.photos.map((u, i) => ({ id: String(i), url: u, alt: `${d.name} photo ${i + 1}`, caption: null }))} name={d.name} />
            : d.photos[0] ? <div className="relative aspect-[16/10] overflow-hidden rounded-2xl bg-slate-100"><SmartImage src={d.photos[0]} alt={d.name} fill priority sizes="(min-width:1024px) 700px, 100vw" className="object-cover" /></div> : null}
          <div className="flex flex-wrap items-center gap-2">
            <AddToTourButton id={d.id} season={s.season} />
            <LoveButton id={d.id} initialCount={d.loveCount} />
            <SaveButton type="LIGHT_DISPLAY" targetId={d.id} />
            <ShareButton url={url} title={`${d.name} – T County Christmas Lights`} event="share_light_display" targetId={d.id} />
          </div>
          <p className="whitespace-pre-line text-lg leading-relaxed text-slate-800">{d.description}</p>
          <div className="flex gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900"><TriangleAlert className="mt-0.5 h-5 w-5 shrink-0" /><p>{SAFETY_REMINDER}</p></div>
          <SingleMap point={{ id: d.id, lat: d.lat, lng: d.lng, name: d.name, emoji: CATEGORY_EMOJI[d.category], featured: d.featured }} />
        </div>
        <aside className="space-y-4">
          <section className="card space-y-3 p-5 text-sm">
            <div><strong className="mb-1 block text-navy-900">Hours</strong><LightScheduleCard d={d} serverNow={new Date().toISOString()} /></div>
            <p className="flex gap-2"><Ticket className="h-5 w-5 shrink-0 text-slate-500" /><span><strong className="block text-navy-900">Admission</strong>{ADMISSION_LABEL[d.admission]}{d.admissionDetails ? ` · ${d.admissionDetails}` : ""}</span></p>
            {d.radioFrequency && <p className="flex gap-2"><Radio className="h-5 w-5 shrink-0 text-slate-500" /><span><strong className="block text-navy-900">Tune in</strong>{d.radioFrequency}</span></p>}
            {d.website && <a href={d.website} target="_blank" rel="noopener noreferrer nofollow" className="flex items-center gap-1 font-semibold text-brand-700 underline">More information <ExternalLink className="h-4 w-4" /></a>}
            <div className="grid gap-2 pt-2">
              <a href={googleDirections(d)} target="_blank" rel="noopener noreferrer" className="btn-primary justify-center" data-testid="directions-google"><Navigation className="h-4 w-4" /> Directions (Google Maps)</a>
              <a href={appleDirections(d)} target="_blank" rel="noopener noreferrer" className="btn-secondary justify-center"><Navigation className="h-4 w-4" /> Directions (Apple Maps)</a>
            </div>
          </section>
          {nearby.length > 0 && (
            <section className="card p-5">
              <h2 className="font-display text-lg font-bold text-navy-900">Nearby displays</h2>
              <ul className="mt-3 space-y-2 text-sm">{nearby.map(({ x, km }) => <li key={x.id}><Link href={lightHref(x)} className="font-semibold text-brand-700 hover:underline">{x.name}</Link><span className="block text-xs text-slate-500">{x.place} · {(km * 0.621371).toFixed(1)} mi away</span></li>)}</ul>
            </section>
          )}
          <Link href={`/lights/report/?display=${encodeURIComponent(d.slug)}`} className="flex items-center gap-2 text-sm text-slate-600 underline" data-testid="report-link"><Flag className="h-4 w-4" /> Request a correction or removal</Link>
          <Link href="/lights/" className="btn-ghost w-full justify-center">← All Christmas light displays</Link>
        </aside>
      </div>
    </>
  );
}
