import "server-only";
import { cache } from "react";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { sendEmail } from "@/lib/email";
import { adminAddress } from "@/lib/sponsorships/email";
import { absoluteUrl } from "@/lib/utils";
import { milesBetween } from "./county";
import { hoursDisplay, nyMoment, openAt, openLabel, type NyMoment } from "./hours";
import type { GuidePromo, GuideRestaurant } from "./picker-core";
import { conditionsList, daysText, promoState, timeText, usableOn, type DiningPromoLike } from "./promos";
import { cuisineLabel, CUISINES, priceLabel, RESTAURANT_TYPES } from "./shared";
import { getDiningSettings, saveDiningSettings, type DiningSettings } from "./settings";

/** Listings that may appear in the guide: published, not deleted, with a dining profile. */
export const restaurantWhere = (extra: Prisma.BusinessWhereInput = {}): Prisma.BusinessWhereInput => ({
  deletedAt: null, status: "PUBLISHED", dining: { isNot: null }, ...extra,
});

/** Dining offers that could be public (verification and day rules are applied in code; see promos.ts). */
export const diningPromoBaseWhere = (now = new Date()): Prisma.PromotionWhereInput => ({
  diningCategory: { not: null }, status: "APPROVED", deletedAt: null,
  OR: [{ endsAt: null }, { endsAt: { gte: new Date(now.getTime() - 36 * 3600_000) } }],
});

const promoSelect = {
  id: true, slug: true, title: true, description: true, diningCategory: true, isFree: true, priceText: true, status: true, deletedAt: true,
  startsAt: true, endsAt: true, recurring: true, daysOfWeek: true, startTime: true, endTime: true, excludedDates: true,
  minAge: true, maxAge: true, adultPurchaseRequired: true, adultPurchaseNote: true, kidsPerAdult: true, serviceRestriction: true,
  terms: true, holidayExclusions: true, sourceUrl: true, lastVerifiedAt: true, verificationMethod: true, verificationStatus: true, reverifyDays: true,
} satisfies Prisma.PromotionSelect;
export type DiningPromoRow = Prisma.PromotionGetPayload<{ select: typeof promoSelect }>;

const restaurantSelect = {
  id: true, slug: true, name: true, tagline: true, address: true, city: true, zip: true, phone: true, website: true, menuUrl: true,
  latitude: true, longitude: true, coverUrl: true, coverFocusX: true, coverFocusY: true, logoUrl: true, googleMapsUrl: true, googlePlaceId: true,
  photos: { where: { isPrimary: true }, select: { url: true, alt: true }, take: 1 },
  dining: true,
  promotions: { where: { diningCategory: { not: null }, status: "APPROVED" as const, deletedAt: null }, select: promoSelect },
} satisfies Prisma.BusinessSelect;
type RestaurantRow = Prisma.BusinessGetPayload<{ select: typeof restaurantSelect }>;
export type LoadedRestaurant = GuideRestaurant & { row: RestaurantRow; promoRows: DiningPromoRow[] };

function toGuide(b: RestaurantRow): LoadedRestaurant {
  const d = b.dining!;
  return {
    id: b.id, name: b.name, city: b.city, lat: b.latitude, lng: b.longitude,
    profile: {
      schedule: d.schedule, hoursVerifiedAt: d.hoursVerifiedAt, operatingStatus: d.operatingStatus, reopensOn: d.reopensOn,
      cuisines: d.cuisines, priceLevel: d.priceLevel, meals: d.meals, pickerEligible: d.pickerEligible, dineIn: d.dineIn, takeout: d.takeout,
      outdoorSeating: d.outdoorSeating, familyFriendly: d.familyFriendly, dateNight: d.dateNight, quickBite: d.quickBite, locallyOwned: d.locallyOwned,
    },
    promos: b.promotions as GuidePromo[],
    row: b, promoRows: b.promotions,
  };
}

