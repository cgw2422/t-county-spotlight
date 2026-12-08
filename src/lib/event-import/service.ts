import "server-only";
import crypto from "node:crypto";
import { db } from "../db";
import { Prisma, type EventImportMethod } from "@/generated/prisma/client";
import { CsvError, parseCsv } from "../gives/csv";
import { sanitizePlain, sanitizeRichText } from "../sanitize";
import { fromDateInput, slugify } from "../utils";
import { outsideAllowed } from "../outside-county-server";
import { canonicalKey, IMPORT_FLAGS, MAX_EVENTS_PER_IMPORT, type ImportFlag } from "./spec";
import { normalizeRecord, validateDraft, type ImportDraft, type Lookup, type NormalizeContext } from "./normalize";
import { draftTimes, findMatch, type ChangeField, type DupCandidate, type DupResult } from "./duplicates";

/**
 * Event importer service — the single path every import method uses (CSV upload, JSON upload/paste, API).
 *   parse → normalize + match (normalize.ts) → duplicate/change detection (duplicates.ts) → staged for review.
 * Nothing is published here: items wait in the review queue until an admin approves them.
 */

const nyToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());

export async function loadContext(): Promise<NormalizeContext> {
  const [categories, businesses, organizations, outside] = await Promise.all([
    db.eventCategory.findMany({ orderBy: { sortOrder: "asc" }, select: { id: true, name: true, slug: true } }),
    db.business.findMany({ where: { deletedAt: null, status: { in: ["PUBLISHED", "PENDING"] } }, select: { id: true, name: true, slug: true, city: true } }),
    db.organization.findMany({ where: { deletedAt: null, status: { in: ["APPROVED", "PENDING"] } }, select: { id: true, name: true, slug: true, city: true, kind: true } }),
    outsideAllowed("events"),
  ]);
  return {
    categories,
    businesses: businesses.map((b): Lookup => ({ id: b.id, name: b.name, slug: b.slug, sub: b.city })),
    organizations: organizations.map((o): Lookup => ({ id: o.id, name: o.name, slug: o.slug, sub: [o.kind === "CHURCH" ? "Church" : "Nonprofit", o.city].filter(Boolean).join(" · ") })),
    outsideAllowed: outside,
    today: nyToday(),
  };
}

// ───────────── Parsing files and request bodies ─────────────

export type ParsedRecords = { records: Record<string, unknown>[]; errors: string[]; unknownColumns: string[]; source?: SourceInfo };
export type SourceInfo = { name?: string | null; url?: string | null; notes?: string | null };

export function parseCsvRecords(text: string): ParsedRecords {
  let rows: string[][];
  try {
    rows = parseCsv(text, { maxRows: MAX_EVENTS_PER_IMPORT + 1 });
  } catch (e) {
    return { records: [], errors: [e instanceof CsvError ? e.message : "The file couldn't be read as CSV."], unknownColumns: [] };
  }
  if (rows.length === 0) return { records: [], errors: ["The file is empty."], unknownColumns: [] };
  const header = rows[0];
  const keys = header.map((h) => canonicalKey(h));
  const unknownColumns = header.filter((h, i) => h.trim() && !keys[i]);
  if (!keys.includes("title")) return { records: [], errors: ["The first row must be the column names, including “title”. Download the CSV template to see them."], unknownColumns };
  const records = rows.slice(1).map((r) => {
    const o: Record<string, unknown> = {};
    keys.forEach((k, i) => { if (k && r[i] !== undefined && r[i] !== "" && o[k] === undefined) o[k] = r[i]; });
    return o;
  }).filter((o) => Object.keys(o).length > 0);
  if (!records.length) return { records: [], errors: ["No event rows were found under the column names."], unknownColumns };
  return { records, errors: [], unknownColumns };
}

