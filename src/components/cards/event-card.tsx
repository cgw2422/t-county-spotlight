import Link from "next/link";
import { MapPin, Navigation, Repeat } from "lucide-react";
import { SmartImage } from "@/components/ui/smart-image";
import { ImagePlaceholder } from "@/components/ui/placeholder";
import { eventHref } from "@/lib/links";
import { formatDate, formatTime } from "@/lib/utils";
import { placeLabel } from "@/lib/outside-county";
import { admissionLabel, directionsUrl } from "@/lib/events";

export type EventCardData = {
  id: string; slug: string; title: string; imageUrl?: string | null; locationName?: string | null; city?: string | null;
  occurrenceStart: Date; occurrenceEnd?: Date | null; allDay?: boolean; isSponsored?: boolean; recurrence?: unknown; isFree?: boolean;
  price?: string | null; organizer?: string | null; address?: string | null;
  /** Outside Tuscarawas County: shown as "Town, ST". */
  outsideCounty?: boolean | null; state?: string | null;
};

/** Compact fixed-size month/day badge (48×52). Never stretches with the text beside it (self-start, shrink-0). */
export function DateBadge({ date }: { date: Date }) {
  return (
    <div className="flex h-[52px] w-12 shrink-0 flex-col self-start overflow-hidden rounded-lg border border-slate-200 bg-white text-center shadow-sm" data-testid="date-badge">
      <span className="bg-red-600 py-0.5 text-[10px] font-bold uppercase leading-4 tracking-wide text-white">{formatDate(date, { month: "short" })}</span>
      <span className="flex flex-1 items-center justify-center text-xl font-bold leading-none text-navy-900">{formatDate(date, { day: "numeric" })}</span>
    </div>
  );
}

/**
 * Event image inside a fixed card thumbnail: the whole image (object-contain) so flyers keep the text at
 * their edges, over a blurred, dimmed copy of the same image (same URL, so no extra download) instead of
 * empty bars. The parent sets the box size.
 */
function EventThumb({ src, sizes }: { src: string; sizes: string }) {
  return (
    <>
      <SmartImage src={src} alt="" fill sizes={sizes} aria-hidden="true" className="scale-110 object-cover opacity-80 blur-xl brightness-75" />
      <SmartImage src={src} alt="" fill sizes={sizes} className="object-contain" data-testid="event-thumb" />
    </>
  );
}

export function EventCard({ e, layout = "card" }: { e: EventCardData; layout?: "card" | "row" }) {
  const time = e.allDay ? "All day" : `${formatTime(e.occurrenceStart)}${e.occurrenceEnd ? ` – ${formatTime(e.occurrenceEnd)}` : ""}`;
  const href = eventHref(e);
  const admission = admissionLabel(e);
  if (layout === "row") {
    const directions = directionsUrl(e);
    // Stretched title link + a separate directions link (no nested anchors).
    return (
      <div className="card card-hover group relative flex items-start gap-3 p-3 sm:gap-4">
        <DateBadge date={e.occurrenceStart} />
        <div className="relative hidden h-16 w-24 shrink-0 overflow-hidden rounded-lg bg-slate-100 sm:block">
          {e.imageUrl ? <EventThumb src={e.imageUrl} sizes="96px" /> : <ImagePlaceholder />}
        </div>
        <div className="min-w-0 flex-1">
          <h3 className="line-clamp-2 font-semibold leading-snug text-navy-900 [overflow-wrap:anywhere] group-hover:text-brand-700" data-testid="event-title">
            <Link href={href} className="after:absolute after:inset-0 after:rounded-[inherit] focus-visible:outline-none">{e.title}</Link>
          </h3>
          <p className="text-sm text-slate-600">{formatDate(e.occurrenceStart, { weekday: "short", month: "short", day: "numeric" })} · {time}</p>
          {(e.locationName || e.city) && <p className="truncate text-sm text-slate-500">{[e.locationName, e.city && placeLabel(e)].filter(Boolean).join(", ")}</p>}
          {(admission || e.organizer || directions) && (
            <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
              {admission && <span className={e.isFree ? "badge-green" : "font-medium text-slate-700"}>{admission}</span>}
              {e.organizer && <span className="truncate">By {e.organizer}</span>}
              {directions && (
                <a href={directions} target="_blank" rel="noopener noreferrer" className="relative z-10 inline-flex min-h-6 items-center gap-1 font-semibold text-brand-700 hover:underline">
                  <Navigation className="h-3 w-3" aria-hidden /> Directions<span className="sr-only"> to {e.title} (opens Google Maps)</span>
                </a>
              )}
            </p>
          )}
        </div>
        {e.isSponsored && <span className="badge-sponsored">Sponsored</span>}
      </div>
    );
  }
  return (
    <Link href={href} className="card card-hover group flex flex-col overflow-hidden">
      <div className="relative aspect-[16/10] overflow-hidden bg-slate-100">
        {e.imageUrl ? <EventThumb src={e.imageUrl} sizes="(min-width:1024px) 33vw, (min-width:640px) 50vw, 100vw" /> : <ImagePlaceholder label={e.title} />}
        {e.isSponsored && <span className="badge-sponsored absolute right-3 top-3">Sponsored</span>}
      </div>
      <div className="flex items-start gap-3 p-4">
        <DateBadge date={e.occurrenceStart} />
        <div className="min-w-0 flex-1">
          <h3 className="line-clamp-2 font-semibold leading-snug text-navy-900 [overflow-wrap:anywhere] group-hover:text-brand-700" data-testid="event-title">{e.title}</h3>
          <p className="mt-0.5 text-sm text-slate-600">{formatDate(e.occurrenceStart, { weekday: "short", month: "short", day: "numeric" })} · {time}</p>
          {(e.locationName || e.city) && <p className="mt-0.5 flex items-center gap-1 truncate text-sm text-slate-500"><MapPin className="h-3.5 w-3.5 shrink-0" />{[e.locationName, e.city && placeLabel(e)].filter(Boolean).join(", ")}</p>}
          {(admission || !!e.recurrence) && (
            <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
              {admission && <span className={e.isFree ? "badge-green" : "font-medium text-slate-700"}>{admission}</span>}
              {!!e.recurrence && <span className="flex items-center gap-1"><Repeat className="h-3 w-3" /> Recurring</span>}
            </p>
          )}
        </div>
      </div>
    </Link>
  );
}
