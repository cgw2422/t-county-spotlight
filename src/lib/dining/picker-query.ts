/**
 * Turns the picker's request body into a PickerQuery (pure; unit-tested). Anything unexpected falls back to the
 * widest safe choice. "Near me" coordinates are rounded to ~1 km and only used for this one request (never stored).
 */
import { addDays, momentAt, minutesToTime, nyMoment, type NyMoment } from "./hours";
import type { PickerLocation, PickerQuery } from "./picker-core";
import { cuisineSlug, isFeature, isMeal, MEAL_WINDOWS, type FeatureKey } from "./shared";

export type PickWhen = "now" | "later" | "tomorrow" | "date";
export type PickBody = {
  meal?: unknown; cuisine?: unknown; location?: unknown; community?: unknown; lat?: unknown; lng?: unknown; miles?: unknown;
  when?: unknown; date?: unknown; time?: unknown; budget?: unknown; features?: unknown; seen?: unknown; mode?: unknown;
};

const num = (v: unknown) => (typeof v === "number" ? v : typeof v === "string" && v.trim() ? Number(v) : NaN);
const round2 = (n: number) => Math.round(n * 100) / 100;

export function readPickBody(b: PickBody, now = new Date(), defaultMiles = 10): { query: PickerQuery; seen: string[]; mode: "first" | "again" | "surprise"; error?: string } {
  const mode = b.mode === "again" || b.mode === "surprise" ? b.mode : "first";
  const surprise = mode === "surprise";
  const meal = !surprise && isMeal(b.meal) ? b.meal : "any";
  const cuisine = !surprise && typeof b.cuisine === "string" && b.cuisine !== "any" ? cuisineSlug(b.cuisine) || "any" : "any";

  let location: PickerLocation = { type: "any" };
  if (b.location === "community" && typeof b.community === "string" && b.community.trim()) location = { type: "community", name: b.community.trim().slice(0, 80) };
  if (b.location === "near") {
    const lat = num(b.lat), lng = num(b.lng);
    const milesRaw = num(b.miles);
    const miles = Number.isFinite(milesRaw) ? Math.min(50, Math.max(1, milesRaw)) : defaultMiles;
    if (Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) location = { type: "near", lat: round2(lat), lng: round2(lng), miles };
  }

  const today = nyMoment(now);
  const when: PickWhen = !surprise && (b.when === "later" || b.when === "tomorrow" || b.when === "date") ? b.when : "now";
  const mealPick = meal !== "any" ? minutesToTime(MEAL_WINDOWS[meal].pick) : "18:00";
  const time = typeof b.time === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(b.time) ? b.time : mealPick;
  let at: NyMoment = today;
  let error: string | undefined;
  if (when === "later") {
    at = momentAt(today.date, time) ?? today;
    if (at.minutes < today.minutes) error = "That time has already passed today. Choose a later time, or tomorrow.";
  } else if (when === "tomorrow") {
    at = momentAt(addDays(today.date, 1), time) ?? today;
  } else if (when === "date") {
    const date = typeof b.date === "string" ? b.date : "";
    const m = momentAt(date, time);
    if (!m) error = "Choose a date and time.";
    else if (m.date < today.date || (m.date === today.date && m.minutes < today.minutes)) error = "Choose a date and time that hasn't passed yet.";
    else if (m.date > addDays(today.date, 60)) error = "Choose a date within the next two months.";
    else at = m;
  }

  const budgetN = num(b.budget);
  const budget = !surprise && (budgetN === 1 || budgetN === 2 || budgetN === 3) ? (budgetN as 1 | 2 | 3) : null;
  const features = !surprise && Array.isArray(b.features) ? [...new Set(b.features.filter((f): f is FeatureKey => typeof f === "string" && isFeature(f)))].slice(0, 10) : [];
  const seen = Array.isArray(b.seen) ? b.seen.filter((s): s is string => typeof s === "string" && /^[a-z0-9]{8,40}$/i.test(s)).slice(-300) : [];
  return { query: { meal, cuisine, location, at, budget, features }, seen, mode, error };
}