/** JSON: an array of events, or { source?: {...}, events: [...] }. */
export function parseJsonRecords(input: unknown): ParsedRecords {
  let v = input;
  if (typeof input === "string") {
    try { v = JSON.parse(input.replace(/^﻿/, "")); } catch (e) {
      return { records: [], errors: [`That isn't valid JSON (${e instanceof Error ? e.message.slice(0, 120) : "parse error"}).`], unknownColumns: [] };
    }
  }
  let events: unknown = v;
  let source: SourceInfo | undefined;
  if (v && typeof v === "object" && !Array.isArray(v)) {
    const o = v as Record<string, unknown>;
    if (!("events" in o)) return { records: [], errors: ["Expected an array of events, or an object with an “events” array."], unknownColumns: [] };
    events = o.events;
    if (o.source && typeof o.source === "object") {
      const s = o.source as Record<string, unknown>;
      source = { name: sanitizePlain(String(s.name ?? ""), 150) || null, url: typeof s.url === "string" ? s.url.slice(0, 2000) : null, notes: sanitizePlain(String(s.notes ?? ""), 1000) || null };
    } else if (typeof o.source === "string") source = { name: sanitizePlain(o.source, 150) || null };
  }
  if (!Array.isArray(events)) return { records: [], errors: ["“events” must be an array."], unknownColumns: [] };
  if (events.length === 0) return { records: [], errors: ["No events were sent."], unknownColumns: [], source };
  if (events.length > MAX_EVENTS_PER_IMPORT) return { records: [], errors: [`Send at most ${MAX_EVENTS_PER_IMPORT} events at a time (got ${events.length}).`], unknownColumns: [], source };
  const records = events.map((e) => (e && typeof e === "object" && !Array.isArray(e) ? (e as Record<string, unknown>) : { __invalid: true }));
  return { records, errors: [], unknownColumns: [], source };
}

// ───────────── Duplicate candidates ─────────────

type ItemLike = { id: string; draft: ImportDraft; startAt: Date | null };

async function loadCandidates(drafts: ImportDraft[], self?: { id: string; batchId: string; position: number; createdAt: Date }): Promise<{ events: DupCandidate[]; items: DupCandidate[] }> {
  const starts = drafts.map((d) => draftTimes(d).startAt).filter((x): x is Date => !!x);
  if (!starts.length) return { events: [], items: [] };
  const min = new Date(Math.min(...starts.map((d) => d.getTime())) - 130 * 86400_000);
  const max = new Date(Math.max(...starts.map((d) => d.getTime())) + 130 * 86400_000);
  const urls = [...new Set(drafts.flatMap((d) => [d.sourceUrl, d.officialUrl]).filter((x): x is string => !!x))];
  const ext = [...new Set(drafts.map((d) => d.externalId).filter((x): x is string => !!x))];
  const [events, items, linked] = await Promise.all([
    db.event.findMany({
      where: {
        deletedAt: null, status: { in: ["PUBLISHED", "PENDING"] },
        OR: [{ startAt: { gte: min, lte: max } }, ...(urls.length ? [{ sourceUrl: { in: urls } }, { officialUrl: { in: urls } }] : []), { recurrence: { not: Prisma.DbNull }, startAt: { lte: max } }],
      },
      select: { id: true, title: true, startAt: true, endAt: true, allDay: true, locationName: true, address: true, city: true, sourceUrl: true, officialUrl: true, ticketUrl: true, recurrence: true, status: true, isFree: true, price: true },
      take: 5000,
    }),
    db.eventImportItem.findMany({
      where: {
        status: "PENDING",
        flag: { notIn: ["invalid", "canceled"] }, // rows with errors aren't an "original" to compare against
        // When re-checking a queued item, only items queued before it count (the first copy is the "original").
        ...(self ? { id: { not: self.id }, AND: [{ OR: [{ createdAt: { lt: self.createdAt }, batchId: { not: self.batchId } }, { batchId: self.batchId, position: { lt: self.position } }] }] } : {}),
        OR: [{ startAt: { gte: min, lte: max } }, ...(urls.length ? [{ sourceUrl: { in: urls } }] : []), ...(ext.length ? [{ externalId: { in: ext } }] : [])] },
      select: { id: true, data: true, startAt: true, externalId: true, sourceUrl: true },
      take: 5000,
    }),
    // Earlier imports with the same external ID that became events: lets a re-import be tied to its event.
    ext.length ? db.eventImportItem.findMany({ where: { externalId: { in: ext }, eventId: { not: null }, status: { in: ["APPROVED", "MERGED"] } }, select: { externalId: true, eventId: true } }) : Promise.resolve([]),
  ]);
  const extByEvent = new Map(linked.map((l) => [l.eventId!, l.externalId]));
  return {
    events: events.map((e) => ({
      kind: "event", id: e.id, title: e.title, startAt: e.startAt, endAt: e.endAt, allDay: e.allDay, venue: e.locationName, address: e.address, city: e.city,
      sourceUrl: e.sourceUrl, officialUrl: e.officialUrl, ticketUrl: e.ticketUrl, externalId: extByEvent.get(e.id) ?? null, recurring: !!e.recurrence, status: e.status, isFree: e.isFree, price: e.price,
    })),
    items: items.filter((i) => i.startAt).map((i) => itemCandidate({ id: i.id, draft: i.data as unknown as ImportDraft, startAt: i.startAt }, "queued")!).filter(Boolean),
  };
}

