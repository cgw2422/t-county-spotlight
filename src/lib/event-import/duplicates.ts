/**
 * Event importer, step 2: duplicate and change detection. Pure functions; the service loads the candidates
 * (published and pending events, other queued imports, earlier rows of the same batch).
 *
 * Signals: normalized names (with a fuzzy title score), same Eastern day and start time, venue / address / city,
 * source URL, and the source's own external ID. Results are only ever flags for an admin; nothing is overwritten.
 */
import { fromDateInput } from "../utils";
import { normalizeName, normalizeUrl, type ImportDraft } from "./normalize";

const TZ = "America/New_York";
const dayKey = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);

/** Start/end instants of a draft (Eastern wall time → UTC). */
export function draftTimes(d: Pick<ImportDraft, "startDate" | "startTime" | "endDate" | "endTime" | "allDay">): { startAt: Date | null; endAt: Date | null } {
  if (!d.startDate) return { startAt: null, endAt: null };
  const startAt = fromDateInput(`${d.startDate}T${d.allDay ? "00:00" : d.startTime ?? "00:00"}`);
  let endAt: Date | null = null;
  if (d.endDate || d.endTime) {
    endAt = fromDateInput(`${d.endDate ?? d.startDate}T${d.allDay ? "23:59" : d.endTime ?? "23:59"}`);
  }
  return { startAt, endAt };
}

