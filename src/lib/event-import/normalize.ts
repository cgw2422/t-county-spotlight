/**
 * Event importer, step 1: turn one submitted record (CSV row, JSON object or API event) into a normalized draft,
 * resolve names to site records (category, community, business, church/nonprofit) and validate it.
 * Pure functions (lookups are passed in), so every import method shares exactly the same rules and tests can run
 * them without a database. Nothing here invents data: unknown values are left empty and reported.
 */
import { communityName } from "../my-t-county-shared";
import { isStateCode, OUTSIDE_COUNTY, US_STATES } from "../outside-county";
import { canonicalKey, EVENT_STATUSES, RECURRENCE_FREQUENCIES } from "./spec";

export type RecurrenceDraft = { freq: "DAILY" | "WEEKLY" | "MONTHLY"; interval: number; until: string | null; count: number | null };

/** The editable, normalized event (stored as EventImportItem.data). Dates/times are Eastern wall-clock strings. */
export type ImportDraft = {
  externalId: string | null;
  title: string;
  shortDescription: string | null;
  description: string | null;
  startDate: string | null; // YYYY-MM-DD
  startTime: string | null; // HH:MM (24h)
  endDate: string | null;
  endTime: string | null;
  allDay: boolean;
  venue: string | null;
  address: string | null;
  /** T County community name, or the real town when outsideCounty. */
  city: string | null;
  outsideCounty: boolean;
  state: string | null;
  zip: string | null;
  categoryId: string | null;
  categoryInput: string | null;
  organizer: string | null;
  businessId: string | null;
  businessInput: string | null;
  organizationId: string | null;
  organizationInput: string | null;
  /** null = unknown (not stated by the source). */
  isFree: boolean | null;
  price: string | null;
  officialUrl: string | null;
  ticketUrl: string | null;
  sourceUrl: string | null;
  imageUrl: string | null;
  /** Set only by an admin who confirms permission to use the image. */
  useImage: boolean;
  recurrence: RecurrenceDraft | null;
  recurrenceNotes: string | null;
  lastVerified: string | null; // YYYY-MM-DD
  eventStatus: (typeof EVENT_STATUSES)[number];
  /** How names were matched (shown to the reviewer). */
  matchNotes: string[];
};

export type Lookup = { id: string; name: string; slug: string; sub?: string | null };
export type NormalizeContext = {
  categories: Lookup[];
  businesses: Lookup[];
  organizations: Lookup[];
  /** Events accept "Outside of T County" (Admin → Community pages). */
  outsideAllowed: boolean;
  /** "Today" in Eastern Time, YYYY-MM-DD (past-event check). */
  today: string;
};

export type Checked = { draft: ImportDraft; errors: string[]; warnings: string[]; missing: string[] };

// ───────────── Small parsers ─────────────

const str = (v: unknown, max: number): string | null => {
  if (v == null) return null;
  const s = (typeof v === "string" ? v : typeof v === "number" || typeof v === "boolean" ? String(v) : "").replace(/\u0000/g, "").trim();
  return s ? s.slice(0, max) : null;
};
/** Single-line text: collapses whitespace, strips tags. */
export const line = (v: unknown, max: number) => {
  const s = str(v, max * 2);
  return s ? s.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim().slice(0, max) || null : null;
};

export function parseBool(v: unknown): boolean | null {
  if (typeof v === "boolean") return v;
  if (typeof v === "number") return v === 1 ? true : v === 0 ? false : null;
  const s = String(v ?? "").trim().toLowerCase();
  if (["true", "yes", "y", "1", "free"].includes(s)) return true;
  if (["false", "no", "n", "0", "paid"].includes(s)) return false;
  return null;
}

const pad = (n: number) => String(n).padStart(2, "0");
const validYmd = (y: number, m: number, d: number) => {
  if (y < 2000 || y > 2100 || m < 1 || m > 12 || d < 1) return false;
  return d <= new Date(Date.UTC(y, m, 0)).getUTCDate();
};