function itemCandidate(i: ItemLike, status: string): DupCandidate | null {
  const t = draftTimes(i.draft);
  if (!t.startAt) return null;
  return {
    kind: "item", id: i.id, title: i.draft.title, startAt: t.startAt, endAt: t.endAt, allDay: i.draft.allDay, venue: i.draft.venue, address: i.draft.address, city: i.draft.city,
    sourceUrl: i.draft.sourceUrl, officialUrl: i.draft.officialUrl, ticketUrl: i.draft.ticketUrl, externalId: i.draft.externalId, recurring: !!i.draft.recurrence, status, isFree: i.draft.isFree, price: i.draft.price,
  };
}

// ───────────── Flags ─────────────

export function flagFor(draft: ImportDraft, errors: string[], missing: string[], match: DupResult | null): ImportFlag {
  if (draft.eventStatus === "canceled") return "canceled";
  if (errors.length) return "invalid";
  if (match?.kind === "duplicate") return "duplicate";
  if (match?.kind === "update") return "update";
  if (match?.kind === "possible_duplicate") return "possible_duplicate";
  if (missing.length) return "needs_info";
  return "ready";
}

/** Full check of one draft (validation + duplicates) — used when staging and after an admin edits an item. */
function evaluate(draft: ImportDraft, baseErrors: string[], baseWarnings: string[], missing: string[], match: DupResult | null) {
  const errors = [...baseErrors];
  if (draft.eventStatus === "canceled" && match?.kind !== "canceled") errors.push("The source says this event is canceled, and it isn't on the calendar — there is nothing to add. Reject it.");
  const warnings = [...baseWarnings];
  if (missing.length) warnings.unshift(`Missing: ${missing.join(", ")}.`);
  if (draft.imageUrl && !draft.useImage) warnings.push("An image URL was sent. It isn't used unless you confirm permission to use the image.");
  return { errors: [...new Set(errors)], warnings: [...new Set(warnings)], flag: flagFor(draft, errors, missing, match) };
}

// ───────────── Staging an import ─────────────

export type StageInput = {
  method: EventImportMethod;
  records: Record<string, unknown>[];
  fileErrors?: string[];
  unknownColumns?: string[];
  source?: SourceInfo;
  fileName?: string | null;
  createdById?: string | null;
  apiKeyId?: string | null;
  idempotencyKey?: string | null;
  requestHash?: string | null;
  client?: string | null;
};

export type ItemResult = {
  index: number;
  item_id: string | null;
  external_id: string | null;
  title: string;
  flag: ImportFlag;
  status: "queued" | "invalid";
  errors: string[];
  warnings: string[];
  duplicate_of: null | { type: "event" | "queued_import"; id: string; title: string; start: string; kind: DupResult["kind"]; reasons: string[] };
};

