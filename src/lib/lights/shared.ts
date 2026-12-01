/**
 * T County Christmas Lights — shared, client-safe logic: categories and labels, the Christmas countdown, the
 * public display shape, tour route optimization and Google / Apple Maps links. No database or secrets here.
 */

import type { LightSchedule } from "./schedule";

export const LIGHTS_PATH = "/lights/";
export const lightHref = (d: { slug: string }) => `/lights/${d.slug}/`;

export const CATEGORIES = ["residential", "neighborhood", "business", "community", "music_show", "drive_through"] as const;
export type LightCategory = (typeof CATEGORIES)[number];
export const CATEGORY_LABEL: Record<LightCategory, string> = {
  residential: "Residential display", neighborhood: "Decorated neighborhood", business: "Business display",
  community: "Community & public display", music_show: "Music & light show", drive_through: "Drive-through display",
};
export const CATEGORY_SHORT: Record<LightCategory, string> = {
  residential: "Residential", neighborhood: "Neighborhood", business: "Business", community: "Community", music_show: "Music show", drive_through: "Drive-through",
};
export const CATEGORY_EMOJI: Record<LightCategory, string> = {
  residential: "🏠", neighborhood: "🏘️", business: "🏪", community: "🎄", music_show: "🎶", drive_through: "🚗",
};

export const ADMISSIONS = ["free", "donation", "paid"] as const;
export type Admission = (typeof ADMISSIONS)[number];
export const ADMISSION_LABEL: Record<Admission, string> = { free: "Free", donation: "Free (donations welcome)", paid: "Paid admission" };

/** How the person submitting relates to the display (private; drives the publishing rules). */
export const RELATIONSHIPS = ["owner", "permission", "nominating", "public_advertised"] as const;
export type Relationship = (typeof RELATIONSHIPS)[number];
export const RELATIONSHIP_LABEL: Record<Relationship | "admin", string> = {
  owner: "I own or run this display", permission: "I have the owner's permission to share it",
  nominating: "I'm nominating someone else's display", public_advertised: "It's publicly advertised (event, business or public listing)", admin: "Added by an admin",
};

export const PERMISSION_STATUSES = ["unverified", "confirmed", "publicly_advertised", "declined"] as const;
export type PermissionStatus = (typeof PERMISSION_STATUSES)[number];
export const PERMISSION_LABEL: Record<PermissionStatus, string> = {
  unverified: "Not verified yet", confirmed: "Owner permission confirmed", publicly_advertised: "Publicly advertised (verified)", declined: "Owner declined",
};

export const STATUSES = ["pending", "published", "rejected", "archived", "hidden"] as const;
export type LightStatus = (typeof STATUSES)[number];
export const STATUS_LABEL: Record<LightStatus, string> = { pending: "Awaiting review", published: "Published", rejected: "Rejected", archived: "Archived (past season)", hidden: "Hidden" };

export const SPONSOR_TIERS = ["presenting", "supporting"] as const;
export const SPONSOR_POSITIONS = ["hero", "below_filters", "list", "footer"] as const;
export type SponsorPosition = (typeof SPONSOR_POSITIONS)[number];
export const SPONSOR_POSITION_LABEL: Record<SponsorPosition, string> = {
  hero: "Top of the page (under the countdown)", below_filters: "Above the displays", list: "Between displays in the list", footer: "Bottom of the page",
};

export const isOneOf = <T extends string>(list: readonly T[], v: unknown): v is T => typeof v === "string" && (list as readonly string[]).includes(v);

/**
 * Private residential displays nominated by someone else stay unpublished until the owner's permission is
 * confirmed (or the display turns out to be publicly advertised). Returns why publishing is blocked, or null.
 */
export function publishBlocker(d: { category: string; relationship: string; permissionStatus: string; latitude: number | null; longitude: number | null }): string | null {
  if (d.permissionStatus === "declined") return "The owner declined: this display can't be published.";
  if (d.category === "residential" && d.relationship === "nominating" && !["confirmed", "publicly_advertised"].includes(d.permissionStatus)) {
    return "This private home was nominated by someone else. Confirm the owner's permission (or that it's publicly advertised) before publishing.";
  }
  if (d.latitude == null || d.longitude == null) return "Place the map pin (or look up the address) before publishing.";
  return null;
}

