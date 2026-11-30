/**
 * Christmas light display schedules (client-safe, pure). Everything is evaluated as wall-clock time in
 * America/New_York. Statuses come from the published schedule only: they never claim the lights are physically on.
 *
 * Reuses the business hours conventions (src/components/public/hours.ts): "Mon".."Sun" day keys, "HH:MM" 24-hour
 * times, a closing time at or before the opening time means "past midnight", 12-hour formatting.
 */
import { DAY_NAMES, format12, type HoursRow } from "@/components/public/hours";

export const WEEK = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
export type DayKey = (typeof WEEK)[number];
/** Editing order (Monday first, like business hours). */
export const EDIT_ORDER: DayKey[] = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
export const WEEKDAYS: DayKey[] = ["Mon", "Tue", "Wed", "Thu", "Fri"];
export const WEEKEND: DayKey[] = ["Sat", "Sun"];

export type Period = { open: string; close: string };
export type DayStatus = "open" | "closed" | "unknown";
export type DayHours = { day: DayKey; status: DayStatus; periods: Period[] };
export type SpecialDate = { date: string; status: "open" | "closed"; periods: Period[]; note?: string };
export type LightSchedule = { version: 1; days: DayHours[]; special: SpecialDate[]; weatherDependent: boolean };

export const MAX_PERIODS = 4;
export const MAX_SPECIAL = 40;
const TIME = /^([01]?\d|2[0-3]):[0-5]\d$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export const toMin = (t: string) => { const [h, m] = t.split(":").map(Number); return h * 60 + m; };
export const pastMidnight = (p: Period) => toMin(p.close) <= toMin(p.open);
export const emptySchedule = (): LightSchedule => ({ version: 1, days: EDIT_ORDER.map((day) => ({ day, status: "unknown", periods: [] })), special: [], weatherDependent: false });

/** Validates and normalizes stored/submitted JSON. Returns null when absent or unusable (= hours not confirmed). */
export function parseSchedule(raw: unknown): LightSchedule | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const periods = (v: unknown): Period[] => (Array.isArray(v) ? v : [])
    .map((p) => p as Record<string, unknown>)
    .filter((p) => p && typeof p.open === "string" && typeof p.close === "string" && TIME.test(p.open) && TIME.test(p.close) && p.open !== p.close)
    .map((p) => ({ open: (p.open as string).padStart(5, "0"), close: (p.close as string).padStart(5, "0") }))
    .slice(0, MAX_PERIODS)
    .sort((a, b) => toMin(a.open) - toMin(b.open));
  const byDay = new Map<string, DayHours>();
  for (const d of Array.isArray(o.days) ? o.days : []) {
    const x = d as Record<string, unknown>;
    if (!x || typeof x.day !== "string" || !(WEEK as readonly string[]).includes(x.day)) continue;
    const ps = periods(x.periods);
    const status: DayStatus = x.status === "closed" ? "closed" : x.status === "open" && ps.length ? "open" : "unknown";
    byDay.set(x.day, { day: x.day as DayKey, status, periods: status === "open" ? ps : [] });
  }
  const special: SpecialDate[] = [];
  const seen = new Set<string>();
  for (const s of Array.isArray(o.special) ? o.special : []) {
    const x = s as Record<string, unknown>;
    if (!x || typeof x.date !== "string" || !DATE.test(x.date) || seen.has(x.date)) continue;
    const ps = periods(x.periods);
    if (x.status === "open" && !ps.length) continue; // special hours without usable times: ignored rather than read as "closed"
    const status = x.status === "open" ? "open" : "closed";
    seen.add(x.date);
    special.push({ date: x.date, status, periods: status === "open" ? ps : [], ...(typeof x.note === "string" && x.note.trim() ? { note: x.note.trim().slice(0, 120) } : {}) });
  }
  special.sort((a, b) => a.date.localeCompare(b.date));
  const days = EDIT_ORDER.map((day) => byDay.get(day) ?? { day, status: "unknown" as const, periods: [] });
  const sched: LightSchedule = { version: 1, days, special: special.slice(0, MAX_SPECIAL), weatherDependent: o.weatherDependent === true };
  return sched;
}

/**
 * Reads the editor's JSON from a form. Returns the cleaned schedule (null when nothing is known and there is no
 * weather notice) or a friendly error when a day or date is marked "on" without complete times.
 */