export type StageResult = {
  batchId: string;
  summary: { submitted: number; queued: number; new_events: number; duplicates: number; possible_duplicates: number; changed: number; canceled: number; needs_info: number; invalid: number };
  items: ItemResult[];
  errors: string[];
};

export async function stageImport(input: StageInput): Promise<StageResult> {
  const ctx = await loadContext();
  const checked = input.records.map((rec) => rec.__invalid
    ? { draft: normalizeRecord({}, ctx).draft, errors: ["Each event must be an object."], warnings: [] as string[], missing: [] as string[] }
    : normalizeRecord(rec, ctx));
  const { events, items } = await loadCandidates(checked.map((c) => c.draft));
  const earlier: DupCandidate[] = [];
  const staged = checked.map((c, i) => {
    let match = findMatch(c.draft, [...events, ...items, ...earlier]);
    if (match?.target === "item" && earlier.some((e) => e.id === match!.id)) match = { ...match, reasons: [...match.reasons, `Row ${Number(match.id.slice(4)) + 1} of this import`] };
    const ev = evaluate(c.draft, c.errors, c.warnings, c.missing, match);
    const cand = itemCandidate({ id: `row:${i}`, draft: c.draft, startAt: null }, "this import");
    if (cand && !ev.errors.length) earlier.push(cand);
    return { ...c, ...ev, match, times: draftTimes(c.draft) };
  });

  const count = (f: ImportFlag) => staged.filter((s) => s.flag === f).length;
  const summary: StageResult["summary"] = {
    submitted: staged.length,
    queued: staged.length,
    new_events: count("ready") + count("needs_info"),
    duplicates: count("duplicate"),
    possible_duplicates: count("possible_duplicate"),
    changed: count("update"),
    canceled: count("canceled"),
    needs_info: count("needs_info"),
    invalid: count("invalid"),
  };

  const batch = await db.$transaction(async (tx) => {
    const b = await tx.eventImportBatch.create({
      data: {
        method: input.method,
        sourceName: input.source?.name ?? input.fileName ?? null,
        sourceInfo: { source: input.source?.name ?? null, sourceUrl: input.source?.url ?? null, notes: input.source?.notes ?? null, fileName: input.fileName ?? null, client: input.client ?? null, unknownColumns: input.unknownColumns ?? [] } as Prisma.InputJsonValue,
        apiKeyId: input.apiKeyId ?? null,
        createdById: input.createdById ?? null,
        idempotencyKey: input.idempotencyKey ?? null,
        requestHash: input.requestHash ?? null,
        submitted: summary.submitted,
        imported: summary.new_events,
        duplicates: summary.duplicates + summary.possible_duplicates,
        invalid: summary.invalid,
        needsReview: summary.changed + summary.canceled + summary.needs_info,
        errors: input.fileErrors ?? [],
      },
    });
    const created: string[] = [];
    for (const [i, s] of staged.entries()) {
      // Same-batch matches point at the earlier row's item.
      let dup = s.match;
      if (dup?.target === "item" && dup.id.startsWith("row:")) dup = { ...dup, id: created[Number(dup.id.slice(4))] ?? dup.id };
      const it = await tx.eventImportItem.create({
        data: {
          batchId: b.id, position: i + 1, externalId: s.draft.externalId,
          raw: (input.records[i] ?? {}) as Prisma.InputJsonValue,
          data: s.draft as unknown as Prisma.InputJsonValue,
          title: s.draft.title || "(no name)", startAt: s.times.startAt, city: s.draft.city, outsideCounty: s.draft.outsideCounty, categoryId: s.draft.categoryId, sourceUrl: s.draft.sourceUrl,
          flag: s.flag, errors: s.errors, warnings: s.warnings,
          duplicate: dup ? (dup as unknown as Prisma.InputJsonValue) : Prisma.DbNull,
          duplicateEventId: dup?.target === "event" ? dup.id : null,
          duplicateItemId: dup?.target === "item" ? dup.id : null,
        },
        select: { id: true },
      });
      created.push(it.id);
    }
    return { id: b.id, created };
  });

  return {
    batchId: batch.id,
    summary,
    errors: input.fileErrors ?? [],
    items: staged.map((s, i) => {
      const dupId = s.match?.target === "item" && s.match.id.startsWith("row:") ? batch.created[Number(s.match.id.slice(4))] : s.match?.id;
      return {
        index: i, item_id: batch.created[i] ?? null, external_id: s.draft.externalId, title: s.draft.title, flag: s.flag,
        status: s.flag === "invalid" ? "invalid" : "queued",
        errors: s.errors, warnings: s.warnings,
        duplicate_of: s.match ? { type: s.match.target === "event" ? "event" : "queued_import", id: dupId!, title: s.match.title, start: s.match.startAt, kind: s.match.kind, reasons: s.match.reasons } : null,
      };
    }),
  };
}