/** YYYY-MM-DD, YYYY/MM/DD, MM/DD/YYYY, M/D/YY, "December 12, 2026", or an ISO date-time (date part). null when unreadable. */
export function parseDate(v: unknown): string | null {
  const s = String(v ?? "").trim();
  if (!s) return null;
  let m = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:$|[T\s])/);
  if (m && validYmd(+m[1], +m[2], +m[3])) return `${m[1]}-${pad(+m[2])}-${pad(+m[3])}`;
  m = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2}|\d{4})$/);
  if (m) {
    const y = m[3].length === 2 ? 2000 + +m[3] : +m[3];
    if (validYmd(y, +m[1], +m[2])) return `${y}-${pad(+m[1])}-${pad(+m[2])}`;
  }
  m = s.match(/^(?:[A-Za-z]+,?\s+)?([A-Za-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})$/);
  if (m) {
    const mi = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"].indexOf(m[1].slice(0, 3).toLowerCase());
    if (mi >= 0 && validYmd(+m[3], mi + 1, +m[2])) return `${m[3]}-${pad(mi + 1)}-${pad(+m[2])}`;
  }
  return null;
}

/** 18:00, 18:00:00, 6 PM, 6:30pm, 6:30 p.m., noon, midnight → HH:MM. null when unreadable. */
export function parseTime(v: unknown): string | null {
  const s = String(v ?? "").trim().toLowerCase().replace(/\./g, "");
  if (!s) return null;
  if (s === "noon") return "12:00";
  if (s === "midnight") return "00:00";
  let m = s.match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
  if (m && +m[1] < 24 && +m[2] < 60) return `${pad(+m[1])}:${m[2]}`;
  m = s.match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm|a|p)$/);
  if (m && +m[1] >= 1 && +m[1] <= 12 && (!m[2] || +m[2] < 60)) {
    let h = +m[1] % 12;
    if (m[3].startsWith("p")) h += 12;
    return `${pad(h)}:${m[2] ?? "00"}`;
  }
  return null;
}