// ───────────── what the public sees (never private fields) ─────────────

export type PublicDisplay = {
  id: string; slug: string; name: string; category: LightCategory; community: string; address: string;
  lat: number; lng: number; description: string; photos: string[]; hours: string | null;
  startDate: string | null; endDate: string | null; admission: Admission; admissionDetails: string | null;
  radioFrequency: string | null; website: string | null; featured: boolean; loveCount: number;
  /** Structured schedule (null = hours not confirmed); `hours` above is the free-text note. */
  schedule: LightSchedule | null;
  /** Outside Tuscarawas County: `community` is the real town and `state` its state. */
  outsideCounty: boolean;
  state: string | null;
  /** How to show the town: "Dover", or "Canton, OH" outside the county. */
  place: string;
};

/** The Christmas Lights season for navigation links: November 1 through January 10 (Eastern Time). */
export function lightsSeasonActive(now = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", month: "numeric", day: "numeric" }).formatToParts(now).map((x) => [x.type, x.value]));
  const m = Number(p.month), d = Number(p.day);
  return m === 11 || m === 12 || (m === 1 && d <= 10);
}

// ───────────── Christmas countdown ─────────────

/** Christmas morning (midnight, Eastern Time) for the season `now` falls in; after Dec 25 it's next year's. */
export function nextChristmas(now = new Date()): Date {
  const ny = (d: Date) => new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", year: "numeric", month: "numeric", day: "numeric" }).formatToParts(d);
  const parts = Object.fromEntries(ny(now).map((p) => [p.type, p.value]));
  const y = Number(parts.year), m = Number(parts.month), day = Number(parts.day);
  const year = m === 12 && day > 25 ? y + 1 : y;
  // Midnight Eastern = 05:00 UTC (EST, which applies in December).
  return new Date(Date.UTC(year, 11, 25, 5, 0, 0));
}

export function isChristmasDay(now = new Date()) {
  const s = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", month: "numeric", day: "numeric" }).format(now);
  return s === "12/25";
}

export function countdownParts(now: Date, target: Date) {
  const ms = Math.max(0, target.getTime() - now.getTime());
  return { days: Math.floor(ms / 86_400_000), hours: Math.floor(ms / 3_600_000) % 24, minutes: Math.floor(ms / 60_000) % 60, seconds: Math.floor(ms / 1000) % 60, done: ms === 0 };
}

/** The Christmas season a date belongs to: Nov–Dec → that year; Jan → the previous year. */
export function seasonFor(now = new Date()) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", year: "numeric", month: "numeric" }).formatToParts(now).map((p) => [p.type, p.value]));
  return Number(parts.month) <= 6 ? Number(parts.year) - 1 : Number(parts.year);
}

// ───────────── tours ─────────────

export type LatLng = { lat: number; lng: number };