/** Records a file that couldn't be read at all (so it still shows in the import history). */
export async function recordFailedImport(input: Omit<StageInput, "records"> & { errors: string[] }) {
  return db.eventImportBatch.create({
    data: {
      method: input.method, sourceName: input.source?.name ?? input.fileName ?? null,
      sourceInfo: { source: input.source?.name ?? null, sourceUrl: input.source?.url ?? null, notes: input.source?.notes ?? null, fileName: input.fileName ?? null, client: input.client ?? null } as Prisma.InputJsonValue,
      apiKeyId: input.apiKeyId ?? null, createdById: input.createdById ?? null, errors: input.errors,
    },
    select: { id: true },
  });
}

// ───────────── Re-checking an edited item ─────────────

export async function recheckItem(itemId: string, draft: ImportDraft) {
  const item = await db.eventImportItem.findUnique({ where: { id: itemId }, select: { id: true, batchId: true, position: true, createdAt: true } });
  if (!item) throw new Error("Import item not found");
  const ctx = await loadContext();
  const v = validateDraft(draft, ctx);
  const { events, items } = await loadCandidates([draft], item);
  const match = findMatch(draft, [...events, ...items]);
  const ev = evaluate(draft, v.errors, v.warnings, v.missing, match);
  const t = draftTimes(draft);
  await db.eventImportItem.update({
    where: { id: itemId },
    data: {
      data: draft as unknown as Prisma.InputJsonValue, title: draft.title || "(no name)", startAt: t.startAt, city: draft.city, outsideCounty: draft.outsideCounty, categoryId: draft.categoryId, sourceUrl: draft.sourceUrl, externalId: draft.externalId,
      flag: ev.flag, errors: ev.errors, warnings: ev.warnings,
      duplicate: match ? (match as unknown as Prisma.InputJsonValue) : Prisma.DbNull,
      duplicateEventId: match?.target === "event" ? match.id : null, duplicateItemId: match?.target === "item" ? match.id : null,
    },
  });
  return ev;
}

// ───────────── Review actions ─────────────

export const dedupeKeyFor = (title: string, startAt: Date, city: string | null) =>
  crypto.createHash("sha256").update(`${title.toLowerCase()}|${new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }).format(startAt)}|${(city ?? "").toLowerCase()}`).digest("hex");

async function uniqueEventSlug(title: string) {
  const root = slugify(title).slice(0, 70).replace(/-+$/, "") || "event";
  let slug = root;
  for (let i = 2; await db.event.findUnique({ where: { slug }, select: { id: true } }); i++) slug = `${root}-${i}`;
  return slug;
}

