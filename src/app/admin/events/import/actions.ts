"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireAdmin, requireStaff } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { sanitizePlain } from "@/lib/sanitize";
import type { ActionState } from "@/components/ui/form-message";
import { isCommunityError, readCommunity } from "@/lib/outside-county";
import { outsideAllowed } from "@/lib/outside-county-server";
import { createApiKey, revokeApiKey } from "@/lib/event-import/api-keys";
import { applyToExisting, approveItem, parseCsvRecords, parseJsonRecords, recheckItem, recordFailedImport, rejectItem, reopenItem, stageImport } from "@/lib/event-import/service";
import { parseDate, parseTime, parseUrl, line, type ImportDraft } from "@/lib/event-import/normalize";
import type { ChangeField } from "@/lib/event-import/duplicates";
import { EVENT_STATUSES, MAX_IMPORT_BYTES } from "@/lib/event-import/spec";
import { getAll } from "../../_lib/form";

const refresh = () => {
  revalidatePath("/admin/events/import", "layout");
  revalidatePath("/admin/events");
};

// ───────────── Upload / paste ─────────────

export async function uploadImport(_: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireStaff();
  const format = fd.get("format") === "json" ? "json" : "csv";
  const file = fd.get("file");
  const pasted = String(fd.get("pasted") ?? "").trim();
  const sourceName = sanitizePlain(String(fd.get("sourceName") ?? ""), 150) || null;
  const sourceUrl = parseUrl(fd.get("sourceUrl")).url;
  let text = "";
  let fileName: string | null = null;
  if (file instanceof File && file.size > 0) {
    if (file.size > MAX_IMPORT_BYTES) return { error: `The file is over ${Math.round(MAX_IMPORT_BYTES / 1000)} KB. Split it into smaller files.` };
    text = await file.text();
    fileName = file.name.slice(0, 150);
  } else if (pasted) {
    if (Buffer.byteLength(pasted) > MAX_IMPORT_BYTES) return { error: `The pasted text is over ${Math.round(MAX_IMPORT_BYTES / 1000)} KB. Split it up.` };
    text = pasted;
  } else return { error: format === "csv" ? "Choose a CSV file (or paste CSV text)." : "Choose a JSON file or paste JSON." };

  const parsed = format === "csv" ? parseCsvRecords(text) : parseJsonRecords(text);
  const source = { name: sourceName ?? parsed.source?.name ?? null, url: sourceUrl ?? parsed.source?.url ?? null, notes: parsed.source?.notes ?? null };
  const method = format === "csv" ? "CSV" : "JSON";
  if (parsed.errors.length) {
    await recordFailedImport({ method, source, fileName, createdById: user.id, errors: parsed.errors });
    await audit(user.id, "event_import.failed", "EventImportBatch", undefined, { method, fileName, error: parsed.errors[0] });
    refresh();
    return { error: parsed.errors[0] };
  }
  const r = await stageImport({ method, records: parsed.records, unknownColumns: parsed.unknownColumns, source, fileName, createdById: user.id, fileErrors: parsed.unknownColumns.length ? [`Ignored unknown column${parsed.unknownColumns.length > 1 ? "s" : ""}: ${parsed.unknownColumns.slice(0, 10).join(", ")}`] : [] });
  await audit(user.id, "event_import.upload", "EventImportBatch", r.batchId, { method, fileName, ...r.summary });
  refresh();
  redirect(`/admin/events/import/?batch=${r.batchId}&status=all&imported=1`);
}

// ───────────── Review ─────────────

export async function approveImportItems(_: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireStaff();
  const ids = [...new Set(getAll(fd, "ids").flatMap((s) => s.split(",")).filter(Boolean))].slice(0, 200);
  const asNew = fd.get("asNew") === "1";
  if (!ids.length) return { error: "Select at least one event." };
  let ok = 0;
  const errors: string[] = [];
  for (const id of ids) {
    const r = await approveItem(id, user.id, { allowDuplicate: asNew && ids.length === 1 });
    if (r.ok) { ok++; await audit(user.id, "event_import.approve", "Event", r.eventId, { itemId: id }); }
    else errors.push(r.error);
  }
  refresh();
  revalidatePath("/", "layout");
  if (!ok) return { error: errors[0] ?? "Nothing was approved." };
  return { ok: true, message: `${ok} event${ok === 1 ? "" : "s"} approved and published.${errors.length ? ` ${errors.length} skipped: ${errors[0]}${errors.length > 1 ? " …" : ""}` : ""}` };
}

