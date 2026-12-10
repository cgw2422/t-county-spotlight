/**
 * "Where Should We Eat?": pure filtering and fair random selection (no DB; unit-tested).
 *
 * Fairness: every restaurant that passes the filters has the same chance. Membership plan, sponsorship, featured
 * or spotlight status are not inputs here at all, so they cannot influence a pick.
 * Hours: a restaurant qualifies only when it is scheduled to be open at the chosen moment, from verified hours.
 * There is no fallback to closed or unconfirmed restaurants: an empty result explains which choice ruled them out.
 */
import { milesBetween } from "./county";
import { momentText, openAt, type HoursProfile, type NyMoment } from "./hours";
import { usableAt, type DiningPromoLike } from "./promos";
import { cuisineLabel, cuisineMatches, FEATURE_FILTERS, MEAL_WINDOWS, PRICE_LEVELS, type FeatureKey, type MealKey } from "./shared";

export type GuidePromo = DiningPromoLike & { id: string; diningCategory: string | null };
export type GuideRestaurant = {
  id: string;
  name: string;
  city: string | null;
  lat: number | null;
  lng: number | null;
  profile: HoursProfile & {
    cuisines: string[]; priceLevel: number | null; meals: string[]; pickerEligible: boolean;
    dineIn: boolean | null; takeout: boolean | null; outdoorSeating: boolean | null; familyFriendly: boolean | null;
    dateNight: boolean | null; quickBite: boolean | null; locallyOwned: boolean | null;
  };
  promos: GuidePromo[];
};

export type PickerLocation = { type: "any" } | { type: "community"; name: string } | { type: "near"; lat: number; lng: number; miles: number };
export type PickerQuery = {
  meal: MealKey | "any";
  cuisine: string; // "any" = Surprise me
  location: PickerLocation;
  at: NyMoment;
  budget: 1 | 2 | 3 | null;
  features: FeatureKey[];
};
export type PickerOptions = { hoursMaxAgeDays: number; reverifyDays: number; now?: Date };

export type Stage = { key: "guide" | "location" | "cuisine" | "budget" | "features" | "meal" | "open"; count: number };
export type FilterResult<R> = { matches: R[]; stages: Stage[]; empty: null | { stage: Stage["key"]; message: string; suggestions: string[] } };

const PROMO_FEATURE: Partial<Record<FeatureKey, string[]>> = { kef: ["kids_eat_free"], kids_discount: ["kids_discount"], specials: ["daily_special", "happy_hour", "deal"] };

function hasFlag(r: GuideRestaurant, f: FeatureKey): boolean {
  const p = r.profile;
  switch (f) {
    case "local": return p.locallyOwned === true;
    case "family": return p.familyFriendly === true;
    case "date": return p.dateNight === true;
    case "quick": return p.quickBite === true;
    case "dine_in": return p.dineIn === true;
    case "takeout": return p.takeout === true;
    case "outdoor": return p.outdoorSeating === true;
    default: return false;
  }
}

/** Offers of these categories usable at the moment (verified, active, unexpired, valid that day and time). */
export function promosAt(r: GuideRestaurant, cats: string[], at: NyMoment, o: PickerOptions) {
  return r.promos.filter((p) => p.diningCategory && cats.includes(p.diningCategory) && usableAt(p, at, o.reverifyDays, o.now));
}

export function servesMeal(r: GuideRestaurant, meal: MealKey | "any", at: NyMoment) {
  if (meal === "any") return true;
  if (r.profile.meals.length) return r.profile.meals.includes(meal);
  // Not tagged: counts only when the chosen time is inside that meal's usual window (and it's open then, checked later)
  const w = MEAL_WINDOWS[meal];
  return at.minutes >= w.from && at.minutes < w.to;
}

export function inLocation(r: GuideRestaurant, loc: PickerLocation) {
  if (loc.type === "any") return true;
  if (loc.type === "community") return (r.city ?? "").toLowerCase() === loc.name.toLowerCase();
  return r.lat != null && r.lng != null && milesBetween(loc, { lat: r.lat, lng: r.lng }) <= loc.miles;
}

