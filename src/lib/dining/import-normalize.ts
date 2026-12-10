/**
 * Dining import: turns raw provider records (Apify "compass/crawler-google-places" results, or CSV/JSON rows in the
 * documented format) into one normalized restaurant record, and matches it against existing businesses.
 * Pure functions (no DB) so they are unit-tested. Nothing here invents data: a value the source didn't give stays
 * null, and hours that can't be read exactly are left "unknown" for that day.
 */
import { EDIT_ORDER, type DayHours, type DayKey, type LightSchedule } from "@/lib/lights/schedule";
import { slugify } from "@/lib/utils";
import { countyCheck, type CountyCheck } from "./county";
import { cuisineSlug } from "./shared";

export type NormalizedRestaurant = {
  name: string;
  address: string | null;
  city: string | null;
  state: string | null;
  zip: string | null;
  lat: number | null;
  lng: number | null;
  phone: string | null;
  website: string | null;
  menuUrl: string | null;
  googlePlaceId: string | null;
  googleMapsUrl: string | null;
  cuisines: string[];
  restaurantType: string | null;
  priceLevel: number | null;
  meals: string[];
  dineIn: boolean | null;
  takeout: boolean | null;
  delivery: boolean | null;
  outdoorSeating: boolean | null;
  familyFriendly: boolean | null;
  locallyOwned: boolean | null;
  description: string | null;
  popularItems: string[];
  schedule: LightSchedule | null;
  operatingStatus: "operational" | "temporarily_closed" | "permanently_closed" | "unknown";
  rating: number | null;
  reviewCount: number | null;
  categories: string[];
  countyCheck: CountyCheck;
  source: { label: string; url: string | null; at: string };
};

// ───────────── small normalizers (shared with the OSM business import's rules) ─────────────