export async function rejectImportItems(_: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireStaff();
  const ids = [...new Set(getAll(fd, "ids").flatMap((s) => s.split(",")).filter(Boolean))].slice(0, 500);
  const reason = sanitizePlain(String(fd.get("reason") ?? ""), 500) || null;
  if (!ids.length) return { error: "Select at least one event." };
  let ok = 0;
  for (const id of ids) if ((await rejectItem(id, user.id, reason)).ok) ok++;
  await audit(user.id, "event_import.reject", "EventImportItem", ids.length === 1 ? ids[0] : undefined, { count: ok, reason });
  refresh();
  return ok ? { ok: true, message: `${ok} rejected.` } : { error: "Those items were already reviewed." };
}

/** Rejects every pending item flagged as an exact duplicate (optionally within one batch). */
export async function rejectAllDuplicates(_: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireStaff();
  const batchId = String(fd.get("batch") ?? "") || undefined;
  const r = await db.eventImportItem.updateMany({ where: { status: "PENDING", flag: "duplicate", ...(batchId ? { batchId } : {}) }, data: { status: "REJECTED", reviewedById: user.id, reviewedAt: new Date(), rejectionReason: "Duplicate" } });
  await audit(user.id, "event_import.reject_duplicates", "EventImportBatch", batchId, { count: r.count });
  refresh();
  return { ok: true, message: r.count ? `${r.count} duplicate${r.count === 1 ? "" : "s"} rejected.` : "No duplicates to reject." };
}

export async function reopenImportItem(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireStaff();
  const ok = await reopenItem(String(fd.get("id") ?? ""));
  refresh();
  return ok ? { ok: true, message: "Back in the review queue." } : { error: "Only rejected items can be reopened." };
}

export async function applyImportChanges(_: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireStaff();
  const id = String(fd.get("id") ?? "");
  const mode = fd.get("mode") === "cancel" ? "cancel" : (getAll(fd, "fields") as ChangeField[]);
  const r = await applyToExisting(id, user.id, mode);
  if (!r.ok) return { error: r.error };
  await audit(user.id, mode === "cancel" ? "event_import.cancel_existing" : "event_import.apply_changes", "Event", r.eventId, { itemId: id, changed: r.changed });
  refresh();
  revalidatePath("/", "layout");
  return { ok: true, message: mode === "cancel" ? "The existing event was unpublished." : `Updated the existing event (${r.changed.join(", ")}).` };
}

