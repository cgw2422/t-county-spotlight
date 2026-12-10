"use client";
import Link from "next/link";
import { Clock, ExternalLink, MapPin, Navigation, Phone, UtensilsCrossed } from "lucide-react";
import { sendTrack } from "@/components/public/track";
import type { PublicOffer, PublicRestaurant } from "@/lib/dining/server";
import { cn } from "@/lib/utils";

type Click = "menu" | "directions" | "phone" | "website" | "profile" | "share";
export const trackDiningClick = (businessId: string, click: Click) => sendTrack({ type: "dining_click", businessId, targetType: "DINING", targetId: click });

/**
 * Action buttons. Each appears only when its data is present and valid (a phone number, an http(s) link, a map
 * location); nothing is guessed.
 */
export function RestaurantActions({ r, size = "md" }: { r: PublicRestaurant; size?: "md" | "sm" }) {
  const cls = size === "sm" ? "btn-secondary btn-sm" : "btn-secondary";
  const tel = r.phone ? r.phone.replace(/[^\d+]/g, "") : "";
  return (
    <div className="flex flex-wrap gap-2" data-testid="restaurant-actions">
      {r.menuUrl && <a className={cls} href={r.menuUrl} target="_blank" rel="noopener noreferrer nofollow" onClick={() => trackDiningClick(r.id, "menu")}><UtensilsCrossed className="h-4 w-4" aria-hidden /> Menu</a>}
      {r.directionsUrl && <a className={cls} href={r.directionsUrl} target="_blank" rel="noopener noreferrer" onClick={() => trackDiningClick(r.id, "directions")}><Navigation className="h-4 w-4" aria-hidden /> Directions</a>}
      {tel.length >= 10 && <a className={cls} href={`tel:${tel}`} onClick={() => trackDiningClick(r.id, "phone")}><Phone className="h-4 w-4" aria-hidden /> Call</a>}
      {r.website && <a className={cls} href={r.website} target="_blank" rel="noopener noreferrer nofollow" onClick={() => trackDiningClick(r.id, "website")}><ExternalLink className="h-4 w-4" aria-hidden /> Website</a>}
      <Link className={cls} href={r.profileUrl} onClick={() => trackDiningClick(r.id, "profile")}>View profile</Link>
    </div>
  );
}

export function OpenBadge({ r }: { r: PublicRestaurant }) {
  if (r.isOpen === null || !r.hoursLabel) return null;
  return <span className={r.isOpen ? "badge-green" : "badge-gray"}><Clock className="h-3 w-3" aria-hidden /> {r.hoursLabel}</span>;
}

export function OfferChips({ offers }: { offers: PublicOffer[] }) {
  if (!offers.length) return null;
  return (
    <ul className="flex flex-wrap gap-1.5" role="list">
      {offers.slice(0, 3).map((o) => (
        <li key={o.id} className={o.category === "kids_eat_free" ? "badge-orange" : "badge-blue"}>{o.title}</li>
      ))}
    </ul>
  );
}

/** Compact restaurant card used by Explore and the hub. */
export function RestaurantCard({ r, className }: { r: PublicRestaurant; className?: string }) {
  return (
    <article className={cn("card flex flex-col overflow-hidden", className)} data-testid="restaurant-card">
      {r.image ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={r.image.url} alt={r.image.alt} loading="lazy" className="h-36 w-full object-cover" style={{ objectPosition: r.image.focus }} />
      ) : (
        <div className="flex h-24 items-center justify-center bg-cream text-4xl" aria-hidden>🍽️</div>
      )}
      <div className="flex flex-1 flex-col gap-2 p-4">
        <h3 className="font-display text-lg font-bold leading-snug text-navy-900">
          <Link href={r.profileUrl} className="hover:underline" onClick={() => trackDiningClick(r.id, "profile")}>{r.name}</Link>
        </h3>
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-slate-600">
          {r.city && <span className="inline-flex items-center gap-1"><MapPin className="h-3.5 w-3.5" aria-hidden />{r.city}</span>}
          {r.distance != null && <span>· {r.distance} mi</span>}
          {r.priceSymbol && <span aria-label={r.price ?? undefined}>· {r.priceSymbol}</span>}
        </p>
        {!!r.cuisines.length && <p className="text-sm font-medium text-hillside-700">{r.cuisines.join(" · ")}</p>}
        <div className="flex flex-wrap gap-1.5">
          <OpenBadge r={r} />
          {r.locallyOwned && <span className="badge-green">Locally owned</span>}
        </div>
        <OfferChips offers={[...r.kids, ...r.specials]} />
        {r.summary && <p className="line-clamp-2 text-sm text-slate-600">{r.summary}</p>}
      </div>
    </article>
  );
}
