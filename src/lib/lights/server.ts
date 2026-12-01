import "server-only";
import crypto from "node:crypto";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { slugify } from "@/lib/utils";
import { CATEGORIES, isOneOf, seasonFor, type PublicDisplay } from "./shared";
import { placeLabel, stateName } from "@/lib/outside-county";

export const LIGHTS_INTRO = "Find the brightest Christmas light displays in Tuscarawas County and surrounding areas: homes, neighborhoods, businesses, drive-throughs and music shows. Plan a tour, save your favorites and vote for the best.";
const LEGACY_LIGHTS_INTRO = "Find the brightest Christmas light displays across Tuscarawas County: homes, neighborhoods, businesses, drive-throughs and music shows. Plan a tour, save your favorites and vote for the best.";
import { parseSchedule } from "./schedule";

// ───────────── settings (Setting "lightsGuide") ─────────────

export type LightsSettings = {
  /** The Christmas season (year) the guide currently lists. */
  season: number;
  /** Shown in the page header. */
  title: string;
  intro: string;
  /** Accept new submissions on /lights/submit/. */
  submissionsOpen: boolean;
};
const KEY = "lightsGuide";
export const defaultLightsSettings = (): LightsSettings => ({
  season: seasonFor(),
  title: "T County Christmas Lights",
  intro: LIGHTS_INTRO,
  submissionsOpen: true,
});

export async function getLightsSettings(): Promise<LightsSettings> {
  const row = await db.setting.findUnique({ where: { key: KEY } });
  const v = (row?.value ?? {}) as Partial<LightsSettings>;
  const d = defaultLightsSettings();
  return {
    season: Number.isInteger(v.season) && v.season! > 2000 && v.season! < 2200 ? v.season! : d.season,
    title: typeof v.title === "string" && v.title.trim() ? v.title : d.title,
    // The original default intro (saved with older settings) becomes the current default.
    intro: typeof v.intro === "string" && v.intro !== LEGACY_LIGHTS_INTRO ? v.intro : d.intro,
    submissionsOpen: typeof v.submissionsOpen === "boolean" ? v.submissionsOpen : d.submissionsOpen,
  };
}

export async function saveLightsSettings(patch: Partial<LightsSettings>) {
  const next = { ...(await getLightsSettings()), ...patch };
  await db.setting.upsert({ where: { key: KEY }, create: { key: KEY, value: next as Prisma.InputJsonValue }, update: { value: next as Prisma.InputJsonValue } });
  return next;
}

// ───────────── public queries (only published displays of the current season; never private fields) ─────────────

export const publicDisplayWhere = (season: number, extra: Prisma.LightDisplayWhereInput = {}): Prisma.LightDisplayWhereInput => ({
  status: "published", season, latitude: { not: null }, longitude: { not: null }, ...extra,
});

const publicSelect = {
  id: true, slug: true, name: true, category: true, community: true, outsideCounty: true, state: true, address: true, latitude: true, longitude: true, description: true, photos: true,
  hours: true, schedule: true, startDate: true, endDate: true, admission: true, admissionDetails: true, radioFrequency: true, website: true, featured: true, loveCount: true,
} satisfies Prisma.LightDisplaySelect;

type PublicRow = Prisma.LightDisplayGetPayload<{ select: typeof publicSelect }>;
export function toPublicDisplay(d: PublicRow): PublicDisplay {
  return {
    id: d.id, slug: d.slug, name: d.name, category: isOneOf(CATEGORIES, d.category) ? d.category : "community", community: d.community, address: d.address,
    lat: d.latitude!, lng: d.longitude!, description: d.description, photos: d.photos, hours: d.hours, startDate: d.startDate?.toISOString() ?? null,
    endDate: d.endDate?.toISOString() ?? null, admission: d.admission === "paid" || d.admission === "donation" ? d.admission : "free",
    admissionDetails: d.admissionDetails, radioFrequency: d.radioFrequency, website: d.website, featured: d.featured, loveCount: d.loveCount,
    schedule: parseSchedule(d.schedule),
    outsideCounty: d.outsideCounty, state: d.state, place: placeLabel(d),
  };
}

export async function publicDisplays(season: number) {
  const rows = await db.lightDisplay.findMany({ where: publicDisplayWhere(season), select: publicSelect, orderBy: [{ featured: "desc" }, { loveCount: "desc" }, { name: "asc" }] });
  return rows.map(toPublicDisplay);
}

export async function publicDisplayBySlug(slug: string, season: number) {
  const row = await db.lightDisplay.findFirst({ where: publicDisplayWhere(season, { slug }), select: publicSelect });
  return row ? toPublicDisplay(row) : null;
}

// ───────────── slugs ─────────────

export async function uniqueLightSlug(name: string, community: string, exceptId?: string) {
  const root = slugify(`${name} ${community}`).slice(0, 70).replace(/-+$/, "") || "display";
  const taken = async (s: string) => !!(await db.lightDisplay.findFirst({ where: { slug: s, ...(exceptId ? { NOT: { id: exceptId } } : {}) }, select: { id: true } }));
  if (!(await taken(root))) return root;
  for (let i = 2; i < 50; i++) if (!(await taken(`${root}-${i}`))) return `${root}-${i}`;
  return `${root}-${crypto.randomBytes(3).toString("hex")}`;
}