/** Saves an admin's corrections to a queued item and re-runs validation and duplicate checks. */
export async function saveImportItem(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireStaff();
  const id = String(fd.get("id") ?? "");
  const item = await db.eventImportItem.findUnique({ where: { id } });
  if (!item) return { error: "Import item not found." };
  if (item.status !== "PENDING") return { error: "This item was already reviewed." };
  const prev = item.data as unknown as ImportDraft;
  const g = (k: string) => String(fd.get(k) ?? "");
  const errs: Record<string, string> = {};
  const url = (k: string) => { const r = parseUrl(g(k)); if (r.bad) errs[k] = "Enter a full web address (https://…)."; return r.url; };
  const date = (k: string) => { const v = g(k).trim(); const d = v ? parseDate(v) : null; if (v && !d) errs[k] = "Enter a date."; return d; };
  const time = (k: string) => { const v = g(k).trim(); const t = v ? parseTime(v) : null; if (v && !t) errs[k] = "Enter a time."; return t; };
  const place = readCommunity(g, { name: "city", required: false, allowOutside: (await outsideAllowed("events")) || prev.outsideCounty, clean: (t) => sanitizePlain(t, 80) });
  if (isCommunityError(place)) errs[place.field] = place.error;
  const allDay = fd.get("allDay") === "on";
  const freq = g("freq");
  const interval = Math.min(52, Math.max(1, parseInt(g("interval") || "1", 10) || 1));
  const count = g("count").trim() ? Math.min(500, Math.max(1, parseInt(g("count"), 10) || 1)) : null;
  const free = g("isFree");
  const status = g("eventStatus");
  const pick = (k: string) => getAll(fd, k)[0] ?? null;
  const draft: ImportDraft = {
    ...prev,
    title: line(g("title"), 200) ?? "",
    shortDescription: line(g("shortDescription"), 500),
    description: g("description").trim().slice(0, 20_000) || null,
    startDate: date("startDate"), startTime: allDay ? null : time("startTime"),
    endDate: date("endDate"), endTime: allDay ? null : time("endTime"),
    allDay,
    venue: line(g("venue"), 200), address: line(g("address"), 300),
    city: place && !isCommunityError(place) ? place.community : null,
    outsideCounty: place && !isCommunityError(place) ? place.outsideCounty : false,
    state: place && !isCommunityError(place) ? (place.outsideCounty ? place.state : "OH") : null,
    zip: /^\d{5}(-\d{4})?$/.test(g("zip").trim()) ? g("zip").trim() : null,
    categoryId: g("categoryId") || null,
    organizer: line(g("organizer"), 200),
    businessId: pick("business"), organizationId: pick("organization"),
    isFree: free === "free" ? true : free === "paid" ? false : null,
    price: free === "paid" ? line(g("price"), 60) : null,
    officialUrl: url("officialUrl"), ticketUrl: url("ticketUrl"), sourceUrl: url("sourceUrl"), imageUrl: url("imageUrl"),
    useImage: fd.get("useImage") === "on",
    recurrence: ["DAILY", "WEEKLY", "MONTHLY"].includes(freq) ? { freq: freq as "DAILY", interval, until: date("until"), count } : null,
    recurrenceNotes: line(g("recurrenceNotes"), 300),
    lastVerified: date("lastVerified"),
    eventStatus: (EVENT_STATUSES as readonly string[]).includes(status) ? (status as ImportDraft["eventStatus"]) : "scheduled",
  };
  if (g("zip").trim() && !draft.zip) errs.zip = "Enter a 5-digit ZIP code.";
  if (draft.categoryId && !(await db.eventCategory.findUnique({ where: { id: draft.categoryId }, select: { id: true } }))) errs.categoryId = "Choose a category.";
  if (Object.keys(errs).length) return { error: Object.values(errs)[0], fieldErrors: errs };
  const ev = await recheckItem(id, draft);
  refresh();
  return { ok: true, message: ev.errors.length ? `Saved. Still needs fixing: ${ev.errors[0]}` : "Saved and re-checked." };
}

// ───────────── API keys (administrators only) ─────────────

export type KeyState = (NonNullable<ActionState> & { key?: string }) | null;

export async function createImportKey(_: KeyState, fd: FormData): Promise<KeyState> {
  const user = await requireAdmin();
  const name = sanitizePlain(String(fd.get("name") ?? ""), 80);
  if (name.length < 2) return { error: "Name the key (e.g. “Weekly AI event scan”).", fieldErrors: { name: "Required" } };
  const k = await createApiKey(name, user.id);
  await audit(user.id, "event_import.key_create", "EventImportApiKey", k.id, { name, prefix: k.prefix });
  revalidatePath("/admin/events/import/keys");
  return { ok: true, message: "API key created. Copy it now — it won't be shown again.", key: k.key };
}

export async function revokeImportKey(_: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireAdmin();
  const id = String(fd.get("id") ?? "");
  const ok = await revokeApiKey(id);
  await audit(user.id, "event_import.key_revoke", "EventImportApiKey", id);
  revalidatePath("/admin/events/import/keys");
  return ok ? { ok: true, message: "Key revoked. Requests using it are refused from now on." } : { error: "That key was already revoked." };
}