export function distanceKm(a: LatLng, b: LatLng) {
  const R = 6371, rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad, dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

export const routeLengthKm = (stops: LatLng[], start?: LatLng | null) => {
  let total = 0;
  let prev = start ?? stops[0];
  for (const s of stops) { total += distanceKm(prev, s); prev = s; }
  return total;
};

/**
 * Shortest-looking driving order (straight-line distances): nearest-neighbor, then 2-opt improvement. Runs on
 * the device, free. With `start` (the visitor's location) the tour begins nearest to it; otherwise the first stop
 * stays first.
 */
export function optimizeRoute<T extends LatLng>(stops: T[], start?: LatLng | null): T[] {
  if (stops.length < 3 && !start) return [...stops];
  const rest = [...stops];
  const order: T[] = [];
  let cur: LatLng;
  if (start) cur = start;
  else { cur = rest.shift()!; order.push(cur as T); }
  while (rest.length) {
    let best = 0;
    for (let i = 1; i < rest.length; i++) if (distanceKm(cur, rest[i]) < distanceKm(cur, rest[best])) best = i;
    cur = rest.splice(best, 1)[0];
    order.push(cur as T);
  }
  // 2-opt: reverse segments while that shortens the route (first stop fixed when there's no start point).
  const from = start ? 0 : 1;
  let improved = true, guard = 0;
  while (improved && guard++ < 200) {
    improved = false;
    for (let i = from; i < order.length - 1; i++) {
      for (let k = i + 1; k < order.length; k++) {
        const next = [...order.slice(0, i), ...order.slice(i, k + 1).reverse(), ...order.slice(k + 1)];
        if (routeLengthKm(next, start) + 1e-9 < routeLengthKm(order, start)) { order.splice(0, order.length, ...next); improved = true; }
      }
    }
  }
  return order;
}

const ll = (p: LatLng) => `${p.lat.toFixed(6)},${p.lng.toFixed(6)}`;

/** Google Maps allows up to 9 stops between start and end in one link; longer tours are split into legs. */
export const GOOGLE_MAX_WAYPOINTS = 9;

/**
 * Google Maps driving links for the tour (Maps URLs API: no key, free). Without a start point the route starts
 * from the visitor's current location. Tours longer than one link allows are split into consecutive legs.
 */
export function googleTourLinks(stops: LatLng[], start?: LatLng | null): string[] {
  if (!stops.length) return [];
  const links: string[] = [];
  let origin: LatLng | null = start ?? null;
  let i = 0;
  while (i < stops.length) {
    const leg = stops.slice(i, i + GOOGLE_MAX_WAYPOINTS + 1);
    const dest = leg[leg.length - 1];
    const way = leg.slice(0, -1);
    const q = new URLSearchParams({ api: "1", destination: ll(dest), travelmode: "driving" });
    if (origin) q.set("origin", ll(origin));
    if (way.length) q.set("waypoints", way.map(ll).join("|"));
    links.push(`https://www.google.com/maps/dir/?${q.toString().replace(/%2C/g, ",").replace(/%7C/g, "|")}`);
    origin = dest;
    i += leg.length;
  }
  return links;
}

/**
 * Apple Maps directions link with stops (Apple Maps URL "directions" format with waypoints; recent iOS/macOS).
 * Older devices open directions to the last stop, so the tour panel also lists a link per stop.
 */
export function appleTourLink(stops: LatLng[], start?: LatLng | null): string | null {
  if (!stops.length) return null;
  const q = new URLSearchParams();
  if (start) q.set("source", ll(start));
  for (const w of stops.slice(0, -1)) q.append("waypoint", ll(w));
  q.set("destination", ll(stops[stops.length - 1]));
  q.set("mode", "driving");
  return `https://maps.apple.com/directions?${q.toString().replace(/%2C/g, ",")}`;
}

export const googleDirections = (d: { lat: number; lng: number }) => `https://www.google.com/maps/dir/?api=1&destination=${ll(d)}&travelmode=driving`;
export const appleDirections = (d: { lat: number; lng: number; name?: string }) => `https://maps.apple.com/?daddr=${ll(d)}&dirflg=d${d.name ? `&q=${encodeURIComponent(d.name)}` : ""}`;

/** Shared tour link: /lights/?tour=slug1,slug2 */
export const tourShareUrl = (base: string, slugs: string[]) => `${base.replace(/\/$/, "")}/lights/?tour=${slugs.map(encodeURIComponent).join(",")}`;

export const LOCAL_TOUR_KEY = "tct_lights_tour_v1";
export const LOCAL_DEVICE_KEY = "tct_lights_device_v1";
export const LOCAL_LOVED_KEY = "tct_lights_loved_v1";

export const SAFETY_REMINDER = "Please respect private property: view residential displays from public roads, don't block driveways or traffic, keep moving on busy streets, and follow any posted hours or directions from the hosts.";

export function formatDateRange(start: string | null, end: string | null) {
  const f = (s: string) => new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(s));
  if (start && end) return `${f(start)} – ${f(end)}`;
  if (start) return `From ${f(start)}`;
  if (end) return `Through ${f(end)}`;
  return null;
}
