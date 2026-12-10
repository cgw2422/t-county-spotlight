/**
 * Homepage "Featured Local Businesses": who may appear, and how the spots are filled (pure; unit-tested).
 *
 * This applies ONLY to that homepage section. Every other page (directory, search, categories, communities, the
 * Dining Guide) keeps showing every published listing, imported and unclaimed ones included.
 *
 * Eligible = published and active + a real cover image or photo + a completed About section + valid contact
 * information + (claimed by its owner OR approved/featured by an admin) + not excluded. An incomplete profile is never
 * used to fill a spot, even when an admin chose to feature it; the section shows fewer businesses instead.
 */
export const HOMEPAGE_FEATURE_MODES = ["auto", "approved", "featured", "excluded"] as const;
export type HomepageFeatureMode = (typeof HOMEPAGE_FEATURE_MODES)[number];
export const isHomepageMode = (v: unknown): v is HomepageFeatureMode => typeof v === "string" && (HOMEPAGE_FEATURE_MODES as readonly string[]).includes(v);

export const HOMEPAGE_MODE_OPTIONS: { value: HomepageFeatureMode; label: string; help: string }[] = [
  { value: "auto", label: "Automatic", help: "Shown when the profile is complete and the business has claimed it. Imported listings wait until claimed." },
  { value: "approved", label: "Approved for homepage", help: "An admin approved it (counts like a claimed listing). Still needs a complete profile." },
  { value: "featured", label: "Manually feature on homepage", help: "Shown first when the profile is complete." },
  { value: "excluded", label: "Exclude from homepage", help: "Never shown in Featured Local Businesses. The listing stays everywhere else." },
];
export const HOMEPAGE_MODE_LABEL: Record<HomepageFeatureMode, string> = { auto: "Automatic", approved: "Approved", featured: "Manually featured", excluded: "Excluded" };

/** At least this much About text (HTML stripped) counts as a completed About section. */
export const MIN_ABOUT_CHARS = 60;

export type HomepageCandidate = {
  id: string;
  status: string;
  deletedAt: Date | null;
  homepageFeature: string;
  coverUrl: string | null;
  logoUrl: string | null;
  photoCount: number;
  description: string | null;
  phone: string | null;
  email: string | null;
  emailPublic: boolean;
  website: string | null;
  claimed: boolean;
  premium: boolean;
  /** Dining Guide status when the business is a restaurant in the guide. */
  diningStatus?: string | null;
  categoryIds: string[];
};

export type EligibilityCheck = { key: string; label: string; ok: boolean };

const textOf = (html: string | null) => (html ?? "").replace(/<[^>]*>/g, " ").replace(/&nbsp;|&#160;/g, " ").replace(/&[a-z#0-9]+;/gi, "x").replace(/\s+/g, " ").trim();
const httpUrl = (v: string | null) => { if (!v) return false; try { const u = new URL(v); return u.protocol === "http:" || u.protocol === "https:"; } catch { return false; } };
/** Our own uploads ("/media/...") or an http(s) image, and not a stock/placeholder or brand asset. */
export function isRealImage(url: string | null | undefined) {
  if (!url) return false;
  const v = url.trim();
  if (!(v.startsWith("/media/") || httpUrl(v))) return false;
  return !/placeholder|default[-_]?(cover|image)|\/brand\/|no[-_]?image|og-default/i.test(v);
}
export const validPhone = (v: string | null) => (v ?? "").replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "").length === 10;
export const validEmail = (v: string | null) => !!v && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v);

/** Each requirement, for the admin checklist. Mode "excluded" is reported separately. */
export function eligibilityChecks(b: HomepageCandidate): EligibilityCheck[] {
  const mode = isHomepageMode(b.homepageFeature) ? b.homepageFeature : "auto";
  return [
    { key: "published", label: "Published and active", ok: b.status === "PUBLISHED" && !b.deletedAt && b.diningStatus !== "permanently_closed" && b.diningStatus !== "temporarily_closed" },
    { key: "image", label: "Real cover image or photo (not a placeholder)", ok: isRealImage(b.coverUrl) || b.photoCount > 0 },
    { key: "about", label: `Completed About section (at least ${MIN_ABOUT_CHARS} characters)`, ok: textOf(b.description).length >= MIN_ABOUT_CHARS },
    { key: "contact", label: "Valid contact information (phone, website or public email)", ok: validPhone(b.phone) || httpUrl(b.website) || (b.emailPublic && validEmail(b.email)) },
    { key: "claimed", label: "Claimed by the business owner, or approved by an admin", ok: b.claimed || mode === "approved" || mode === "featured" },
  ];
}

export function homepageEligible(b: HomepageCandidate) {
  return b.homepageFeature !== "excluded" && eligibilityChecks(b).every((c) => c.ok);
}

/** Small deterministic PRNG so a rotation is stable within its window (and testable). */
function rng(seed: string) {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return () => {
    h += 0x6d2b79f5;
    let t = h;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function shuffle<T>(items: T[], seed: string) {
  const r = rng(seed), a = [...items];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

/** Rotation window: a new mix every 6 hours (New York time). */
export function rotationSeed(now = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hour12: false }).formatToParts(now).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}#${Math.floor((Number(p.hour) % 24) / 6)}`;
}

/**
 * Fills up to `limit` spots:
 *   1. admin picks (the section's pinned businesses, in their order, then "Manually feature" listings), if eligible;
 *   2. eligible premium businesses, rotated;
 *   3. eligible free businesses, rotated.
 * No category may take more than half the section (rounded up), so one category can't fill it. Spots that can't be
 * filled by an eligible business stay empty (the section shows fewer).
 */
export function selectHomepageBusinesses<T extends HomepageCandidate>(all: T[], opts: { limit: number; pinnedIds?: string[]; seed: string }): T[] {
  const limit = Math.max(0, opts.limit);
  const eligible = all.filter(homepageEligible);
  const pinOrder = new Map((opts.pinnedIds ?? []).map((id, i) => [id, i]));
  const manual = eligible
    .filter((b) => pinOrder.has(b.id) || b.homepageFeature === "featured")
    .sort((a, b) => (pinOrder.get(a.id) ?? 1e6) - (pinOrder.get(b.id) ?? 1e6));
  const manualIds = new Set(manual.map((b) => b.id));
  const rest = eligible.filter((b) => !manualIds.has(b.id));
  const premium = shuffle(rest.filter((b) => b.premium), `${opts.seed}:p`);
  const free = shuffle(rest.filter((b) => !b.premium), `${opts.seed}:f`);

  const cap = Math.max(1, Math.ceil(limit / 2));
  const perCat = new Map<string, number>();
  const cats = (b: T) => (b.categoryIds.length ? b.categoryIds : ["(none)"]);
  const out: T[] = [];
  const take = (b: T, force: boolean) => {
    if (out.length >= limit) return;
    if (!force && cats(b).some((c) => (perCat.get(c) ?? 0) >= cap)) return;
    out.push(b);
    for (const c of cats(b)) perCat.set(c, (perCat.get(c) ?? 0) + 1);
  };
  // Admin picks are honored first (they count toward the category limit for everyone else).
  for (const b of manual) take(b, true);
  for (const b of premium) take(b, false);
  for (const b of free) take(b, false);
  return out;
}
