import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";

/** Admin-controlled Dining Guide options (Setting row "diningGuide"). Credentials are NEVER stored here. */
export const DINING_SETTING_KEY = "diningGuide";

export type DiningSettings = {
  /** Imports: skip places rated below this… */
  minRating: number;
  /** …but only once they have at least this many reviews (new places with few reviews are kept). */
  minReviewsForRating: number;
  /** Hours older than this are treated as unknown (the restaurant drops out of time-based results). */
  hoursMaxAgeDays: number;
  /** Recurring offers must be verified again after this many days. */
  reverifyDays: number;
  /** Default "near me" radius in miles. */
  defaultRadiusMiles: number;
  /** Apify cost assumptions in cents per place (edit when Apify's pricing changes). */
  costPerPlaceCents: number;
  costPerDetailCents: number;
  /** Refuse to start an Apify run whose estimate is above this (cents). */
  maxRunCostCents: number;
  /** off | monthly | quarterly — creates a refresh run that still needs an admin's approval. */
  refreshSchedule: "off" | "monthly" | "quarterly";
  lastRefreshQueuedAt: string | null;
  /** Default Apify search terms. */
  searchTerms: string[];
};

export const DEFAULT_DINING_SETTINGS: DiningSettings = {
  minRating: 3.5,
  minReviewsForRating: 15,
  hoursMaxAgeDays: 180,
  reverifyDays: 30,
  defaultRadiusMiles: 10,
  costPerPlaceCents: 0.4,
  costPerDetailCents: 0.2,
  maxRunCostCents: 2500,
  refreshSchedule: "off",
  lastRefreshQueuedAt: null,
  searchTerms: ["restaurants", "pizza", "breakfast", "coffee shop", "bakery", "ice cream", "fast food"],
};

const clamp = (v: unknown, min: number, max: number, d: number) => {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() ? Number(v) : NaN;
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : d;
};

export function normalizeDiningSettings(raw: unknown): DiningSettings {
  const r = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const d = DEFAULT_DINING_SETTINGS;
  const terms = Array.isArray(r.searchTerms) ? r.searchTerms.map((t) => String(t).trim().slice(0, 40)).filter(Boolean).slice(0, 15) : d.searchTerms;
  return {
    minRating: clamp(r.minRating, 0, 5, d.minRating),
    minReviewsForRating: Math.round(clamp(r.minReviewsForRating, 0, 1000, d.minReviewsForRating)),
    hoursMaxAgeDays: Math.round(clamp(r.hoursMaxAgeDays, 7, 730, d.hoursMaxAgeDays)),
    reverifyDays: Math.round(clamp(r.reverifyDays, 1, 365, d.reverifyDays)),
    defaultRadiusMiles: Math.round(clamp(r.defaultRadiusMiles, 1, 50, d.defaultRadiusMiles)),
    costPerPlaceCents: clamp(r.costPerPlaceCents, 0, 100, d.costPerPlaceCents),
    costPerDetailCents: clamp(r.costPerDetailCents, 0, 100, d.costPerDetailCents),
    maxRunCostCents: Math.round(clamp(r.maxRunCostCents, 0, 100000, d.maxRunCostCents)),
    refreshSchedule: r.refreshSchedule === "monthly" || r.refreshSchedule === "quarterly" ? r.refreshSchedule : "off",
    lastRefreshQueuedAt: typeof r.lastRefreshQueuedAt === "string" ? r.lastRefreshQueuedAt : null,
    searchTerms: terms.length ? terms : d.searchTerms,
  };
}

export async function getDiningSettings(): Promise<DiningSettings> {
  try {
    const row = await db.setting.findUnique({ where: { key: DINING_SETTING_KEY } });
    return normalizeDiningSettings(row?.value);
  } catch {
    return DEFAULT_DINING_SETTINGS;
  }
}

export async function saveDiningSettings(patch: Partial<DiningSettings>) {
  const value = normalizeDiningSettings({ ...(await getDiningSettings()), ...patch });
  await db.setting.upsert({ where: { key: DINING_SETTING_KEY }, create: { key: DINING_SETTING_KEY, value: value as unknown as Prisma.InputJsonValue }, update: { value: value as unknown as Prisma.InputJsonValue } });
  return value;
}