export const normName = (s: string) =>
  s.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/&/g, " and ").replace(/['’`]/g, "")
    .replace(/\b(the|inc|llc|ltd|co|corp|company|incorporated|restaurant)\b\.?/g, " ").replace(/[^a-z0-9]+/g, " ").trim();
export const normPhone = (s?: string | null) => {
  const d = (s || "").replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "");
  return d.length === 10 ? d : "";
};
export const fmtPhone = (s?: string | null) => { const d = normPhone(s); return d ? `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}` : null; };
export const normAddr = (s?: string | null) =>
  (s || "").toLowerCase().split(",")[0].replace(/\b(street)\b/g, "st").replace(/\b(avenue)\b/g, "ave").replace(/\b(road)\b/g, "rd")
    .replace(/\b(drive)\b/g, "dr").replace(/\b(boulevard)\b/g, "blvd").replace(/\b(north)\b/g, "n").replace(/\b(south)\b/g, "s")
    .replace(/\b(east)\b/g, "e").replace(/\b(west)\b/g, "w").replace(/[^a-z0-9]+/g, " ").trim();
export function httpUrl(v: unknown): string | null {
  if (typeof v !== "string" || !v.trim()) return null;
  let s = v.trim();
  if (!/^https?:\/\//i.test(s)) s = `https://${s}`;
  try { const u = new URL(s); return u.protocol === "http:" || u.protocol === "https:" ? u.toString() : null; } catch { return null; }
}
const str = (v: unknown, max = 300) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);
const num = (v: unknown) => { const n = typeof v === "number" ? v : typeof v === "string" && v.trim() ? Number(v) : NaN; return Number.isFinite(n) ? n : null; };
const bool = (v: unknown): boolean | null => {
  if (typeof v === "boolean") return v;
  if (typeof v === "string") { if (/^(y|yes|true|1)$/i.test(v.trim())) return true; if (/^(n|no|false|0)$/i.test(v.trim())) return false; }
  return null;
};
const list = (v: unknown): string[] => (Array.isArray(v) ? v : typeof v === "string" ? v.split(/[|;]/) : []).map((x) => String(x).trim()).filter(Boolean);

// ───────────── hours text → schedule ─────────────

const DAY_FROM_NAME: Record<string, DayKey> = { monday: "Mon", tuesday: "Tue", wednesday: "Wed", thursday: "Thu", friday: "Fri", saturday: "Sat", sunday: "Sun", mon: "Mon", tue: "Tue", wed: "Wed", thu: "Thu", fri: "Fri", sat: "Sat", sun: "Sun" };

function clock(t: string, fallbackAp: string | null): string | null {
  const m = /^(\d{1,2})(?::(\d{2}))?\s*(am|pm|a\.m\.|p\.m\.)?$/i.exec(t.trim());
  if (!m) return null;
  let h = Number(m[1]);
  const min = Number(m[2] ?? 0);
  const ap = (m[3] ?? fallbackAp ?? "").toLowerCase().replace(/\./g, "");
  if (!ap) return null; // never guess AM/PM
  if (h < 1 || h > 12 || min > 59) return null;
  if (ap === "am" && h === 12) h = 0;
  if (ap === "pm" && h !== 12) h += 12;
  return `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}`;
}

/** "11 AM to 2 PM, 5 to 9 PM" / "Closed" / "Open 24 hours" → day status + periods. Null when it can't be read exactly. */
export function parseHoursText(text: string): Pick<DayHours, "status" | "periods"> | null {
  const t = text.replace(/ | | /g, " ").replace(/[–—]/g, "-").trim();
  if (!t) return null;
  if (/^closed$/i.test(t)) return { status: "closed", periods: [] };
  if (/^open 24 hours$/i.test(t)) return { status: "open", periods: [{ open: "00:00", close: "23:59" }] };
  const periods = [];
  for (const part of t.split(/,|;/)) {
    const m = /^(.+?)\s*(?:to|-)\s*(.+)$/i.exec(part.trim());
    if (!m) return null;
    const apEnd = /(am|pm|a\.m\.|p\.m\.)\s*$/i.exec(m[2])?.[1] ?? null;
    const close = clock(m[2], null);
    const open = clock(m[1], apEnd);
    if (!open || !close || open === close) return null;
    periods.push({ open, close });
  }
  return periods.length ? { status: "open", periods: periods.slice(0, 4) } : null;
}

/** Apify openingHours: [{ day: "Monday", hours: "11 AM to 9 PM" }]. Unreadable days stay unknown. */
export function scheduleFromOpeningHours(raw: unknown): LightSchedule | null {
  if (!Array.isArray(raw) || !raw.length) return null;
  const byDay = new Map<DayKey, Pick<DayHours, "status" | "periods">>();
  for (const r of raw) {
    const o = r as Record<string, unknown>;
    const day = DAY_FROM_NAME[String(o?.day ?? "").trim().toLowerCase()];
    const parsed = day && typeof o.hours === "string" ? parseHoursText(o.hours) : null;
    if (day && parsed) byDay.set(day, parsed);
  }
  if (!byDay.size) return null;
  return { version: 1, days: EDIT_ORDER.map((day) => ({ day, ...(byDay.get(day) ?? { status: "unknown" as const, periods: [] }) })), special: [], weatherDependent: false };
}

/** CSV/JSON "hours" column: "Mon 11:00-21:00; Tue closed; Fri 11:00-14:00,17:00-23:00" (24-hour clock). */
export function scheduleFromCompact(raw: unknown): LightSchedule | null {
  if (typeof raw !== "string" || !raw.trim()) return null;
  const byDay = new Map<DayKey, Pick<DayHours, "status" | "periods">>();
  for (const seg of raw.split(";")) {
    const m = /^\s*([A-Za-z]{3,9})\s+(.+)$/.exec(seg);
    const day = m ? DAY_FROM_NAME[m[1].toLowerCase()] : undefined;
    if (!m || !day) continue;
    if (/^closed$/i.test(m[2].trim())) { byDay.set(day, { status: "closed", periods: [] }); continue; }
    const periods = m[2].split(",").map((p) => /^\s*(\d{1,2}:\d{2})\s*-\s*(\d{1,2}:\d{2})\s*$/.exec(p)).filter(Boolean).map((x) => ({ open: x![1].padStart(5, "0"), close: x![2].padStart(5, "0") }));
    if (periods.length) byDay.set(day, { status: "open", periods });
  }
  if (!byDay.size) return null;
  return { version: 1, days: EDIT_ORDER.map((day) => ({ day, ...(byDay.get(day) ?? { status: "unknown" as const, periods: [] }) })), special: [], weatherDependent: false };
}

// ───────────── categories → cuisines / type ─────────────

const CATEGORY_MAP: [RegExp, { cuisine?: string[]; type?: string; meals?: string[] }][] = [
  [/pizza/i, { cuisine: ["pizza"], type: "pizzeria" }],
  [/hamburger|burger/i, { cuisine: ["burgers"] }],
  [/mexican|taco|tex-mex/i, { cuisine: ["mexican"] }],
  [/italian/i, { cuisine: ["italian"] }],
  [/chinese/i, { cuisine: ["chinese"] }],
  [/japanese|sushi|ramen/i, { cuisine: ["japanese"] }],
  [/thai/i, { cuisine: ["thai"] }],
  [/vietnamese|pho/i, { cuisine: ["vietnamese"] }],
  [/asian/i, { cuisine: ["asian"] }],
  [/barbecue|bbq|smokehouse/i, { cuisine: ["bbq"] }],
  [/steak/i, { cuisine: ["steakhouse"], type: "sit_down" }],
  [/seafood|fish/i, { cuisine: ["seafood"] }],
  [/sandwich|sub shop|deli/i, { cuisine: ["sandwiches"] }],
  [/coffee|espresso|cafe|café/i, { cuisine: ["coffee"], type: "cafe" }],
  [/bakery|pastry/i, { cuisine: ["bakery"], type: "bakery" }],
  [/donut|doughnut/i, { cuisine: ["donuts"], type: "bakery" }],
  [/ice cream|frozen yogurt|custard|dessert/i, { cuisine: ["ice-cream"], type: "dessert", meals: ["dessert"] }],
  [/amish|pennsylvania dutch|homestyle|home cooking|comfort food/i, { cuisine: ["amish-homestyle"] }],
  [/breakfast/i, { cuisine: ["american"], meals: ["breakfast"] }],
  [/brunch/i, { meals: ["brunch"] }],
  [/diner/i, { cuisine: ["american"], type: "diner" }],
  [/fast food/i, { cuisine: ["american"], type: "fast_food" }],
  [/wing/i, { cuisine: ["wings"] }],
  [/chicken/i, { cuisine: ["chicken"] }],
  [/bar & grill|bar and grill|grill/i, { cuisine: ["american"], type: "bar_grill" }],
  [/buffet/i, { type: "buffet" }],
  [/family restaurant|american/i, { cuisine: ["american"] }],
  [/greek|mediterranean|middle eastern|lebanese/i, { cuisine: ["mediterranean"] }],
  [/indian/i, { cuisine: ["indian"] }],
];
/** Places Google lists that are not restaurants (staged with a flag; staff decide). */
export const NON_RESTAURANT = /gas station|convenience store|grocery|supermarket|liquor|gift shop|hotel|motel|caterer|food bank|vending|wholesale|butcher|market$|bar$|pub$|tavern|night ?club|brewery|winery|distillery/i;

export function mapCategories(categories: string[]) {
  const cuisines = new Set<string>(), meals = new Set<string>();
  let type: string | null = null;
  for (const c of categories) {
    let hit = false;
    for (const [re, v] of CATEGORY_MAP) {
      if (!re.test(c)) continue;
      hit = true;
      v.cuisine?.forEach((x) => cuisines.add(x));
      v.meals?.forEach((x) => meals.add(x));
      if (v.type && !type) type = v.type;
    }
    // Any other "<Cuisine> restaurant" becomes its own cuisine (listed automatically in the picker)
    const m = /^(.+?) restaurant$/i.exec(c.trim());
    if (!hit && m && !/^(family|fine dining|fast food|takeout|lunch|dinner|breakfast|brunch)$/i.test(m[1])) cuisines.add(cuisineSlug(m[1]));
  }
  return { cuisines: [...cuisines].slice(0, 6), meals: [...meals], type };
}

export function priceLevelFrom(v: unknown): number | null {
  if (typeof v === "number" && v >= 1) return Math.min(3, Math.round(v));
  if (typeof v !== "string" || !v.trim()) return null;
  const s = v.trim();
  if (/^\$+$/.test(s)) return Math.min(3, s.length);
  const m = /\$\s*(\d+)/.exec(s);
  if (!m) return null;
  const low = Number(m[1]);
  return low < 15 ? 1 : low < 30 ? 2 : 3;
}

/** Reads yes/no options from Apify's additionalInfo: { "Service options": [{ "Dine-in": true }, …], … }. */
function infoFlag(info: unknown, re: RegExp): boolean | null {
  if (!info || typeof info !== "object") return null;
  for (const group of Object.values(info as Record<string, unknown>)) {
    if (!Array.isArray(group)) continue;
    for (const entry of group) {
      if (!entry || typeof entry !== "object") continue;
      for (const [k, v] of Object.entries(entry as Record<string, unknown>)) if (re.test(k) && typeof v === "boolean") return v;
    }
  }
  return null;
}
function infoMeals(info: unknown): string[] {
  const out: string[] = [];
  for (const [re, meal] of [[/^breakfast$/i, "breakfast"], [/^brunch$/i, "brunch"], [/^lunch$/i, "lunch"], [/^dinner$/i, "dinner"], [/^dessert$/i, "dessert"]] as const) if (infoFlag(info, re) === true) out.push(meal);
  return out;
}

const KNOWN_CHAINS = /^(mcdonald'?s|burger king|wendy'?s|taco bell|kfc|subway|pizza hut|domino'?s|papa john'?s|arby'?s|dairy queen|sonic|tim hortons|starbucks|dunkin'?|bob evans|applebee'?s|cracker barrel|chipotle|panera|little caesars|marco'?s pizza|hungry howie'?s|east of chicago|donatos|long john silver'?s|skyline chili|gold star chili|wendys|eat'?n park|denny'?s|ihop|olive garden|texas roadhouse|buffalo wild wings|chick-fil-a|popeyes|culver'?s|jersey mike'?s|jimmy john'?s|firehouse subs|white castle|rally'?s|checkers|hardee'?s|steak 'n shake|golden corral|red lobster|outback|longhorn|ruby tuesday|perkins|waffle house|panda express|qdoba|five guys|raising cane'?s|cold stone|baskin|rita'?s|the original pancake house|max & erma'?s|tumbleweed|el campesino)\b/i;
export const looksLikeChain = (name: string) => KNOWN_CHAINS.test(name.trim());

// ───────────── providers → normalized ─────────────

/** One Apify compass/crawler-google-places result. */
export function fromApify(item: Record<string, unknown>, scrapedAt = new Date()): NormalizedRestaurant | null {
  const name = str(item.title, 200);
  if (!name) return null;
  const loc = (item.location ?? {}) as Record<string, unknown>;
  const lat = num(loc.lat), lng = num(loc.lng);
  const categories = [...list(item.categories), ...(str(item.categoryName) ? [String(item.categoryName)] : [])].filter((v, i, a) => a.indexOf(v) === i);
  const mapped = mapCategories(categories);
  const info = item.additionalInfo;
  const meals = [...new Set([...mapped.meals, ...infoMeals(info)])];
  const street = str(item.street) ?? str(item.address)?.split(",")[0] ?? null;
  const placeId = str(item.placeId, 200);
  const status: NormalizedRestaurant["operatingStatus"] = item.permanentlyClosed === true ? "permanently_closed" : item.temporarilyClosed === true ? "temporarily_closed" : "operational";
  const website = httpUrl(item.website);
  const menu = httpUrl(item.menu);
  return {
    name, address: street, city: str(item.city, 80), state: str(item.state, 40) ? stateCode(String(item.state)) : "OH", zip: str(item.postalCode, 10),
    lat, lng, phone: fmtPhone(str(item.phoneUnformatted) ?? str(item.phone)), website: website && !/google\.com\//.test(website) ? website : null,
    menuUrl: menu, googlePlaceId: placeId, googleMapsUrl: httpUrl(item.url),
    cuisines: mapped.cuisines, restaurantType: mapped.type, priceLevel: priceLevelFrom(item.price), meals,
    dineIn: infoFlag(info, /^dine-?in$/i), takeout: infoFlag(info, /^(takeout|take-?out)$/i), delivery: infoFlag(info, /^delivery$/i),
    outdoorSeating: infoFlag(info, /^outdoor seating$/i), familyFriendly: infoFlag(info, /^(family-?friendly|good for kids)$/i),
    locallyOwned: looksLikeChain(name) ? false : null,
    description: str(item.description, 600), popularItems: [],
    schedule: scheduleFromOpeningHours(item.openingHours), operatingStatus: status,
    rating: num(item.totalScore), reviewCount: num(item.reviewsCount),
    categories, countyCheck: countyCheck(lat, lng),
    source: { label: "Google Maps (via Apify)", url: httpUrl(item.url), at: (str(item.scrapedAt) ?? scrapedAt.toISOString()).slice(0, 10) },
  };
}

const STATES: Record<string, string> = { ohio: "OH", pennsylvania: "PA", "west virginia": "WV" };
const stateCode = (s: string) => (/^[A-Z]{2}$/.test(s.trim()) ? s.trim() : STATES[s.trim().toLowerCase()] ?? s.trim().slice(0, 2).toUpperCase());

/** CSV/JSON import columns (see the admin import page for the template). */
export const IMPORT_COLUMNS = [
  "name", "address", "city", "zip", "latitude", "longitude", "phone", "website", "menu_url", "cuisines", "restaurant_type", "price_level",
  "meals", "google_place_id", "google_maps_url", "hours", "dine_in", "takeout", "delivery", "outdoor_seating", "family_friendly",
  "locally_owned", "description", "popular_items", "operating_status", "source_url",
] as const;

export function fromRow(row: Record<string, unknown>, sourceLabel: string, at = new Date()): NormalizedRestaurant | null {
  const g = (k: string) => row[k] ?? row[k.replace(/_([a-z])/g, (_, c) => c.toUpperCase())];
  const name = str(g("name"), 200);
  if (!name) return null;
  const lat = num(g("latitude")), lng = num(g("longitude"));
  const cuisines = list(g("cuisines")).map(cuisineSlug).filter(Boolean).slice(0, 6);
  const op = str(g("operating_status"));
  const pl = num(g("price_level"));
  return {
    name, address: str(g("address")), city: str(g("city"), 80), state: "OH", zip: str(g("zip"), 10), lat, lng,
    phone: fmtPhone(str(g("phone"))), website: httpUrl(g("website")), menuUrl: httpUrl(g("menu_url")),
    googlePlaceId: str(g("google_place_id"), 200), googleMapsUrl: httpUrl(g("google_maps_url")),
    cuisines, restaurantType: str(g("restaurant_type"), 30), priceLevel: pl && pl >= 1 && pl <= 3 ? Math.round(pl) : priceLevelFrom(g("price_level")),
    meals: list(g("meals")).map((m) => m.toLowerCase()).filter((m) => ["breakfast", "brunch", "lunch", "dinner", "dessert"].includes(m)),
    dineIn: bool(g("dine_in")), takeout: bool(g("takeout")), delivery: bool(g("delivery")), outdoorSeating: bool(g("outdoor_seating")),
    familyFriendly: bool(g("family_friendly")), locallyOwned: bool(g("locally_owned")),
    description: str(g("description"), 600), popularItems: list(g("popular_items")).slice(0, 8).map((x) => x.slice(0, 80)),
    schedule: scheduleFromCompact(g("hours")),
    operatingStatus: op === "permanently_closed" || op === "temporarily_closed" || op === "operational" ? op : "unknown",
    rating: null, reviewCount: null, categories: [], countyCheck: countyCheck(lat, lng),
    source: { label: sourceLabel, url: httpUrl(g("source_url")), at: at.toISOString().slice(0, 10) },
  };
}

// ───────────── matching existing businesses ─────────────

export type ExistingBusiness = { id: string; name: string; address: string | null; city: string | null; phone: string | null; googlePlaceId: string | null };
export type MatchResult = { type: "match" | "possible_match" | "new"; businessId: string | null; reason: string | null };

function similar(a: string, b: string) {
  if (!a || !b) return 0;
  if (a === b) return 1;
  if (a.includes(b) || b.includes(a)) return 0.9;
  const big = (s: string) => { const out = new Set<string>(); for (let i = 0; i < s.length - 1; i++) out.add(s.slice(i, i + 2)); return out; };
  const x = big(a), y = big(b);
  let n = 0; for (const g of x) if (y.has(g)) n++;
  return (2 * n) / (x.size + y.size || 1);
}

/** Google Place ID → phone + name → name + address → name + city. Ambiguity is never auto-merged. */
export function matchBusiness(r: Pick<NormalizedRestaurant, "name" | "address" | "city" | "phone" | "googlePlaceId">, existing: ExistingBusiness[]): MatchResult {
  if (r.googlePlaceId) {
    const b = existing.find((e) => e.googlePlaceId === r.googlePlaceId);
    if (b) return { type: "match", businessId: b.id, reason: "Same Google Place ID" };
  }
  const n = normName(r.name), ph = normPhone(r.phone), ad = normAddr(r.address), city = (r.city ?? "").toLowerCase();
  const phoneHits = ph ? existing.filter((e) => normPhone(e.phone) === ph) : [];
  const strong = phoneHits.filter((e) => similar(normName(e.name), n) >= 0.6);
  if (strong.length === 1) return { type: "match", businessId: strong[0].id, reason: "Same phone number and name" };
  const addrHits = ad ? existing.filter((e) => normAddr(e.address) === ad) : [];
  const addrName = addrHits.filter((e) => similar(normName(e.name), n) >= 0.6);
  if (addrName.length === 1) return { type: "match", businessId: addrName[0].id, reason: "Same address and name" };
  if (phoneHits.length) return { type: "possible_match", businessId: phoneHits[0].id, reason: `Same phone number as "${phoneHits[0].name}"` };
  if (addrHits.length) return { type: "possible_match", businessId: addrHits[0].id, reason: `Same address as "${addrHits[0].name}"` };
  const nameCity = existing.filter((e) => (e.city ?? "").toLowerCase() === city && similar(normName(e.name), n) >= 0.85);
  if (nameCity.length) return { type: "possible_match", businessId: nameCity[0].id, reason: `Similar name in ${r.city}: "${nameCity[0].name}"` };
  return { type: "new", businessId: null, reason: null };
}

/** Fields where an import disagrees with what is already on the listing (owner/staff data is never overwritten silently). */
export function diffConflicts(current: Record<string, unknown>, incoming: Partial<NormalizedRestaurant>) {
  const out: { field: string; current: string; incoming: string }[] = [];
  const cmp: [string, string | null | undefined, string | null | undefined, (s: string) => string][] = [
    ["phone", current.phone as string, incoming.phone, normPhone],
    ["website", current.website as string, incoming.website, (s) => s.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "").toLowerCase()],
    ["address", current.address as string, incoming.address, normAddr],
    ["name", current.name as string, incoming.name, normName],
  ];
  for (const [field, a, b, norm] of cmp) if (a && b && norm(a) !== norm(b)) out.push({ field, current: a, incoming: b });
  return out;
}

export const restaurantSlug = (name: string, city: string | null) => slugify([name, city].filter(Boolean).join(" ")).slice(0, 80) || "restaurant";