let memo: { at: number; data: LoadedRestaurant[] } | null = null;
/** Every guide restaurant with its offers. Cached for 60 seconds per server process (the picker calls this often). */
export async function loadRestaurants(opts: { fresh?: boolean } = {}): Promise<LoadedRestaurant[]> {
  if (!opts.fresh && memo && Date.now() - memo.at < 60_000) return memo.data;
  const rows = await db.business.findMany({ where: restaurantWhere(), select: restaurantSelect, orderBy: { name: "asc" } });
  const data = rows.map(toGuide);
  memo = { at: Date.now(), data };
  return data;
}
export const clearRestaurantCache = () => { memo = null; };
export const getSettingsCached = cache(getDiningSettings);

// ───────────── public DTOs (only what visitors may see) ─────────────

export type PublicOffer = {
  id: string; slug: string; title: string; category: string; description: string | null; isFree: boolean | null; priceText: string | null;
  days: string; time: string; conditions: string[]; lastVerified: string | null; sourceUrl: string | null;
};
export type PublicRestaurant = {
  id: string; slug: string; name: string; city: string | null; address: string | null; zip: string | null;
  phone: string | null; website: string | null; menuUrl: string | null; directionsUrl: string | null; profileUrl: string;
  image: { url: string; alt: string; focus: string } | null; logoUrl: string | null;
  cuisines: string[]; type: string | null; price: string | null; priceSymbol: string | null; summary: string | null; popularItems: string[];
  hoursLabel: string | null; isOpen: boolean | null; week: { days: string; hours: string }[]; special: string[];
  hoursVerified: string | null; distance: number | null; locallyOwned: boolean | null; lat: number | null; lng: number | null;
  features: string[];
  kids: PublicOffer[]; specials: PublicOffer[];
};

export const fmtDay = (d: Date | null | undefined) => (d ? new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "America/New_York" }).format(d) : null);

export function publicOffer(p: DiningPromoRow): PublicOffer {
  return {
    id: p.id, slug: p.slug, title: p.title, category: p.diningCategory ?? "deal", description: p.description, isFree: p.isFree, priceText: p.priceText,
    days: daysText(p), time: timeText(p), conditions: conditionsList(p), lastVerified: fmtDay(p.lastVerifiedAt), sourceUrl: p.sourceUrl,
  };
}

export function directionsUrl(b: { name: string; address: string | null; city: string | null; zip?: string | null; latitude: number | null; longitude: number | null; googlePlaceId?: string | null }) {
  if (b.googlePlaceId) return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(b.name)}&query_place_id=${encodeURIComponent(b.googlePlaceId)}`;
  if (b.address) return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent([b.name, b.address, b.city, "OH", b.zip].filter(Boolean).join(", "))}`;
  if (b.latitude != null && b.longitude != null) return `https://www.google.com/maps/dir/?api=1&destination=${b.latitude},${b.longitude}`;
  return null;
}