// ───────────── address lookup (free: OpenStreetMap Nominatim, used only when an admin saves or asks) ─────────────

/**
 * Looks up map coordinates for an address with OpenStreetMap's Nominatim (no key, no cost; at most one request
 * per save, identified by our app name, as its usage policy asks). Limited to Ohio. Returns null when not found;
 * the admin can always place the pin by hand. GEOCODER_URL overrides the service (tests).
 */
/**
 * Address → map pin. Tuscarawas County displays are looked up in Ohio (results outside Ohio are ignored); displays
 * outside the county are looked up in their own state with no distance limit.
 */
export async function geocodeAddress(address: string, community: string, state?: string | null): Promise<{ lat: number; lng: number } | null> {
  const base = process.env.GEOCODER_URL || "https://nominatim.openstreetmap.org/search";
  const outside = !!state;
  const q = new URLSearchParams({ q: `${address}, ${community}, ${outside ? stateName(state) : "Ohio"}`, format: "jsonv2", limit: "1", countrycodes: "us" });
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 10_000);
    const res = await fetch(`${base}?${q}`, { signal: ctrl.signal, headers: { "User-Agent": "TCountyConnect-ChristmasLights/1.0 (+https://tcountyconnect.com)", Accept: "application/json" } }).finally(() => clearTimeout(t));
    if (!res.ok) return null;
    const rows = (await res.json()) as { lat?: string; lon?: string }[];
    const r = rows?.[0];
    const lat = Number(r?.lat), lng = Number(r?.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
    // Sanity: Ohio's bounding box for county displays; anywhere in the US (incl. Alaska and Hawaii) otherwise.
    if (!outside && (lat < 38.3 || lat > 42.4 || lng < -84.9 || lng > -80.5)) return null;
    if (outside && (lat < 18 || lat > 72 || lng < -180 || lng > -65)) return null;
    return { lat, lng };
  } catch {
    return null;
  }
}

// ───────────── loves ─────────────

const deviceSecret = () => process.env.AUTH_SECRET || "lights";
export const voterKeyFor = (userId: string | null, deviceId: string | null) =>
  userId ? `u:${userId}` : deviceId ? `d:${crypto.createHmac("sha256", deviceSecret()).update(deviceId).digest("hex").slice(0, 40)}` : null;

/** Love or un-love a published display (one per member or device). Returns the new state and count. */
export async function toggleLove(displayId: string, voterKey: string, userId: string | null, love: boolean) {
  const settings = await getLightsSettings();
  const d = await db.lightDisplay.findFirst({ where: publicDisplayWhere(settings.season, { id: displayId }), select: { id: true } });
  if (!d) return null;
  const existing = await db.lightLove.findUnique({ where: { displayId_voterKey: { displayId, voterKey } }, select: { id: true } });
  if (love && !existing) {
    try {
      await db.$transaction([db.lightLove.create({ data: { displayId, voterKey, userId } }), db.lightDisplay.update({ where: { id: displayId }, data: { loveCount: { increment: 1 } } })]);
    } catch (e) { if ((e as { code?: string }).code !== "P2002") throw e; }
  } else if (!love && existing) {
    await db.$transaction([db.lightLove.delete({ where: { id: existing.id } }), db.lightDisplay.update({ where: { id: displayId }, data: { loveCount: { decrement: 1 } } })]);
  }
  const row = await db.lightDisplay.findUniqueOrThrow({ where: { id: displayId }, select: { loveCount: true } });
  return { loved: love, count: Math.max(0, row.loveCount) };
}

/** Recomputes cached love counts from rows (heals drift). */
export async function reconcileLoveCounts() {
  const counts = await db.lightLove.groupBy({ by: ["displayId"], _count: { _all: true } });
  const map = new Map(counts.map((c) => [c.displayId, c._count._all]));
  const rows = await db.lightDisplay.findMany({ select: { id: true, loveCount: true } });
  let fixed = 0;
  for (const r of rows) {
    const n = map.get(r.id) ?? 0;
    if (n !== r.loveCount) { await db.lightDisplay.update({ where: { id: r.id }, data: { loveCount: n } }); fixed++; }
  }
  return fixed;
}

// ───────────── seasons ─────────────

/** Moves every published display from earlier seasons to the archive (kept, not shown). */
export async function archivePastSeasons(currentSeason: number) {
  const r = await db.lightDisplay.updateMany({ where: { season: { lt: currentSeason }, status: { in: ["published", "pending"] } }, data: { status: "archived", featured: false } });
  return r.count;
}

/**
 * Brings archived displays into a new season for review: they return as "awaiting review" so an admin can verify
 * each is running again before it's published. Loves restart each season.
 */
export async function reactivateForSeason(ids: string[], season: number) {
  const rows = await db.lightDisplay.findMany({ where: { id: { in: ids }, status: { in: ["archived", "rejected", "hidden"] } }, select: { id: true } });
  if (!rows.length) return 0;
  await db.$transaction([
    db.lightLove.deleteMany({ where: { displayId: { in: rows.map((r) => r.id) } } }),
    db.lightDisplay.updateMany({ where: { id: { in: rows.map((r) => r.id) } }, data: { season, status: "pending", loveCount: 0, featured: false, startDate: null, endDate: null } }),
  ]);
  return rows.length;
}
