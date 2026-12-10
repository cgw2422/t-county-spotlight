/**
 * Views and filters for the Kids Eat Free and Local Dining Deals pages (pure; unit-tested).
 * Days are New York calendar dates. A weekday view means the next date with that weekday (today included).
 */
import { addDays, nyMoment, weekdayOf } from "./hours";
import { WEEKDAY_NAMES, type WeekdayKey } from "./shared";

export type DayView = "today" | "all" | WeekdayKey | "weekend" | "tomorrow";

export const TIME_RANGES = [
  { key: "any", label: "Any time", from: 0, to: 24 * 60 },
  { key: "breakfast", label: "Breakfast", from: 5 * 60, to: 11 * 60 },
  { key: "lunch", label: "Lunch", from: 11 * 60, to: 16 * 60 },
  { key: "dinner", label: "Dinner", from: 16 * 60, to: 21 * 60 },
  { key: "late", label: "Late night", from: 21 * 60, to: 24 * 60 + 3 * 60 },
] as const;
export type TimeRangeKey = (typeof TIME_RANGES)[number]["key"];
export const isTimeRange = (v: string): v is TimeRangeKey => TIME_RANGES.some((t) => t.key === v);

/** The dates a view covers (null = any day the offer is valid). */
export function viewDates(view: DayView, now = new Date()): string[] | null {
  const today = nyMoment(now).date;
  if (view === "all") return null;
  if (view === "today") return [today];
  if (view === "tomorrow") return [addDays(today, 1)];
  if (view === "weekend") {
    // Friday through Sunday of this week (from today if it's already the weekend).
    const dates: string[] = [];
    for (let i = 0; i < 7; i++) {
      const d = addDays(today, i);
      const w = weekdayOf(d);
      if (w === "Fri" || w === "Sat" || w === "Sun") dates.push(d);
      if (w === "Sun" && dates.length) break;
    }
    return dates;
  }
  for (let i = 0; i < 7; i++) {
    const d = addDays(today, i);
    if (weekdayOf(d) === view) return [d];
  }
  return [today];
}

export function readDayView(v: string, allowed: DayView[]): DayView {
  return (allowed as string[]).includes(v) ? (v as DayView) : allowed[0];
}

export function dayViewLabel(view: DayView, now = new Date()) {
  if (view === "today") return "today";
  if (view === "tomorrow") return "tomorrow";
  if (view === "all") return "any day";
  if (view === "weekend") return "this weekend";
  const d = viewDates(view, now)![0];
  return d === nyMoment(now).date ? `today (${WEEKDAY_NAMES[view]})` : `on ${WEEKDAY_NAMES[view]}`;
}

const toMin = (t: string) => { const [h, m] = t.split(":").map(Number); return h * 60 + m; };

/** Does an offer's time window overlap the chosen range? An offer without a window is valid all day. */
export function overlapsRange(window: { start: string; end: string } | null, key: TimeRangeKey) {
  if (key === "any" || !window) return true;
  const r = TIME_RANGES.find((t) => t.key === key)!;
  const s = toMin(window.start);
  let e = toMin(window.end);
  if (e <= s) e += 24 * 60; // runs past midnight
  return s < r.to && e > r.from;
}
