/**
 * Dining Guide hours: is a restaurant SCHEDULED to be open at a New York wall-clock moment?
 *
 * The schedule format is shared with the Christmas Lights guide (src/lib/lights/schedule.ts): per-day status
 * (open / closed / unknown), up to four periods a day (split hours), periods past midnight (overnight), and dated
 * special hours that override the weekly schedule (holidays, events, temporary changes). All times are New York
 * local wall-clock times, so daylight saving time needs no conversion: "5 PM" is 5 PM on both sides of a change.
 *
 * Rules (never relaxed to fill a result):
 * - permanently closed, or temporarily closed (until its reopening date) → not open
 * - no schedule, an "unknown" day, or hours not verified within `maxAgeDays` → unknown (never "open")
 * - a special date for that day wins over the weekly hours
 * - 00:00–23:59 means open all day
 */
import {
  addDays, groupedWeek, hoursOn, nyMoment, parseSchedule, pastMidnight, specialText, toMin, upcomingSpecial, weekdayOf,
  type LightSchedule, type NyMoment, type Period,
} from "@/lib/lights/schedule";
import { format12 } from "@/components/public/hours";

export type DiningSchedule = LightSchedule;
export { addDays, nyMoment, parseSchedule, weekdayOf, type NyMoment, type Period };

export type HoursProfile = {
  schedule: unknown;
  hoursVerifiedAt: Date | null;
  operatingStatus: string;
  reopensOn?: string | null;
};

export type OpenCheck =
  | { open: true; closes: string; special: boolean; note?: string }
  | { open: false; reason: "closed" | "closed_special" | "unknown_hours" | "stale_hours" | "temporarily_closed" | "permanently_closed"; note?: string };

const closeMin = (p: Period) => (p.close === "23:59" ? 24 * 60 : toMin(p.close));
const inPeriod = (p: Period, minutes: number) => minutes >= toMin(p.open) && (pastMidnight(p) || minutes < closeMin(p));

/** Hours older than this many days are treated as unknown. */
export function hoursFresh(verifiedAt: Date | null, maxAgeDays: number, now = new Date()) {
  return !!verifiedAt && now.getTime() - verifiedAt.getTime() <= maxAgeDays * 86400_000;
}

/** Status-only checks shared by every time-based question. */
function statusBlock(p: HoursProfile, at: NyMoment, maxAgeDays: number, now: Date): OpenCheck | null {
  if (p.operatingStatus === "permanently_closed") return { open: false, reason: "permanently_closed" };
  if (p.operatingStatus === "temporarily_closed" && !(p.reopensOn && at.date >= p.reopensOn)) return { open: false, reason: "temporarily_closed" };
  if (!hoursFresh(p.hoursVerifiedAt, maxAgeDays, now)) return { open: false, reason: p.hoursVerifiedAt ? "stale_hours" : "unknown_hours" };
  return null;
}

/** Is the restaurant scheduled to be open at `at` (New York time)? */
export function openAt(p: HoursProfile, at: NyMoment, maxAgeDays: number, now = new Date()): OpenCheck {
  const blocked = statusBlock(p, at, maxAgeDays, now);
  if (blocked) return blocked;
  const s = parseSchedule(p.schedule);
  if (!s) return { open: false, reason: "unknown_hours" };
  // Yesterday's hours that run past midnight (e.g. Friday 5 PM – 2 AM, checked Saturday 1 AM)
  const y = hoursOn(s, addDays(at.date, -1));
  if (y.status === "open") {
    const run = y.periods.find((x) => pastMidnight(x) && at.minutes < toMin(x.close));
    if (run) return { open: true, closes: run.close, special: y.special, note: y.note };
  }
  const t = hoursOn(s, at.date);
  if (t.status === "unknown") return { open: false, reason: "unknown_hours" };
  if (t.status === "closed") return { open: false, reason: t.special ? "closed_special" : "closed", note: t.note };
  const run = t.periods.find((x) => inPeriod(x, at.minutes));
  return run ? { open: true, closes: run.close, special: t.special, note: t.note } : { open: false, reason: "closed", note: t.note };
}

/** Is the restaurant scheduled to be open at any point between two minutes of the same day? (e.g. an offer window) */
export function openDuring(p: HoursProfile, date: string, from: number, to: number, maxAgeDays: number, now = new Date()): boolean {
  for (let m = from; m < Math.max(to, from + 1); m += 15) if (openAt(p, { date, minutes: m }, maxAgeDays, now).open) return true;
  return false;
}

/** Has hours confirmed for a date (open or closed); unknown days or stale hours → false. */
export function hoursKnownOn(p: HoursProfile, date: string, maxAgeDays: number, now = new Date()) {
  if (!hoursFresh(p.hoursVerifiedAt, maxAgeDays, now)) return false;
  return hoursOn(parseSchedule(p.schedule), date).status !== "unknown";
}

export const OPEN_REASON_TEXT: Record<Exclude<OpenCheck, { open: true }>["reason"], string> = {
  closed: "Closed at that time",
  closed_special: "Closed that day (special hours)",
  unknown_hours: "Hours not confirmed",
  stale_hours: "Hours need to be re-verified",
  temporarily_closed: "Temporarily closed",
  permanently_closed: "Permanently closed",
};

/** "Open until 9 PM" style label for a moment (scheduled hours, not a live confirmation). */
export function openLabel(c: OpenCheck) {
  if (c.open) return c.closes === "23:59" ? "Open all day" : `Open until ${format12(c.closes)}`;
  return OPEN_REASON_TEXT[c.reason];
}

/** Weekly hours grouped for display, plus upcoming special dates. Empty when unknown or stale. */
export function hoursDisplay(p: HoursProfile, maxAgeDays: number, now = new Date()) {
  const s = parseSchedule(p.schedule);
  const fresh = hoursFresh(p.hoursVerifiedAt, maxAgeDays, now);
  const today = nyMoment(now).date;
  return {
    fresh,
    week: s ? groupedWeek(s).map((g) => ({ ...g, hours: g.hours.replace(/12 AM to 11:59 PM/g, "Open 24 hours") })) : [],
    special: s ? upcomingSpecial(s, today).slice(0, 6).map(specialText) : [],
  };
}

/** NY moment for a date + "HH:MM". */
export function momentAt(date: string, time: string): NyMoment | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return null;
  return { date, minutes: toMin(time) };
}

export const minutesToTime = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
export const momentText = (at: NyMoment) =>
  `${new Intl.DateTimeFormat("en-US", { weekday: "long", month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(`${at.date}T12:00:00Z`))} at ${format12(minutesToTime(at.minutes))}`;

/**
 * Business.hours (single period per day, used by older parts of the site such as cards' "open now") mirrored from
 * the dining schedule. Split days are written as first open to last close; the business page shows the full
 * schedule whenever a dining profile exists.
 */
export function mirrorBusinessHours(raw: unknown): { day: string; open?: string; close?: string; closed: boolean }[] {
  const s = parseSchedule(raw);
  if (!s) return [];
  return s.days.filter((d) => d.status !== "unknown").map((d) => d.status === "open" && d.periods.length
    ? { day: d.day, open: d.periods[0].open, close: d.periods[d.periods.length - 1].close, closed: false }
    : { day: d.day, closed: true });
}