export function scheduleFromForm(raw: string, clean: (s: string) => string = (s) => s): { schedule: LightSchedule | null; error?: string } {
  if (!raw.trim()) return { schedule: null };
  let o: unknown;
  try { o = JSON.parse(raw); } catch { return { schedule: null, error: "Couldn't read the hours. Please check them and try again." }; }
  const x = o as { days?: { day?: string; status?: string; periods?: Period[] }[]; special?: { date?: string; status?: string; periods?: Period[] }[] };
  const bad = (ps?: Period[]) => !Array.isArray(ps) || !ps.length || ps.some((p) => !p || !TIME.test(String(p.open)) || !TIME.test(String(p.close)) || p.open === p.close);
  const day = (x.days ?? []).find((d) => d?.status === "open" && bad(d.periods));
  if (day) return { schedule: null, error: `Add both times for ${DAY_NAMES[day.day as DayKey] ?? "each day the lights are on"} (the on and off times can't be the same).` };
  const sp = (x.special ?? []).find((d) => d?.status === "open" && bad(d.periods));
  if (sp) return { schedule: null, error: `Add both times for ${sp.date ? formatDay(String(sp.date)) : "each special date"}.` };
  if ((x.special ?? []).some((d) => !DATE.test(String(d?.date ?? "")))) return { schedule: null, error: "Choose a date for each special date." };
  const s = parseSchedule(o);
  if (!s) return { schedule: null };
  s.special = s.special.map((d) => { const note = d.note ? clean(d.note).slice(0, 120) : ""; return { date: d.date, status: d.status, periods: d.periods, ...(note ? { note } : {}) }; });
  return { schedule: scheduleIsEmpty(s) && !s.weatherDependent ? null : s };
}

/** True when nothing at all is known (every day unknown, no special dates). */
export const scheduleIsEmpty = (s: LightSchedule | null) => !s || (s.days.every((d) => d.status === "unknown") && !s.special.length);

// ───────────── New York wall-clock time ─────────────

export type NyMoment = { date: string; minutes: number };
export function nyMoment(now = new Date()): NyMoment {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(now).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, minutes: (Number(p.hour) % 24) * 60 + Number(p.minute) };
}
/** "2026-12-24T18:30" (a datetime-local value, read as New York time). */
export function momentFromLocal(v: string): NyMoment | null {
  const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})/.exec(v);
  return m ? { date: m[1], minutes: Number(m[2]) * 60 + Number(m[3]) } : null;
}
export const weekdayOf = (date: string) => WEEK[new Date(`${date}T12:00:00Z`).getUTCDay()];
export const addDays = (date: string, n: number) => new Date(new Date(`${date}T12:00:00Z`).getTime() + n * 86400_000).toISOString().slice(0, 10);

/** Hours that apply on a date: a special date wins over the weekly schedule. */
export function hoursOn(s: LightSchedule | null, date: string): { status: DayStatus; periods: Period[]; note?: string; special: boolean } {
  if (!s) return { status: "unknown", periods: [], special: false };
  const sp = s.special.find((x) => x.date === date);
  if (sp) return { status: sp.status, periods: sp.periods, note: sp.note, special: true };
  const d = s.days.find((x) => x.day === weekdayOf(date));
  return { status: d?.status ?? "unknown", periods: d?.periods ?? [], special: false };
}

// ───────────── status ─────────────

export type LightStatusKind = "on_now" | "on_tonight" | "off_tonight" | "not_today" | "unconfirmed" | "season_ended" | "season_not_started";
export type LightStatus = { kind: LightStatusKind; label: string; detail?: string };

type Season = { startDate?: string | null; endDate?: string | null };
const dayOf = (iso?: string | null) => (iso ? iso.slice(0, 10) : null);

/** Is the display scheduled to be on at this New York moment? null = hours not confirmed. */
export function scheduledAt(s: LightSchedule | null, season: Season, at: NyMoment): boolean | null {
  const start = dayOf(season.startDate), end = dayOf(season.endDate);
  // Last night's past-midnight period still running?
  const prev = addDays(at.date, -1);
  const inSeason = (d: string) => (!start || d >= start) && (!end || d <= end);
  if (inSeason(prev)) {
    const y = hoursOn(s, prev);
    if (y.status === "open" && y.periods.some((p) => pastMidnight(p) && at.minutes < toMin(p.close))) return true;
  }
  if (!inSeason(at.date)) return false;
  const t = hoursOn(s, at.date);
  if (t.status === "unknown") return null;
  if (t.status === "closed") return false;
  return t.periods.some((p) => at.minutes >= toMin(p.open) && (pastMidnight(p) || at.minutes < toMin(p.close)));
}

const formatDay = (date: string) => new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(`${date}T12:00:00Z`));

/**
 * The status shown on cards and pages, from the published schedule at `at` (New York time):
 * Lights On Now · Lights On Tonight at 5 PM · Lights Off for Tonight · Not Operating Today · Hours Not Confirmed ·
 * Season Has Ended.
 */