export function toPublic(r: LoadedRestaurant, s: DiningSettings, at: NyMoment | null, from?: { lat: number; lng: number } | null, now = new Date()): PublicRestaurant {
  const b = r.row, d = b.dining!;
  const check = at ? openAt(r.profile, at, s.hoursMaxAgeDays, now) : null;
  const hd = hoursDisplay(r.profile, s.hoursMaxAgeDays, now);
  const day = at?.date ?? nyMoment(now).date;
  const offers = r.promoRows.filter((p) => usableOn(p as DiningPromoLike, day, s.reverifyDays, now));
  const img = b.coverUrl ? { url: b.coverUrl, alt: `${b.name}`, focus: `${b.coverFocusX}% ${b.coverFocusY}%` } : b.photos[0] ? { url: b.photos[0].url, alt: b.photos[0].alt || b.name, focus: "50% 50%" } : null;
  const pl = priceLabel(d.priceLevel);
  const features = [
    d.locallyOwned ? "Locally owned" : null, d.familyFriendly ? "Family-friendly" : null, d.dineIn ? "Dine-in" : null, d.takeout ? "Takeout" : null,
    d.delivery ? "Delivery" : null, d.outdoorSeating ? "Outdoor seating" : null, d.dateNight ? "Date night" : null, d.quickBite ? "Quick bite" : null,
  ].filter(Boolean) as string[];
  return {
    id: b.id, slug: b.slug, name: b.name, city: b.city, address: b.address, zip: b.zip, phone: b.phone, website: safeUrl(b.website), menuUrl: safeUrl(b.menuUrl),
    directionsUrl: directionsUrl(b), profileUrl: `/business/${b.slug}/`, image: img, logoUrl: b.logoUrl,
    cuisines: d.cuisines.map(cuisineLabel), type: d.restaurantType ? RESTAURANT_TYPES[d.restaurantType] ?? null : null,
    price: pl?.label ?? null, priceSymbol: pl?.symbol ?? null, summary: d.summary || b.tagline || null, popularItems: d.popularItems,
    hoursLabel: check ? openLabel(check) : null, isOpen: check ? check.open : null, week: hd.fresh ? hd.week : [], special: hd.fresh ? hd.special : [],
    hoursVerified: hd.fresh ? fmtDay(d.hoursVerifiedAt) : null,
    distance: from && b.latitude != null && b.longitude != null ? Math.round(milesBetween(from, { lat: b.latitude, lng: b.longitude }) * 10) / 10 : null,
    locallyOwned: d.locallyOwned, features,
    lat: b.latitude != null ? Math.round(b.latitude * 1e4) / 1e4 : null, lng: b.longitude != null ? Math.round(b.longitude * 1e4) / 1e4 : null,
    kids: offers.filter((p) => p.diningCategory === "kids_eat_free" || p.diningCategory === "kids_discount").map(publicOffer),
    specials: offers.filter((p) => p.diningCategory !== "kids_eat_free" && p.diningCategory !== "kids_discount").map(publicOffer),
  };
}

export function safeUrl(v: string | null | undefined) {
  if (!v) return null;
  try { const u = new URL(v); return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : null; } catch { return null; }
}

/** Cuisine choices: the standard list, then every other cuisine used by a guide restaurant. */
export async function cuisineOptions() {
  const rows = await loadRestaurants();
  const used = new Set(rows.flatMap((r) => r.profile.cuisines));
  const std = new Set(CUISINES.map((c) => c.slug));
  return [...CUISINES, ...[...used].filter((c) => !std.has(c) && c).sort().map((slug) => ({ slug, label: cuisineLabel(slug) }))];
}

/** Communities that have at least one guide restaurant. */
export async function communityOptions() {
  const rows = await loadRestaurants();
  return [...new Set(rows.map((r) => r.city).filter(Boolean) as string[])].sort();
}

// ───────────── offers listing (Kids Eat Free, Deals) ─────────────

export type OfferWithRestaurant = { offer: PublicOffer; restaurant: PublicRestaurant; validDays: string[]; window: { start: string; end: string } | null; isFree: boolean | null };

/**
 * Verified, active offers of the given categories valid on `date` (or on any day when `date` is null), with their
 * restaurants. A restaurant that is permanently/temporarily closed, or closed all day on that date by its verified
 * hours, is left out.
 */
