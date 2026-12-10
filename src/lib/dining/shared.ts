/**
 * T County Dining Guide: shared vocabularies (safe for client components; no DB).
 * Restaurants live in the Business table (+ DiningProfile); offers live in Promotion (diningCategory set).
 * Future guides (Best Burgers, Friday Fish Fry, Date Night…) are filters over this same data.
 */
import { slugify } from "@/lib/utils";

export const GUIDE_NAME = "The T County Dining Guide";
export const GUIDE_TAGLINE = "Discover local food. Find great deals. Support our community.";
export const GUIDE_PATH = "/guides/dining/";
export const PICKER_PATH = "/guides/dining/where-to-eat/";
export const KEF_PATH = "/guides/dining/kids-eat-free/";
export const DEALS_PATH = "/guides/dining/deals/";
export const EXPLORE_PATH = "/guides/dining/restaurants/";
export const SUGGEST_PATH = "/guides/dining/suggest/";

/** Picker cuisines, in the order shown. Other cuisines found in the database are added after these. */
export const CUISINES: { slug: string; label: string }[] = [
  { slug: "american", label: "American" },
  { slug: "burgers", label: "Burgers" },
  { slug: "pizza", label: "Pizza" },
  { slug: "mexican", label: "Mexican" },
  { slug: "italian", label: "Italian" },
  { slug: "chinese", label: "Chinese" },
  { slug: "asian", label: "Asian" },
  { slug: "amish-homestyle", label: "Amish & Homestyle" },
  { slug: "bbq", label: "BBQ" },
  { slug: "steakhouse", label: "Steakhouse" },
  { slug: "seafood", label: "Seafood" },
  { slug: "sandwiches", label: "Sandwiches" },
  { slug: "coffee", label: "Coffee Shops" },
  { slug: "bakery", label: "Bakeries" },
];
const CUISINE_LABEL = new Map(CUISINES.map((c) => [c.slug, c.label]));
/** "Asian" also matches these, so the broad choice finds every Asian kitchen. */
export const CUISINE_FAMILY: Record<string, string[]> = {
  asian: ["chinese", "japanese", "thai", "vietnamese", "korean", "sushi", "indian", "asian"],
  burgers: ["burgers"],
  "amish-homestyle": ["amish-homestyle", "homestyle", "comfort-food", "diner"],
  coffee: ["coffee", "cafe"],
  bakery: ["bakery", "donuts"],
};
export const cuisineLabel = (slug: string) =>
  CUISINE_LABEL.get(slug) ?? slug.split("-").map((w) => (w ? w[0].toUpperCase() + w.slice(1) : w)).join(" ");
/** "" for blank or symbol-only input (slugify alone would return its "item" fallback). */
export const cuisineSlug = (v: string) => (/[a-z0-9]/i.test(v) ? slugify(v.replace(/&/g, " ")).slice(0, 40) : "");
/** Slugs a picker cuisine choice accepts. */
export const cuisineMatches = (choice: string) => CUISINE_FAMILY[choice] ?? [choice];

export const MEALS = [
  { key: "breakfast", label: "Breakfast" },
  { key: "brunch", label: "Brunch" },
  { key: "lunch", label: "Lunch" },
  { key: "dinner", label: "Dinner" },
  { key: "dessert", label: "Dessert" },
] as const;
export type MealKey = (typeof MEALS)[number]["key"];
/** Typical serving windows (minutes after midnight, New York time), used for "later today" picks and untagged restaurants. */
export const MEAL_WINDOWS: Record<MealKey, { from: number; to: number; pick: number }> = {
  breakfast: { from: 6 * 60, to: 11 * 60, pick: 8 * 60 + 30 },
  brunch: { from: 9 * 60 + 30, to: 14 * 60, pick: 11 * 60 },
  lunch: { from: 11 * 60, to: 15 * 60, pick: 12 * 60 },
  dinner: { from: 16 * 60 + 30, to: 21 * 60 + 30, pick: 18 * 60 },
  dessert: { from: 11 * 60, to: 22 * 60, pick: 19 * 60 + 30 },
};
export const isMeal = (v: unknown): v is MealKey => typeof v === "string" && v in MEAL_WINDOWS;

export const PRICE_LEVELS = [
  { level: 1, key: "budget", label: "Budget-friendly", symbol: "$" },
  { level: 2, key: "moderate", label: "Moderate", symbol: "$$" },
  { level: 3, key: "higher", label: "Higher-end", symbol: "$$$" },
] as const;
export const priceLabel = (n: number | null | undefined) => PRICE_LEVELS.find((p) => p.level === n) ?? null;