/** Title for comparison: normalized, without years, "annual", ordinals or a leading "the". */
export function normalizeTitle(t: string | null | undefined): string {
  return normalizeName(t)
    .replace(/\b(19|20)\d{2}\b/g, " ")
    .replace(/\b\d+(st|nd|rd|th)\b/g, " ")
    .replace(/\b(annual|yearly|edition)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const STOP = new Set(["and", "the", "for", "with", "from", "event", "night", "day"]);

const bigrams = (s: string) => {
  const x = ` ${s} `;
  const out = new Map<string, number>();
  for (let i = 0; i < x.length - 1; i++) { const g = x.slice(i, i + 2); out.set(g, (out.get(g) ?? 0) + 1); }
  return out;
};

/** 0–1 similarity of two event names (Dice coefficient on letter pairs; containment counts as close). */
export function titleSimilarity(a: string, b: string): number {
  const x = normalizeTitle(a), y = normalizeTitle(b);
  if (!x || !y) return 0;
  if (x === y) return 1;
  const A = bigrams(x), B = bigrams(y);
  let inter = 0, total = 0;
  for (const [g, n] of A) { inter += Math.min(n, B.get(g) ?? 0); total += n; }
  for (const n of B.values()) total += n;
  const dice = (2 * inter) / total;
  const [short, long] = x.length <= y.length ? [x, y] : [y, x];
  const contained = short.length >= 8 && (` ${long} `).includes(` ${short} `);
  // Shared words ("Dover Christmas Parade" / "Dover Holiday Parade"): overlap of the shorter title's words.
  const words = (s: string) => new Set(s.split(" ").filter((w) => w.length >= 3 && !STOP.has(w)));
  const wa = words(x), wb = words(y);
  const shared = [...wa].filter((w) => wb.has(w)).length;
  const overlap = Math.min(wa.size, wb.size) >= 2 ? (shared / Math.min(wa.size, wb.size)) * 0.9 : 0;
  return Math.max(dice, contained ? 0.85 : 0, overlap);
}

export type DupCandidate = {
  kind: "event" | "item";
  id: string;
  title: string;
  startAt: Date;
  endAt: Date | null;
  allDay: boolean;
  venue: string | null;
  address: string | null;
  city: string | null;
  sourceUrl: string | null;
  officialUrl?: string | null;
  ticketUrl?: string | null;
  externalId?: string | null;
  recurring: boolean;
  /** Event status (PUBLISHED/PENDING) or "queued"/"this batch" for import items. */
  status: string;
  isFree?: boolean | null;
  price?: string | null;
};

export type FieldChange = { field: ChangeField; label: string; from: string; to: string };
export type ChangeField = "startAt" | "endAt" | "venue" | "address" | "city" | "admission" | "ticketUrl" | "officialUrl";

export type DupResult = {
  kind: "duplicate" | "update" | "possible_duplicate" | "canceled";
  target: "event" | "item";
  id: string;
  title: string;
  startAt: string; // ISO
  status: string;
  score: number;
  reasons: string[];
  changes: FieldChange[];
};

const fmt = (d: Date | null, allDay = false) => d
  ? new Intl.DateTimeFormat("en-US", { timeZone: TZ, weekday: "short", month: "short", day: "numeric", year: "numeric", ...(allDay ? {} : { hour: "numeric", minute: "2-digit" }) }).format(d)
  : "—";
const same = (a: string | null | undefined, b: string | null | undefined) => normalizeName(a) === normalizeName(b);
const admission = (isFree: boolean | null | undefined, price: string | null | undefined) => (isFree ? "Free" : price?.trim() || (isFree === false ? "Paid" : ""));

/** Field differences between an incoming draft and an existing record (only fields the draft actually states). */
export function diffFields(d: ImportDraft, t: { startAt: Date | null; endAt: Date | null }, c: DupCandidate): FieldChange[] {
  const out: FieldChange[] = [];
  if (t.startAt && (Math.abs(t.startAt.getTime() - c.startAt.getTime()) >= 60_000 || d.allDay !== c.allDay)) out.push({ field: "startAt", label: "Date / time", from: fmt(c.startAt, c.allDay), to: fmt(t.startAt, d.allDay) });
  if (t.endAt && (!c.endAt || Math.abs(t.endAt.getTime() - c.endAt.getTime()) >= 60_000)) out.push({ field: "endAt", label: "Ends", from: fmt(c.endAt, c.allDay), to: fmt(t.endAt, d.allDay) });
  if (d.venue && !same(d.venue, c.venue)) out.push({ field: "venue", label: "Venue", from: c.venue ?? "—", to: d.venue });
  if (d.address && !same(d.address, c.address)) out.push({ field: "address", label: "Address", from: c.address ?? "—", to: d.address });
  if (d.city && !same(d.city, c.city)) out.push({ field: "city", label: "Community", from: c.city ?? "—", to: d.city });
  if (d.isFree !== null && c.isFree !== undefined) {
    const a = admission(d.isFree, d.price), b = admission(c.isFree, c.price);
    if (a && normalizeName(a) !== normalizeName(b)) out.push({ field: "admission", label: "Admission", from: b || "—", to: a });
  }
  if (d.ticketUrl && c.ticketUrl !== undefined && normalizeUrl(d.ticketUrl) !== normalizeUrl(c.ticketUrl)) out.push({ field: "ticketUrl", label: "Ticket link", from: c.ticketUrl ?? "—", to: d.ticketUrl });
  if (d.officialUrl && c.officialUrl !== undefined && normalizeUrl(d.officialUrl) !== normalizeUrl(c.officialUrl)) out.push({ field: "officialUrl", label: "Event website", from: c.officialUrl ?? "—", to: d.officialUrl });
  return out;
}

const RANK = { duplicate: 3, canceled: 3, update: 2, possible_duplicate: 1 } as const;

/** The strongest match for one draft among the candidates (null = nothing similar). */
export function findMatch(d: ImportDraft, candidates: DupCandidate[]): DupResult | null {
  const t = draftTimes(d);
  if (!d.title || !t.startAt) return null;
  const startAt = t.startAt;
  const myUrl = normalizeUrl(d.sourceUrl), myOfficial = normalizeUrl(d.officialUrl);
  let best: DupResult | null = null;
  const consider = (r: DupResult) => {
    if (!best || RANK[r.kind] > RANK[best.kind] || (RANK[r.kind] === RANK[best.kind] && r.score > best.score)) best = r;
  };
  for (const c of candidates) {
    const sim = titleSimilarity(d.title, c.title);
    const sameDay = dayKey(c.startAt) === d.startDate;
    const sameTime = sameDay && ((d.allDay && c.allDay) || Math.abs(c.startAt.getTime() - startAt.getTime()) < 60_000);
    const cityEq = !!d.city && same(d.city, c.city);
    const placeEq = (!!d.venue && same(d.venue, c.venue)) || (!!d.address && same(d.address, c.address));
    const urlEq = !!myUrl && (myUrl === normalizeUrl(c.sourceUrl) || myUrl === normalizeUrl(c.officialUrl ?? null)) || (!!myOfficial && myOfficial === normalizeUrl(c.officialUrl ?? null));
    const extEq = !!d.externalId && !!c.externalId && d.externalId === c.externalId;
    const reasons: string[] = [];
    if (extEq) reasons.push("Same external ID");
    if (urlEq) reasons.push("Same source URL");
    if (sim >= 0.6) reasons.push(sim === 1 ? "Same name" : `Similar name (${Math.round(sim * 100)}%)`);
    if (sameTime) reasons.push("Same date and time"); else if (sameDay) reasons.push("Same date");
    if (placeEq) reasons.push("Same venue"); else if (cityEq) reasons.push("Same community");
    const base = { target: c.kind, id: c.id, title: c.title, startAt: c.startAt.toISOString(), status: c.status, reasons } as const;

    const identity = extEq || (urlEq && sim >= 0.5) || (sim >= 0.9 && (placeEq || cityEq)) || (sim >= 0.97 && !d.city && !d.venue);
    if (c.recurring && !sameDay) {
      if (sim >= 0.8 && (placeEq || cityEq || !d.city)) consider({ ...base, kind: "possible_duplicate", score: sim * 0.8, reasons: [...reasons, "Matches a repeating event"], changes: [] });
      continue;
    }
    if (identity) {
      const changes = diffFields(d, t, c);
      if (sameTime && changes.length === 0) consider({ ...base, kind: "duplicate", score: 1, changes });
      else if (c.kind === "event" && (sameDay || Math.abs(c.startAt.getTime() - startAt.getTime()) < 120 * 86400_000)) consider({ ...base, kind: "update", score: 0.9, changes });
      else if (sameDay || extEq || urlEq) consider({ ...base, kind: "possible_duplicate", score: sameDay ? 0.85 : 0.7, changes });
      continue;
    }
    if (!sameDay) continue;
    if (sim >= 0.9 && sameTime) consider({ ...base, kind: "duplicate", score: 0.95, changes: [] });
    else if (sim >= 0.6) consider({ ...base, kind: "possible_duplicate", score: sim, changes: [] });
    else if (placeEq && sameTime && sim >= 0.3) consider({ ...base, kind: "possible_duplicate", score: 0.5, changes: [] });
  }
  if (best && d.eventStatus === "canceled") {
    const b = best as DupResult;
    if (b.target === "event" && (b.kind === "duplicate" || b.kind === "update")) return { ...b, kind: "canceled", reasons: [...b.reasons, "Source says canceled"] };
  }
  return best;
}