export function lightStatus(s: LightSchedule | null, season: Season, at: NyMoment): LightStatus {
  const start = dayOf(season.startDate), end = dayOf(season.endDate);
  const now = scheduledAt(s, season, at);
  if (now === true) {
    const prev = hoursOn(s, addDays(at.date, -1));
    const running = [...hoursOn(s, at.date).periods.filter((p) => at.minutes >= toMin(p.open) && (pastMidnight(p) || at.minutes < toMin(p.close))), ...prev.periods.filter((p) => pastMidnight(p) && at.minutes < toMin(p.close))][0];
    return { kind: "on_now", label: "Lights On Now", detail: running ? `Scheduled until ${format12(running.close)}` : undefined };
  }
  if (end && at.date > end) return { kind: "season_ended", label: "Season Has Ended", detail: `Last scheduled night: ${formatDay(end)}` };
  if (start && at.date < start) return { kind: "season_not_started", label: "Not Operating Today", detail: `Season starts ${formatDay(start)}` };
  const t = hoursOn(s, at.date);
  if (t.status === "unknown") return { kind: "unconfirmed", label: "Hours Not Confirmed" };
  if (t.status === "closed") return { kind: "not_today", label: "Not Operating Today", detail: t.note };
  const later = t.periods.find((p) => toMin(p.open) > at.minutes);
  if (later) return { kind: "on_tonight", label: `Lights On ${toMin(later.open) >= 15 * 60 && at.minutes >= 5 * 60 ? "Tonight" : "Today"} at ${format12(later.open)}`, detail: t.note };
  return { kind: "off_tonight", label: "Lights Off for Tonight", detail: t.note };
}

/** Scheduled to operate at any time from now until early tomorrow (for the "Operating tonight" filter). */
export function operatingTonight(s: LightSchedule | null, season: Season, at: NyMoment): boolean | null {
  const st = lightStatus(s, season, at);
  if (st.kind === "unconfirmed") return null;
  return st.kind === "on_now" || st.kind === "on_tonight";
}

// ───────────── display text ─────────────

export const periodText = (p: Period) => `${format12(p.open)} to ${format12(p.close)}${pastMidnight(p) ? " (past midnight)" : ""}`;
export function dayText(d: { status: DayStatus; periods: Period[] }) {
  if (d.status === "closed") return "Closed";
  if (d.status === "unknown" || !d.periods.length) return "Hours not confirmed";
  return d.periods.map((p) => `${format12(p.open)} to ${format12(p.close)}`).join(", ");
}

const nameList = (days: DayKey[]) => {
  const names = days.map((d) => DAY_NAMES[d]);
  if (names.length === 1) return names[0];
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  return `${names[0]} through ${names[names.length - 1]}`;
};

/**
 * The week in compact groups of consecutive days with identical hours (Sunday first), e.g.
 * "Sunday through Thursday: 5 PM to 9 PM", "Friday and Saturday: 5 PM to 11 PM". Empty when nothing is known.
 */
export function groupedWeek(s: LightSchedule | null): { days: string; hours: string }[] {
  if (!s || s.days.every((d) => d.status === "unknown")) return [];
  const byDay = new Map(s.days.map((d) => [d.day, d]));
  const groups: { keys: DayKey[]; text: string }[] = [];
  for (const k of WEEK) {
    const text = dayText(byDay.get(k) ?? { status: "unknown", periods: [] });
    const last = groups[groups.length - 1];
    if (last && last.text === text) last.keys.push(k);
    else groups.push({ keys: [k], text });
  }
  if (groups.length === 1) return [{ days: "Every day", hours: groups[0].text }];
  return groups.map((g) => ({ days: nameList(g.keys), hours: g.text }));
}

/** Special dates still to come (from `date`), for the schedule panel. */
export const upcomingSpecial = (s: LightSchedule | null, date: string) => (s?.special ?? []).filter((x) => x.date >= date);
export const specialText = (x: SpecialDate) => `${formatDay(x.date)}: ${x.status === "closed" ? "Closed" : x.periods.map((p) => `${format12(p.open)} to ${format12(p.close)}`).join(", ")}${x.note ? ` (${x.note})` : ""}`;

/** schema.org opening hours via the business hours helper (first period of each open day). */
export function toHoursRows(s: LightSchedule | null): HoursRow[] {
  if (!s) return [];
  return s.days.filter((d) => d.status === "open" && d.periods.length).map((d) => ({ day: d.day, open: d.periods[0].open, close: d.periods[0].close, closed: false }));
}