function eventFields(d: ImportDraft) {
  const t = draftTimes(d);
  const description = d.description ?? d.shortDescription;
  const html = description ? sanitizeRichText(description.includes("<") ? description : description.split(/\n{2,}/).map((p) => `<p>${p.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\n/g, "<br>")}</p>`).join("\n")) : "";
  const until = d.recurrence?.until ? fromDateInput(`${d.recurrence.until}T23:59`) : null;
  return {
    title: d.title,
    description: html || null,
    imageUrl: d.useImage && d.imageUrl ? d.imageUrl : null,
    startAt: t.startAt!, endAt: t.endAt, allDay: d.allDay,
    recurrence: d.recurrence ? ({ freq: d.recurrence.freq, interval: d.recurrence.interval, ...(until ? { until: until.toISOString() } : {}), ...(d.recurrence.count ? { count: d.recurrence.count } : {}) } as Prisma.InputJsonValue) : Prisma.DbNull,
    locationName: d.venue, address: d.address, city: d.city, outsideCounty: d.outsideCounty, state: d.outsideCounty ? d.state : null, postalCode: d.zip,
    organizer: d.organizer, businessId: d.businessId, organizationId: d.organizationId, categoryId: d.categoryId,
    ticketUrl: d.ticketUrl, officialUrl: d.officialUrl, sourceUrl: d.sourceUrl,
    lastVerifiedAt: d.lastVerified ? fromDateInput(`${d.lastVerified}T12:00`) : null,
    // Unknown admission is stored as not-free without a price; the event page then shows no admission line.
    isFree: d.isFree === true, price: d.isFree ? null : d.price,
  };
}

export type ReviewOutcome = { ok: true; eventId: string } | { ok: false; error: string };

/** Approve one queued item: re-validates, refuses duplicates/cancellations, creates a published event. */
export async function approveItem(itemId: string, userId: string, opts: { allowDuplicate?: boolean } = {}): Promise<ReviewOutcome> {
  const item = await db.eventImportItem.findUnique({ where: { id: itemId } });
  if (!item) return { ok: false, error: "Import item not found." };
  if (item.status !== "PENDING") return { ok: false, error: `“${item.title}” was already ${item.status === "APPROVED" ? "approved" : item.status === "MERGED" ? "applied" : "rejected"}.` };
  const draft = item.data as unknown as ImportDraft;
  const ev = await recheckItem(itemId, draft);
  if (ev.errors.length) return { ok: false, error: `“${item.title}”: ${ev.errors[0]}` };
  if (ev.flag === "canceled") return { ok: false, error: `“${item.title}” is canceled — use “Unpublish existing event” or reject it.` };
  if (!opts.allowDuplicate && (ev.flag === "duplicate" || ev.flag === "update" || ev.flag === "possible_duplicate")) {
    return { ok: false, error: `“${item.title}” is flagged as ${IMPORT_FLAGS[ev.flag].label.toLowerCase()}. Open it to compare, then approve as a new event if it really is different.` };
  }
  const f = eventFields(draft);
  if (!f.startAt) return { ok: false, error: `“${item.title}”: start date is missing.` };
  const now = new Date();
  try {
    const event = await db.$transaction(async (tx) => {
      const claimed = await tx.eventImportItem.updateMany({ where: { id: itemId, status: "PENDING" }, data: { status: "APPROVED", reviewedById: userId, reviewedAt: now } });
      if (claimed.count !== 1) throw new ReviewError(`“${item.title}” was already reviewed.`);
      const dedupeKey = dedupeKeyFor(f.title, f.startAt, f.city);
      const clash = await tx.event.findUnique({ where: { dedupeKey }, select: { id: true, deletedAt: true } });
      const e = await tx.event.create({
        data: { ...f, slug: await uniqueEventSlug(f.title), dedupeKey: clash ? null : dedupeKey, status: "PUBLISHED", submittedById: userId, importedAt: now },
        select: { id: true, slug: true },
      });
      await tx.eventImportItem.update({ where: { id: itemId }, data: { eventId: e.id } });
      return e;
    });
    return { ok: true, eventId: event.id };
  } catch (e) {
    if (e instanceof ReviewError) return { ok: false, error: e.message };
    throw e;
  }
}
class ReviewError extends Error {}