export function filterRestaurants<R extends GuideRestaurant>(all: R[], q: PickerQuery, o: PickerOptions): FilterResult<R> {
  const stages: Stage[] = [];
  let cur = all.filter((r) => r.profile.pickerEligible && r.profile.operatingStatus !== "permanently_closed");
  stages.push({ key: "guide", count: cur.length });
  cur = cur.filter((r) => inLocation(r, q.location));
  stages.push({ key: "location", count: cur.length });
  if (q.cuisine !== "any") { const ok = cuisineMatches(q.cuisine); cur = cur.filter((r) => r.profile.cuisines.some((c) => ok.includes(c))); }
  stages.push({ key: "cuisine", count: cur.length });
  if (q.budget) cur = cur.filter((r) => r.profile.priceLevel === q.budget);
  stages.push({ key: "budget", count: cur.length });
  for (const f of q.features) {
    const cats = PROMO_FEATURE[f];
    cur = cur.filter((r) => (cats ? promosAt(r, cats, q.at, o).length > 0 : hasFlag(r, f)));
  }
  stages.push({ key: "features", count: cur.length });
  cur = cur.filter((r) => servesMeal(r, q.meal, q.at));
  stages.push({ key: "meal", count: cur.length });
  cur = cur.filter((r) => openAt(r.profile, q.at, o.hoursMaxAgeDays, o.now).open);
  stages.push({ key: "open", count: cur.length });
  return { matches: cur, stages, empty: cur.length ? null : explain(q, stages) };
}

function explain(q: PickerQuery, stages: Stage[]): NonNullable<FilterResult<GuideRestaurant>["empty"]> {
  const zero = stages.find((s) => s.count === 0)!;
  const before = stages[stages.indexOf(zero) - 1]?.count ?? 0;
  const where = q.location.type === "community" ? ` in ${q.location.name}` : q.location.type === "near" ? ` within ${q.location.miles} miles of you` : "";
  const budget = PRICE_LEVELS.find((p) => p.level === q.budget)?.label.toLowerCase();
  const feats = FEATURE_FILTERS.filter((f) => q.features.includes(f.key)).map((f) => f.label).join(", ");
  switch (zero.key) {
    case "guide": return { stage: "guide", message: "The dining guide is still being filled in. Please check back soon!", suggestions: [] };
    case "location": return { stage: "location", message: `We don't have any restaurants${where} in the guide yet.`, suggestions: q.location.type === "near" ? ["wider_radius", "anywhere"] : ["anywhere"] };
    case "cuisine": return { stage: "cuisine", message: `We couldn't find any ${cuisineLabel(q.cuisine)} restaurants${where}.`, suggestions: ["any_cuisine", "anywhere"] };
    case "budget": return { stage: "budget", message: `None of the ${before} matching restaurants are listed as ${budget}.`, suggestions: ["any_budget"] };
    case "features": return { stage: "features", message: `None of the ${before} matching restaurants have ${feats ? `"${feats}"` : "those extras"} at that time.`, suggestions: ["fewer_extras", "other_time"] };
    case "meal": return { stage: "meal", message: `None of the ${before} matching restaurants are listed for ${q.meal === "any" ? "that meal" : q.meal} at that time.`, suggestions: ["any_meal", "other_time"] };
    default: return {
      stage: "open",
      message: `${before} ${before === 1 ? "restaurant matches" : "restaurants match"} your choices, but none ${before === 1 ? "is" : "are"} confirmed open ${momentText(q.at)}. We only suggest places whose hours we've verified, so we'd never send you to a closed door.`,
      suggestions: ["other_time", "anywhere", "any_cuisine"],
    };
  }
}

/**
 * Uniform random pick among matches not yet shown this session. When every match has been shown, the cycle starts
 * over (`exhausted: true`). `rng` is injectable for tests.
 */
export function pickOne<R extends { id: string }>(matches: R[], seen: string[], rng: () => number = Math.random): { pick: R | null; exhausted: boolean } {
  if (!matches.length) return { pick: null, exhausted: false };
  const seenSet = new Set(seen);
  let pool = matches.filter((m) => !seenSet.has(m.id));
  let exhausted = false;
  if (!pool.length) { pool = matches; exhausted = true; }
  const i = Math.min(pool.length - 1, Math.floor(rng() * pool.length));
  return { pick: pool[i], exhausted };
}
