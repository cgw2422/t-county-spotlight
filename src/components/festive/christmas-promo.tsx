import Link from "next/link";
import { ArrowRight, CalendarDays, MapPinned, Newspaper } from "lucide-react";
import { db } from "@/lib/db";
import { getArticlesForSection, getUpcomingOccurrences } from "@/lib/queries";
import { getLightsSettings } from "@/lib/lights/server";
import { articleHref, eventHref } from "@/lib/links";
import { formatDate, formatTime, stripHtml } from "@/lib/utils";
import type { ActiveFestive } from "@/lib/festive";
import { ChristmasLightStrand, Snowfall } from "./decorations";

/** Title phrases that mark an event or article as Christmas-related (case-insensitive; chosen so they don't match inside other words). */
export const CHRISTMAS_KEYWORDS = ["christmas", "santa", "holiday", "tree lighting", "light show", "festival of lights", "nativity", "caroling", "carolers", "sleigh", "nutcracker", "yuletide", "gingerbread", "jingle", "winter wonderland"];

/** Upcoming Christmas events (next 45 days) and Christmas articles, from existing records only. */
export async function getChristmasHighlights({ excludeEventIds = [] as string[], events = 3, articles = 2, now = new Date() } = {}) {
  const OR = CHRISTMAS_KEYWORDS.map((k) => ({ title: { contains: k, mode: "insensitive" as const } }));
  const [ev, art] = await Promise.all([
    getUpcomingOccurrences({ from: now, to: new Date(now.getTime() + 45 * 86400_000), limit: events + excludeEventIds.length + 4, where: { OR } }),
    getArticlesForSection({ OR }, [], articles),
  ]);
  return { events: ev.filter((e) => !excludeEventIds.includes(e.id)).slice(0, events), articles: art };
}

/**
 * Homepage Christmas promotion (holiday decorations → "Homepage Christmas promotion"): a festive card for the
 * Christmas Lights map with the admin's text and links, beside a short list of upcoming Christmas events and
 * articles not already shown higher on the page. Compact on phones; nothing here is stored separately.
 */
export async function ChristmasPromo({ festive, highlights }: { festive: ActiveFestive; highlights: Awaited<ReturnType<typeof getChristmasHighlights>> }) {
  const p = festive.promo;
  const lights = await getLightsSettings().catch(() => null);
  const count = lights ? await db.lightDisplay.count({ where: { status: "published", season: lights.season, latitude: { not: null } } }).catch(() => 0) : 0;
  const { events, articles } = highlights;
  const side = events.length > 0 || articles.length > 0;
  const external = (h: string) => /^https?:/.test(h);
  return (
    <section className="container-page pt-8" aria-labelledby="christmas-promo-title" data-testid="christmas-promo">
      <div className="relative isolate overflow-hidden rounded-3xl bg-gradient-to-br from-[#0b1f3a] via-[#122b52] to-[#7a0f1d] text-white shadow-lg">
        <ChristmasLightStrand count={40} twinkle={festive.on.twinkle} testid="promo-strand" />
        {festive.on.snowfall && <Snowfall className="-z-10 opacity-80" testid="promo-snow" />}
        <div className={side ? "grid gap-6 p-6 pt-9 sm:p-8 sm:pt-10 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] lg:gap-10" : "p-6 pt-9 sm:p-8 sm:pt-10"}>
          <div>
            <p className="flex items-center gap-2 font-display text-xs font-bold uppercase tracking-wider text-[#f6d58e]"><MapPinned className="h-4 w-4" aria-hidden /> {p.eyebrow}</p>
            <h2 id="christmas-promo-title" className="mt-2 font-display text-2xl font-bold text-balance sm:text-3xl">{p.title}</h2>
            <p className="mt-3 max-w-xl text-slate-100">{p.text}</p>
            {count > 0 && <p className="mt-2 text-sm font-semibold text-[#f6d58e]" data-testid="promo-count">{count} light display{count === 1 ? "" : "s"} on the map</p>}
            <div className="mt-5 flex flex-wrap gap-3">
              <Link href={p.ctaHref} {...(external(p.ctaHref) ? { target: "_blank", rel: "noopener noreferrer" } : {})} className="btn-accent" data-testid="promo-cta">{p.ctaLabel} <ArrowRight className="h-4 w-4" /></Link>
              {p.secondaryLabel && p.secondaryHref && (
                <Link href={p.secondaryHref} {...(external(p.secondaryHref) ? { target: "_blank", rel: "noopener noreferrer" } : {})} className="btn border border-white/40 bg-white/10 text-white hover:bg-white/20">{p.secondaryLabel}</Link>
              )}
            </div>
          </div>
          {side && (
            <div className="grid content-start gap-4 sm:grid-cols-2 lg:grid-cols-1">
              {events.length > 0 && (
                <div className="rounded-2xl bg-white/10 p-4 ring-1 ring-white/15 backdrop-blur" data-testid="promo-events">
                  <h3 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-[#f6d58e]"><CalendarDays className="h-4 w-4" aria-hidden /> Upcoming Christmas events</h3>
                  <ul className="mt-2 divide-y divide-white/10">
                    {events.map((e) => (
                      <li key={`${e.id}-${e.occurrenceStart.toISOString()}`}>
                        <Link href={eventHref(e)} className="block py-2 hover:underline">
                          <span className="block font-semibold leading-snug">{stripHtml(e.title)}</span>
                          <span className="text-xs text-slate-200">{formatDate(e.occurrenceStart, { weekday: "short", month: "short", day: "numeric" })}{e.allDay ? "" : ` · ${formatTime(e.occurrenceStart)}`}{e.city ? ` · ${e.city}` : ""}</span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                  <Link href="/events/?q=christmas" className="mt-1 inline-flex min-h-9 items-center gap-1 text-sm font-semibold text-[#f6d58e] hover:underline">More holiday events <ArrowRight className="h-3.5 w-3.5" /></Link>
                </div>
              )}
              {articles.length > 0 && (
                <div className="rounded-2xl bg-white/10 p-4 ring-1 ring-white/15 backdrop-blur" data-testid="promo-articles">
                  <h3 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-[#f6d58e]"><Newspaper className="h-4 w-4" aria-hidden /> Christmas stories</h3>
                  <ul className="mt-2 divide-y divide-white/10">
                    {articles.map((a) => <li key={a.id}><Link href={articleHref(a)} className="block py-2 font-semibold leading-snug hover:underline">{stripHtml(a.title)}</Link></li>)}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