export async function rejectItem(itemId: string, userId: string, reason: string | null): Promise<{ ok: boolean; error?: string }> {
  const r = await db.eventImportItem.updateMany({ where: { id: itemId, status: "PENDING" }, data: { status: "REJECTED", reviewedById: userId, reviewedAt: new Date(), rejectionReason: reason } });
  return r.count === 1 ? { ok: true } : { ok: false, error: "That item was already reviewed." };
}

/** Puts a rejected item back in the queue. */
export async function reopenItem(itemId: string) {
  const r = await db.eventImportItem.updateMany({ where: { id: itemId, status: "REJECTED" }, data: { status: "PENDING", reviewedById: null, reviewedAt: null, rejectionReason: null } });
  return r.count === 1;
}

/**
 * Apply chosen changes from a "changed details" item to the existing event (explicit admin action; never automatic),
 * or — for a canceled item — unpublish the existing event. Marks the item MERGED.
 */
export async function applyToExisting(itemId: string, userId: string, fields: ChangeField[] | "cancel"): Promise<{ ok: true; eventId: string; changed: string[] } | { ok: false; error: string }> {
  const item = await db.eventImportItem.findUnique({ where: { id: itemId } });
  if (!item || item.status !== "PENDING") return { ok: false, error: "That item was already reviewed." };
  const dup = item.duplicate as unknown as DupResult | null;
  if (!dup || dup.target !== "event") return { ok: false, error: "This item isn't matched to an event on the calendar." };
  const event = await db.event.findUnique({ where: { id: dup.id } });
  if (!event || event.deletedAt) return { ok: false, error: "The matching event no longer exists." };
  const draft = item.data as unknown as ImportDraft;
  const data: Prisma.EventUncheckedUpdateInput = {};
  const changed: string[] = [];
  if (fields === "cancel") {
    if (draft.eventStatus !== "canceled") return { ok: false, error: "This item isn't a cancellation." };
    data.status = "UNPUBLISHED";
    changed.push("status → unpublished (canceled)");
  } else {
    const f = eventFields(draft);
    const set = <K extends keyof typeof f>(k: K, label: string) => { (data as Record<string, unknown>)[k] = f[k]; changed.push(label); };
    for (const field of new Set(fields)) {
      if (field === "startAt") { set("startAt", "date/time"); set("allDay", "all day"); if (!fields.includes("endAt")) { data.endAt = f.endAt; } }
      else if (field === "endAt") set("endAt", "end");
      else if (field === "venue") set("locationName", "venue");
      else if (field === "address") { set("address", "address"); if (draft.zip) set("postalCode", "ZIP"); }
      else if (field === "city") { set("city", "community"); set("outsideCounty", "outside"); set("state", "state"); }
      else if (field === "admission") { set("isFree", "free"); set("price", "price"); }
      else if (field === "ticketUrl") set("ticketUrl", "ticket link");
      else if (field === "officialUrl") set("officialUrl", "website");
    }
    if (!changed.length) return { ok: false, error: "Choose at least one change to apply." };
    if (draft.sourceUrl && !event.sourceUrl) data.sourceUrl = draft.sourceUrl;
    if (draft.lastVerified) data.lastVerifiedAt = fromDateInput(`${draft.lastVerified}T12:00`);
  }
  await db.$transaction([
    db.event.update({ where: { id: event.id }, data }),
    db.eventImportItem.update({ where: { id: itemId }, data: { status: "MERGED", eventId: event.id, reviewedById: userId, reviewedAt: new Date() } }),
  ]);
  return { ok: true, eventId: event.id, changed };
}

/** Counts for the queue summary. */
export async function queueSummary(where: Prisma.EventImportItemWhereInput = {}) {
  const rows = await db.eventImportItem.groupBy({ by: ["flag"], where: { status: "PENDING", ...where }, _count: { _all: true } });
  const by = Object.fromEntries(rows.map((r) => [r.flag, r._count._all])) as Partial<Record<ImportFlag, number>>;
  const total = rows.reduce((a, r) => a + r._count._all, 0);
  return { total, by };
}