export const RESTAURANT_TYPES: Record<string, string> = {
  sit_down: "Sit-down restaurant", fast_casual: "Fast casual", fast_food: "Fast food", diner: "Diner", cafe: "Café", bakery: "Bakery",
  dessert: "Ice cream & desserts", bar_grill: "Bar & grill", pizzeria: "Pizzeria", food_stand: "Food stand", buffet: "Buffet", other: "Restaurant",
};

/** Advanced picker / explore filters (each maps to a profile flag or an active offer). */
export const FEATURE_FILTERS = [
  { key: "local", label: "Locally owned" },
  { key: "kef", label: "Kids Eat Free" },
  { key: "kids_discount", label: "Discounted Kids Meals" },
  { key: "specials", label: "Daily Specials" },
  { key: "family", label: "Family-Friendly" },
  { key: "date", label: "Date Night" },
  { key: "quick", label: "Quick Bite" },
  { key: "dine_in", label: "Dine-In" },
  { key: "takeout", label: "Takeout" },
  { key: "outdoor", label: "Outdoor Seating" },
] as const;
export type FeatureKey = (typeof FEATURE_FILTERS)[number]["key"];
export const isFeature = (v: string): v is FeatureKey => FEATURE_FILTERS.some((f) => f.key === v);

/** Promotion categories used by the guide (Promotion.diningCategory). */
export const PROMO_CATEGORIES = [
  { key: "kids_eat_free", label: "Kids Eat Free" },
  { key: "kids_discount", label: "Discounted Kids Meals" },
  { key: "daily_special", label: "Daily Special" },
  { key: "happy_hour", label: "Happy Hour" },
  { key: "deal", label: "Dining Deal" },
] as const;
export type PromoCategory = (typeof PROMO_CATEGORIES)[number]["key"];
export const isPromoCategory = (v: unknown): v is PromoCategory => PROMO_CATEGORIES.some((c) => c.key === v);
export const promoCategoryLabel = (k: string | null | undefined) => PROMO_CATEGORIES.find((c) => c.key === k)?.label ?? "Dining Deal";
export const KIDS_CATEGORIES: PromoCategory[] = ["kids_eat_free", "kids_discount"];
export const DEAL_CATEGORIES: PromoCategory[] = ["daily_special", "happy_hour", "deal"];

export const VERIFICATION_METHODS: Record<string, string> = {
  website: "Restaurant website", facebook: "Official Facebook page", menu: "Menu", phone_call: "Phone call", in_person: "In person",
  email: "Email from the restaurant", owner_submitted: "Submitted by the owner", owner_confirmed: "Confirmed by the owner", announcement: "Restaurant announcement",
};
export const SERVICE_RESTRICTIONS: Record<string, string> = { any: "Dine-in or takeout", dine_in_only: "Dine-in only", takeout_only: "Takeout only" };

export const WEEKDAY_KEYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;
export type WeekdayKey = (typeof WEEKDAY_KEYS)[number];
export const WEEKDAY_NAMES: Record<WeekdayKey, string> = { Mon: "Monday", Tue: "Tuesday", Wed: "Wednesday", Thu: "Thursday", Fri: "Friday", Sat: "Saturday", Sun: "Sunday" };
export const WEEKDAY_PLURAL: Record<WeekdayKey, string> = { Mon: "Mondays", Tue: "Tuesdays", Wed: "Wednesdays", Thu: "Thursdays", Fri: "Fridays", Sat: "Saturdays", Sun: "Sundays" };
export const isWeekday = (v: unknown): v is WeekdayKey => typeof v === "string" && (WEEKDAY_KEYS as readonly string[]).includes(v);

/** Playful messages after repeated "Pick Again" (shown from the second re-pick on). */
export const REPICK_MESSAGES = [
  "Still can't decide?",
  "The hardest part of dinner shouldn't be picking it.",
  "Just don't say you don't care again.",
  "Are we getting closer?",
  "We promise there's food somewhere in T County!",
];

export const NEWSLETTER_COPY = "Love discovering new places to eat? Get local restaurant spotlights, community news, upcoming events, dining deals and more delivered straight to your inbox.";
export const PROMO_DISCLAIMER = "Offers are set by each restaurant and can change without notice. Please confirm with the restaurant before you go.";

/** Sponsorship resource keys (Admin → Sponsorships). Sponsors never affect which restaurants are shown or picked. */
export const SPONSOR_KEYS = { guide: "dining-guide", picker: "restaurant-decider", kef: "kids-eat-free", deals: "dining-deals" } as const;

/** Analytics: allowed values for dining signals (aggregate only; never a location). */
export const DINING_SECTIONS = ["hub", "picker", "kef", "deals", "explore", "profile"] as const;
export const DINING_CLICKS = ["menu", "directions", "phone", "website", "profile", "share"] as const;