export async function offersFor(cats: string[], date: string | null, now = new Date()) {
  const [rows, s] = await Promise.all([loadRestaurants(), getDiningSettings()]);
  const out: OfferWithRestaurant[] = [];
  for (const r of rows) {
    if (r.profile.operatingStatus === "permanently_closed") continue;
    if (r.profile.operatingStatus === "temporarily_closed" && !(r.profile.reopensOn && date && date >= r.profile.reopensOn)) continue;
    for (const p of r.promoRows) {
      if (!p.diningCategory || !cats.includes(p.diningCategory)) continue;
      const st = promoState(p, s.reverifyDays, now);
      if (st !== "active" && st !== "scheduled") continue;
      if (date) {
        if (!usableOn(p, date, s.reverifyDays, now)) continue;
        if (closedAllDay(r, date, s, now)) continue;
      } else if (st !== "active") continue;
      out.push({ offer: publicOffer(p), restaurant: toPublic(r, s, null, null, now), validDays: p.daysOfWeek, window: p.startTime && p.endTime ? { start: p.startTime, end: p.endTime } : null, isFree: p.isFree });
    }
  }
  return out.sort((a, b) => a.restaurant.name.localeCompare(b.restaurant.name));
}

function closedAllDay(r: LoadedRestaurant, date: string, s: DiningSettings, now: Date) {
  // Verified hours that say "closed" for the whole date (including holiday closures). Unknown hours don't hide an offer.
  for (let m = 0; m < 24 * 60; m += 30) {
    const c = openAt(r.profile, { date, minutes: m }, s.hoursMaxAgeDays, now);
    if (c.open || c.reason === "unknown_hours" || c.reason === "stale_hours") return false;
  }
  return true;
}

// ───────────── maintenance (daily cron) ─────────────

/**
 * - Recurring offers past their re-verification date are marked "needs_reverification" (they already drop out of
 *   public lists by date; this makes them visible in the admin queue).
 * - Optional scheduled refresh: queues an Apify refresh run that WAITS FOR AN ADMIN'S APPROVAL (no paid call here).
 * - Emails the admin address a short summary when something needs attention.
 */
export async function runDiningMaintenance(now = new Date()) {
  const s = await getDiningSettings();
  const recurring = await db.promotion.findMany({
    where: { diningCategory: { not: null }, recurring: true, deletedAt: null, status: "APPROVED", verificationStatus: "verified" },
    select: { id: true, lastVerifiedAt: true, reverifyDays: true },
  });
  const overdue = recurring.filter((p) => !p.lastVerifiedAt || p.lastVerifiedAt.getTime() + (p.reverifyDays ?? s.reverifyDays) * 86400_000 < now.getTime()).map((p) => p.id);
  if (overdue.length) await db.promotion.updateMany({ where: { id: { in: overdue } }, data: { verificationStatus: "needs_reverification" } });

  let refreshQueued = false;
  if (s.refreshSchedule !== "off") {
    const days = s.refreshSchedule === "monthly" ? 30 : 91;
    const last = s.lastRefreshQueuedAt ? new Date(s.lastRefreshQueuedAt) : null;
    if (!last || now.getTime() - last.getTime() >= days * 86400_000) {
      const { createDiscoveryRun } = await import("./import-server");
      await createDiscoveryRun({ mode: "county", communities: [], searchTerms: s.searchTerms, maxPerSearch: 120, label: `Scheduled ${s.refreshSchedule} refresh`, userId: null, method: "refresh" });
      await saveDiningSettings({ lastRefreshQueuedAt: now.toISOString() });
      refreshQueued = true;
    }
  }
  if (overdue.length || refreshQueued) {
    const to = await adminAddress();
    if (to) {
      const lines = [
        overdue.length ? `${overdue.length} recurring dining offer(s) need to be verified again: ${absoluteUrl("/admin/dining/promotions/?state=overdue")}` : null,
        refreshQueued ? `A scheduled restaurant refresh is waiting for your approval (nothing has been charged): ${absoluteUrl("/admin/dining/import/")}` : null,
      ].filter(Boolean);
      await sendEmail(to, "Dining Guide: items need your attention", `${lines.join("\n\n")}\n\nT County Connect`).catch(() => {});
    }
  }
  if (overdue.length) await audit(null, "dining.promotions_overdue", "Promotion", undefined, { count: overdue.length });
  clearRestaurantCache();
  return { overdue: overdue.length, refreshQueued };
}