/** An ISO date-time with a time part ("2026-12-12T18:00", optionally with Z/offset) → Eastern date + time. */
export function splitIsoDateTime(v: unknown): { date: string; time: string } | null {
  const s = String(v ?? "").trim();
  const m = s.match(/^(\d{4}-\d{2}-\d{2})[T\s](\d{2}:\d{2})(?::\d{2}(?:\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?$/i);
  if (!m) return null;
  if (!m[3]) return parseDate(m[1]) ? { date: m[1], time: m[2] } : null;
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return null;
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(d);
  const g = (t: string) => p.find((x) => x.type === t)?.value ?? "00";
  return { date: `${g("year")}-${g("month")}-${g("day")}`, time: `${g("hour") === "24" ? "00" : g("hour")}:${g("minute")}` };
}

/** http(s) URL, trimmed. `bad` = something was given but it isn't a usable web address. */
export function parseUrl(v: unknown): { url: string | null; bad: boolean } {
  const s = str(v, 2000);
  if (!s) return { url: null, bad: false };
  const withScheme = /^www\./i.test(s) ? `https://${s}` : s;
  try {
    const u = new URL(withScheme);
    if (u.protocol !== "http:" && u.protocol !== "https:") return { url: null, bad: true };
    return { url: u.toString(), bad: false };
  } catch {
    return { url: null, bad: true };
  }
}

/** Comparable URL: no scheme, www, trailing slash, hash or tracking parameters. */
export function normalizeUrl(u: string | null | undefined): string | null {
  if (!u) return null;
  try {
    const x = new URL(u);
    for (const k of [...x.searchParams.keys()]) if (/^(utm_|fbclid|gclid|mc_)/i.test(k)) x.searchParams.delete(k);
    const q = x.searchParams.toString();
    return `${x.hostname.replace(/^www\./, "").toLowerCase()}${x.pathname.replace(/\/+$/, "")}${q ? `?${q}` : ""}`.toLowerCase();
  } catch {
    return null;
  }
}

export function parseState(v: unknown): { state: string | null; bad: boolean } {
  const s = line(v, 40);
  if (!s) return { state: null, bad: false };
  const up = s.toUpperCase().replace(/\./g, "");
  if (isStateCode(up)) return { state: up, bad: false };
  const byName = US_STATES.find(([, n]) => n.toLowerCase() === s.toLowerCase());
  return byName ? { state: byName[0], bad: false } : { state: null, bad: true };
}

/** Comparable name: lowercase, "&" → "and", no punctuation, no leading "the", no company suffixes. */
export function normalizeName(s: string | null | undefined): string {
  return (s ?? "")
    .toLowerCase()
    .normalize("NFKD").replace(/[̀-ͯ]/g, "")
    .replace(/&/g, " and ")
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\b(inc|llc|ltd|co|corp|company)\b/g, " ")
    .replace(/^\s*the\s+/, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** Plain text → simple HTML paragraphs; HTML input is kept as is (sanitized later when the event is created). */
export function textToHtml(text: string): string {
  if (/<\/?(p|br|ul|ol|li|strong|em|b|i|a|h[1-6])\b/i.test(text)) return text;
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return text.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean).map((p) => `<p>${esc(p).replace(/\n/g, "<br>")}</p>`).join("\n");
}

// ───────────── Matching ─────────────

/** Finds a site record by slug or (normalized) name. Exact only: an ambiguous or unknown name is left for an admin. */
export function matchLookup(input: string | null, list: Lookup[]): { match: Lookup | null; candidates: Lookup[] } {
  if (!input) return { match: null, candidates: [] };
  const raw = input.trim().toLowerCase();
  const bySlug = list.filter((x) => x.slug === raw || x.id === input.trim());
  if (bySlug.length === 1) return { match: bySlug[0], candidates: [] };
  const n = normalizeName(input);
  if (!n) return { match: null, candidates: [] };
  const exact = list.filter((x) => normalizeName(x.name) === n);
  if (exact.length === 1) return { match: exact[0], candidates: [] };
  if (exact.length > 1) return { match: null, candidates: exact.slice(0, 5) };
  const partial = n.length >= 4 ? list.filter((x) => { const m = normalizeName(x.name); return m.includes(n) || (m.length >= 6 && n.includes(m)); }).slice(0, 5) : [];
  return { match: null, candidates: partial };
}

// ───────────── Record → draft ─────────────

/** Canonical keys for a submitted object (unknown keys reported separately). */
export function canonicalize(rec: Record<string, unknown>): { values: Record<string, unknown>; unknown: string[] } {
  const values: Record<string, unknown> = {};
  const unknown: string[] = [];
  for (const [k, v] of Object.entries(rec)) {
    const c = k === "start" || k === "end" || k === "start_at" || k === "end_at" || k === "startAt" || k === "endAt" ? k.replace(/_?at$/i, "").replace("At", "").toLowerCase() : canonicalKey(k);
    if (!c) { unknown.push(k); continue; }
    if (values[c] === undefined || values[c] === "" || values[c] === null) values[c] = v;
  }
  return { values, unknown };
}

const sentenceList = (xs: string[]) => xs.join(", ");

export function normalizeRecord(rec: Record<string, unknown>, ctx: NormalizeContext): Checked {
  const errors: string[] = [];
  const warnings: string[] = [];
  const notes: string[] = [];
  const { values: v, unknown } = canonicalize(rec);
  if (unknown.length) warnings.push(`Ignored unknown field${unknown.length > 1 ? "s" : ""}: ${sentenceList(unknown.slice(0, 8))}.`);

  // Dates and times (Eastern). Also accepts start/end ISO date-times (JSON).
  let startDate = parseDate(v.start_date), startTime = parseTime(v.start_time);
  let endDate = parseDate(v.end_date), endTime = parseTime(v.end_time);
  for (const [which, raw] of [["start", v.start], ["end", v.end]] as const) {
    if (raw == null || raw === "") continue;
    const dt = splitIsoDateTime(raw);
    const dOnly = dt ? null : parseDate(raw);
    if (!dt && !dOnly) { errors.push(`“${which}” isn't a readable date-time (use YYYY-MM-DDTHH:MM, Eastern Time).`); continue; }
    if (which === "start") { startDate ??= dt?.date ?? dOnly; startTime ??= dt?.time ?? null; }
    else { endDate ??= dt?.date ?? dOnly; endTime ??= dt?.time ?? null; }
  }
  if (v.start_date != null && String(v.start_date).trim() && !parseDate(v.start_date)) errors.push(`Start date “${String(v.start_date).slice(0, 40)}” isn't a date (use YYYY-MM-DD).`);
  if (v.end_date != null && String(v.end_date).trim() && !parseDate(v.end_date)) errors.push(`End date “${String(v.end_date).slice(0, 40)}” isn't a date (use YYYY-MM-DD).`);
  if (v.start_time != null && String(v.start_time).trim() && !parseTime(v.start_time)) errors.push(`Start time “${String(v.start_time).slice(0, 20)}” isn't a time (use HH:MM or 6:30 PM).`);
  if (v.end_time != null && String(v.end_time).trim() && !parseTime(v.end_time)) errors.push(`End time “${String(v.end_time).slice(0, 20)}” isn't a time (use HH:MM or 6:30 PM).`);
  const allDayIn = v.all_day == null || v.all_day === "" ? null : parseBool(v.all_day);
  if (v.all_day != null && v.all_day !== "" && allDayIn === null) errors.push("all_day must be true or false.");

  // Location and community.
  const cityIn = line(v.city, 80);
  const st = parseState(v.state);
  if (st.bad) errors.push(`State “${String(v.state).slice(0, 40)}” isn't a US state.`);
  const zipRaw = line(v.zip, 20);
  const zip = zipRaw && /^\d{5}(-\d{4})?$/.test(zipRaw) ? zipRaw : null;
  if (zipRaw && !zip) warnings.push(`ZIP “${zipRaw}” isn't a 5-digit ZIP code and was left out.`);
  const communityIn = line(v.community, 80);
  let city: string | null = null, outsideCounty = false, state: string | null = st.state;
  const outsideWords = /^(outside|outside of t county|outside of tuscarawas county|outside county)$/i;
  if (communityIn && outsideWords.test(communityIn)) {
    outsideCounty = true;
    city = cityIn;
  } else if (communityIn && communityName(communityIn)) {
    city = communityName(communityIn);
    if (cityIn && communityName(cityIn) !== city && normalizeName(cityIn) !== normalizeName(city)) notes.push(`Community ${city} (city given: ${cityIn}).`);
  } else {
    if (communityIn) warnings.push(`Community “${communityIn}” isn't a Tuscarawas County community${cityIn ? "; using the city instead" : ""}.`);
    const known = communityName(cityIn);
    if (known && (!state || state === "OH")) city = known;
    else if (cityIn) {
      // A town that isn't one of ours: only treated as outside the county with a state we can show ("Canton, OH").
      outsideCounty = true;
      city = cityIn;
      notes.push(`“${cityIn}” isn't a Tuscarawas County community, so it's listed as Outside of T County.`);
    }
  }
  if (!outsideCounty && city) state = "OH";

  // Category / business / organization (matched to existing records only).
  const categoryInput = line(v.category, 80);
  const cat = matchLookup(categoryInput, ctx.categories);
  if (categoryInput && !cat.match) warnings.push(`Category “${categoryInput}” wasn't found${cat.candidates.length ? ` (similar: ${sentenceList(cat.candidates.map((c) => c.name))})` : ""}. Pick one before approving.`);
  const businessInput = line(v.business, 150);
  const biz = matchLookup(businessInput, ctx.businesses);
  if (businessInput && biz.match) notes.push(`Business matched: ${biz.match.name}.`);
  if (businessInput && !biz.match) warnings.push(`Business “${businessInput}” isn't on the site${biz.candidates.length ? ` — did you mean ${sentenceList(biz.candidates.map((c) => c.name))}?` : ""} (no profile is created).`);
  const orgInput = line(v.organization, 150);
  const org = matchLookup(orgInput, ctx.organizations);
  if (orgInput && org.match) notes.push(`Church/nonprofit matched: ${org.match.name}.`);
  if (orgInput && !org.match) warnings.push(`Church or nonprofit “${orgInput}” isn't on the site${org.candidates.length ? ` — did you mean ${sentenceList(org.candidates.map((c) => c.name))}?` : ""} (no profile is created).`);

  // Admission.
  const freeIn = v.is_free == null || v.is_free === "" ? null : parseBool(v.is_free);
  if (v.is_free != null && v.is_free !== "" && freeIn === null) errors.push("is_free must be true or false.");
  let price = line(v.admission_price, 60);
  let isFree = freeIn;
  if (price && /^(free|\$?0(\.00)?)$/i.test(price)) { isFree = isFree ?? true; price = null; }
  else if (price && isFree === null) isFree = false;
  if (isFree === true && price) { warnings.push(`Marked free but a price was given (“${price}”); the price was dropped.`); price = null; }

  // Links.
  const url = (k: string, label: string) => {
    const r = parseUrl(v[k]);
    if (r.bad) errors.push(`${label} isn't a valid web address (must start with http:// or https://).`);
    return r.url;
  };
  const officialUrl = url("official_url", "Official URL"), ticketUrl = url("ticket_url", "Ticket URL"), sourceUrl = url("source_url", "Source URL"), imageUrl = url("image_url", "Image URL");

  // Recurrence (JSON object, a plain frequency word, or the CSV recurrence_* columns).
  let recurrence: RecurrenceDraft | null = null;
  const r = v.recurrence && typeof v.recurrence === "object" ? (v.recurrence as Record<string, unknown>) : typeof v.recurrence === "string" && v.recurrence.trim() ? { frequency: v.recurrence } : {};
  const freqRaw = String(r.frequency ?? r.freq ?? v.recurrence_frequency ?? "").trim().toLowerCase();
  if (freqRaw && !["none", "no", "once"].includes(freqRaw)) {
    const freq = ({ day: "daily", week: "weekly", month: "monthly" } as Record<string, string>)[freqRaw] ?? freqRaw;
    if (!(RECURRENCE_FREQUENCIES as readonly string[]).includes(freq)) errors.push(`Recurrence frequency “${freqRaw.slice(0, 20)}” must be daily, weekly or monthly (use recurrence_notes for anything else).`);
    else {
      const intervalRaw = r.interval ?? v.recurrence_interval;
      const interval = intervalRaw == null || intervalRaw === "" ? 1 : Number(intervalRaw);
      const untilRaw = r.until ?? v.recurrence_until;
      const until = untilRaw == null || untilRaw === "" ? null : parseDate(untilRaw);
      const countRaw = r.count ?? v.recurrence_count;
      const count = countRaw == null || countRaw === "" ? null : Number(countRaw);
      if (!Number.isInteger(interval) || interval < 1 || interval > 52) errors.push("Recurrence interval must be a whole number from 1 to 52.");
      else if (untilRaw != null && untilRaw !== "" && !until) errors.push("Recurrence “until” isn't a date (use YYYY-MM-DD).");
      else if (count !== null && (!Number.isInteger(count) || count < 1 || count > 500)) errors.push("Recurrence count must be a whole number from 1 to 500.");
      else {
        recurrence = { freq: freq.toUpperCase() as RecurrenceDraft["freq"], interval, until, count };
        if (!until && !count) warnings.push("Repeats with no end date — it will repeat indefinitely. Add an end date if the source gives one.");
      }
    }
  }
  const recurrenceNotes = line(v.recurrence_notes, 300);
  if (recurrenceNotes) warnings.push(`Check the repeat schedule: “${recurrenceNotes}”.`);

  const statusRaw = String(v.status ?? "").trim().toLowerCase().replace("cancelled", "canceled");
  const eventStatus = (EVENT_STATUSES as readonly string[]).includes(statusRaw) ? (statusRaw as ImportDraft["eventStatus"]) : "scheduled";
  if (statusRaw && !(EVENT_STATUSES as readonly string[]).includes(statusRaw)) warnings.push(`Unknown status “${statusRaw.slice(0, 20)}” — treated as scheduled.`);

  const lastVerified = parseDate(v.last_verified);
  if (v.last_verified != null && String(v.last_verified).trim() && !lastVerified) warnings.push("Date last verified isn't a date and was left out.");

  const description = str(v.description, 20_000);
  const draft: ImportDraft = {
    externalId: line(v.external_id, 200),
    title: line(v.title, 200) ?? "",
    shortDescription: line(v.short_description, 500),
    description,
    startDate, startTime: allDayIn ? null : startTime, endDate, endTime: allDayIn ? null : endTime,
    allDay: allDayIn ?? false,
    venue: line(v.venue, 200),
    address: line(v.address, 300),
    city, outsideCounty, state, zip,
    categoryId: cat.match?.id ?? null, categoryInput,
    organizer: line(v.organizer, 200),
    businessId: biz.match?.id ?? null, businessInput,
    organizationId: org.match?.id ?? null, organizationInput: orgInput,
    isFree, price,
    officialUrl, ticketUrl, sourceUrl, imageUrl, useImage: false,
    recurrence, recurrenceNotes, lastVerified, eventStatus,
    matchNotes: notes,
  };
  const checked = validateDraft(draft, ctx);
  return { draft, errors: [...errors, ...checked.errors], warnings: [...warnings, ...checked.warnings], missing: checked.missing };
}

/**
 * Rules every draft must pass before it can be approved (also re-run after an admin edits a queued item).
 * errors = can't be approved; missing = recommended details that are absent; warnings = notes for the reviewer.
 */
export function validateDraft(d: ImportDraft, ctx: Pick<NormalizeContext, "today" | "outsideAllowed">): { errors: string[]; warnings: string[]; missing: string[] } {
  const errors: string[] = [], warnings: string[] = [], missing: string[] = [];
  if (!d.title) errors.push("Event name is missing.");
  else if (d.title.length < 3) errors.push("Event name is too short.");
  if (!d.startDate) errors.push("Start date is missing.");
  if (d.startDate && !d.allDay && !d.startTime) errors.push("Start time is missing (or mark the event all day).");
  if (!d.startTime && d.endTime && !d.allDay) errors.push("End time given without a start time.");
  if (d.startDate) {
    const start = `${d.startDate}T${d.allDay ? "00:00" : d.startTime ?? "00:00"}`;
    const endDay = d.endDate ?? d.startDate;
    const end = d.endTime || d.endDate ? `${endDay}T${d.allDay ? "23:59" : d.endTime ?? "23:59"}` : null;
    if (end && end < start) errors.push("The event ends before it starts.");
    if (d.endDate && d.endDate > addDays(d.startDate, 62)) warnings.push("Runs longer than two months — check the end date.");
    const lastDay = d.recurrence ? d.recurrence.until ?? "9999-12-31" : endDay;
    if (lastDay < ctx.today) errors.push("This event has already taken place.");
    if (d.startDate > addDays(ctx.today, 3 * 366)) warnings.push("Starts more than three years from now — check the date.");
    if (d.recurrence?.until && d.recurrence.until < d.startDate) errors.push("The repeat end date is before the start date.");
  }
  if (d.outsideCounty) {
    if (!d.city) errors.push("Outside of T County events need the city or town.");
    if (!d.state) errors.push(`Add the state for ${d.city ?? "this event"} (or choose a Tuscarawas County community).`);
    if (!ctx.outsideAllowed) errors.push("Events outside Tuscarawas County are turned off (Admin → Community pages → Outside of T County). Turn them on or choose a T County community.");
  }
  if (d.eventStatus === "postponed") warnings.push("The source says this event is postponed — confirm the new date before approving.");
  if (!d.city) missing.push("community");
  if (!d.venue && !d.address) missing.push("venue or address");
  if (!d.categoryId) missing.push("category");
  if (!d.description && !d.shortDescription) missing.push("description");
  if (d.isFree === null) missing.push("admission (free or paid)");
  if (!d.organizer && !d.businessId && !d.organizationId) missing.push("organizer");
  if (!d.sourceUrl && !d.officialUrl) missing.push("source or official URL");
  return { errors: [...new Set(errors)], warnings, missing };
}

export function addDays(ymd: string, n: number): string {
  const [y, m, d] = ymd.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

export const OUTSIDE_VALUE = OUTSIDE_COUNTY;
