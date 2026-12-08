/**
 * Event importer tests (CSV, JSON and API share one service).
 *
 *   DATABASE_URL=postgresql://tcs:tcs@localhost:5432/tcs npx tsx --conditions=react-server scripts/test-event-import.ts
 *
 * Unit: date/time parsing in Eastern Time, field aliases, community/category matching (never inventing data),
 * outside-of-county rules, admission, URLs, recurrence (JSON object and CSV columns), canceled/postponed, missing
 * fields, past events, title similarity and duplicate/change/cancellation detection, CSV template round trip.
 * Database: staging a batch (same-batch duplicates, invalid rows kept for review), approval creates a published
 * event that never counts toward a business's membership limit, re-imports are flagged, changed details and
 * cancellations are only applied by an explicit admin action, bulk approval refuses flagged items, edits re-check
 * an item, API keys (hash only, revocation).
 */
import assert from "node:assert/strict";

const results: string[] = [];
let failed = 0;
async function test(name: string, fn: () => Promise<void> | void) {
  try { await fn(); results.push(`PASS ${name}`); } catch (e) { failed++; results.push(`FAIL ${name}: ${(e as Error).message.split("\n").slice(0, 14).join(" | ")}`); }
}

const MARK = "ZZImportTest";

async function main() {
  const N = await import("@/lib/event-import/normalize");
  const D = await import("@/lib/event-import/duplicates");
  const S = await import("@/lib/event-import/spec");
  const ctx = {
    categories: [{ id: "c1", name: "Festivals & Fairs", slug: "festivals-fairs" }, { id: "c2", name: "Family & Kids", slug: "family-kids" }, { id: "c3", name: "Arts & Culture", slug: "arts-culture" }],
    businesses: [{ id: "b1", name: "Dover Hardware, Inc.", slug: "dover-hardware" }, { id: "b2", name: "Joe's Diner", slug: "joes-diner-dover" }, { id: "b3", name: "Joe's Diner", slug: "joes-diner-np" }],
    organizations: [{ id: "o1", name: "First Presbyterian Church of Dover", slug: "first-presbyterian-dover" }],
    outsideAllowed: false,
    today: "2026-12-01",
  };

  // ───────────── Unit ─────────────
  await test("dates and times: ISO, US and written dates; 24h/12h times; ISO date-times converted to Eastern", () => {
    assert.equal(N.parseDate("2026-12-12"), "2026-12-12");
    assert.equal(N.parseDate("12/5/2026"), "2026-12-05");
    assert.equal(N.parseDate("December 12, 2026"), "2026-12-12");
    assert.equal(N.parseDate("Saturday, Dec 12th 2026"), "2026-12-12");
    assert.equal(N.parseDate("2026-02-30"), null);
    assert.equal(N.parseDate("soon"), null);
    assert.equal(N.parseTime("18:00"), "18:00");
    assert.equal(N.parseTime("6:30 PM"), "18:30");
    assert.equal(N.parseTime("12 a.m."), "00:00");
    assert.equal(N.parseTime("noon"), "12:00");
    assert.equal(N.parseTime("25:00"), null);
    assert.deepEqual(N.splitIsoDateTime("2026-12-12T23:00:00Z"), { date: "2026-12-12", time: "18:00" });
    assert.deepEqual(N.splitIsoDateTime("2026-07-04T21:30:00-04:00"), { date: "2026-07-04", time: "21:30" });
    assert.deepEqual(N.splitIsoDateTime("2026-12-12T18:00"), { date: "2026-12-12", time: "18:00" });
  });

  await test("normalize: aliases, community and category matching, admission from price, notes", () => {
    const r = N.normalizeRecord({ "Event Name": "Dover Holiday Parade", Date: "2026-12-12", Time: "6 PM", "End Time": "7:30 PM", Town: "dover", Category: "festivals-fairs", Price: "$5", Business: "Dover Hardware", Organization: "first presbyterian church of dover", Website: "www.example.org/parade", Zip: "44622" }, ctx);
    assert.deepEqual(r.errors, []);
    assert.equal(r.draft.title, "Dover Holiday Parade");
    assert.equal(r.draft.startTime, "18:00");
    assert.equal(r.draft.endTime, "19:30");
    assert.equal(r.draft.city, "Dover");
    assert.equal(r.draft.outsideCounty, false);
    assert.equal(r.draft.state, "OH");
    assert.equal(r.draft.categoryId, "c1");
    assert.equal(r.draft.businessId, "b1");
    assert.equal(r.draft.organizationId, "o1");
    assert.equal(r.draft.isFree, false);
    assert.equal(r.draft.price, "$5");
    assert.equal(r.draft.officialUrl, "https://www.example.org/parade");
    assert.equal(r.draft.zip, "44622");
  });

  await test("never invents: unknown business/category/admission are left empty and reported; ambiguous names not linked", () => {
    const r = N.normalizeRecord({ title: "Pancake Breakfast", start_date: "2026-12-13", start_time: "08:00", city: "Dover", category: "Breakfasts", business: "Joe's Diner" }, ctx);
    assert.equal(r.draft.categoryId, null);
    assert.equal(r.draft.businessId, null, "two businesses share the name");
    assert.equal(r.draft.isFree, null);
    assert.ok(r.warnings.some((w) => /Category “Breakfasts” wasn't found/.test(w)));
    assert.ok(r.warnings.some((w) => /Joe's Diner.*did you mean/.test(w)));
    assert.ok(r.missing.includes("admission (free or paid)"));
    assert.ok(r.missing.includes("category"));
    assert.ok(r.missing.includes("venue or address"));
  });

  await test("outside the county: needs the state; refused while Events don't accept outside listings", () => {
    const off = N.normalizeRecord({ title: "Canton Lights Walk", start_date: "2026-12-14", start_time: "18:00", city: "Canton", state: "Ohio" }, ctx);
    assert.equal(off.draft.outsideCounty, true);
    assert.equal(off.draft.state, "OH");
    assert.ok(off.errors.some((e) => /turned off/.test(e)));
    const on = N.normalizeRecord({ title: "Canton Lights Walk", start_date: "2026-12-14", start_time: "18:00", community: "Outside of T County", city: "Canton", state: "OH" }, { ...ctx, outsideAllowed: true });
    assert.deepEqual(on.errors, []);
    const noState = N.normalizeRecord({ title: "Mystery Town Fair", start_date: "2026-12-14", start_time: "18:00", city: "Springfield" }, { ...ctx, outsideAllowed: true });
    assert.ok(noState.errors.some((e) => /Add the state for Springfield/.test(e)));
    const badState = N.normalizeRecord({ title: "Fair", start_date: "2026-12-14", start_time: "18:00", city: "Dover", state: "Narnia" }, ctx);
    assert.ok(badState.errors.some((e) => /isn't a US state/.test(e)));
  });

  await test("validation: required fields, missing time unless all day, end before start, past events, bad URLs, bad booleans", () => {
    const empty = N.normalizeRecord({}, ctx);
    assert.ok(empty.errors.includes("Event name is missing."));
    assert.ok(empty.errors.includes("Start date is missing."));
    const noTime = N.normalizeRecord({ title: "Craft Show", start_date: "2026-12-12" }, ctx);
    assert.ok(noTime.errors.some((e) => /Start time is missing/.test(e)));
    const allDay = N.normalizeRecord({ title: "Craft Show", start_date: "2026-12-12", end_date: "2026-12-13", all_day: "yes" }, ctx);
    assert.deepEqual(allDay.errors, []);
    assert.equal(allDay.draft.allDay, true);
    const backwards = N.normalizeRecord({ title: "Craft Show", start_date: "2026-12-12", start_time: "18:00", end_time: "17:00" }, ctx);
    assert.ok(backwards.errors.includes("The event ends before it starts."));
    const past = N.normalizeRecord({ title: "Old Show", start_date: "2026-11-01", start_time: "18:00" }, ctx);
    assert.ok(past.errors.includes("This event has already taken place."));
    const urls = N.normalizeRecord({ title: "Show", start_date: "2026-12-12", start_time: "18:00", ticket_url: "javascript:alert(1)", source_url: "not a url" }, ctx);
    assert.ok(urls.errors.some((e) => /Ticket URL isn't a valid web address/.test(e)));
    assert.ok(urls.errors.some((e) => /Source URL isn't a valid web address/.test(e)));
    const bools = N.normalizeRecord({ title: "Show", start_date: "2026-12-12", start_time: "18:00", is_free: "maybe" }, ctx);
    assert.ok(bools.errors.includes("is_free must be true or false."));
    const unknown = N.normalizeRecord({ title: "Show", start_date: "2026-12-12", start_time: "18:00", color: "red" }, ctx);
    assert.ok(unknown.warnings.some((w) => /Ignored unknown field: color/.test(w)));
  });

  await test("recurrence: JSON object, CSV columns, free-text notes; invalid frequency refused; ongoing series not 'past'", () => {
    const j = N.normalizeRecord({ title: "Story Time", start_date: "2026-11-07", start_time: "10:30", recurrence: { frequency: "weekly", interval: 1, until: "2027-03-27" } }, ctx);
    assert.deepEqual(j.errors, [], "a series that started earlier but continues isn't past");
    assert.deepEqual(j.draft.recurrence, { freq: "WEEKLY", interval: 1, until: "2027-03-27", count: null });
    const c = N.normalizeRecord({ title: "Market", start_date: "2026-12-05", start_time: "09:00", recurrence_frequency: "monthly", recurrence_count: "6" }, ctx);
    assert.deepEqual(c.draft.recurrence, { freq: "MONTHLY", interval: 1, until: null, count: 6 });
    const bad = N.normalizeRecord({ title: "Market", start_date: "2026-12-05", start_time: "09:00", recurrence: { frequency: "fortnightly" } }, ctx);
    assert.ok(bad.errors.some((e) => /must be daily, weekly or monthly/.test(e)));
    const notes = N.normalizeRecord({ title: "Market", start_date: "2026-12-05", start_time: "09:00", recurrence_notes: "First and third Saturdays" }, ctx);
    assert.ok(notes.warnings.some((w) => /First and third Saturdays/.test(w)));
    const forever = N.normalizeRecord({ title: "Market", start_date: "2026-12-05", start_time: "09:00", recurrence: "weekly" }, ctx);
    assert.ok(forever.warnings.some((w) => /repeat indefinitely/.test(w)));
  });

  await test("status: canceled / cancelled / postponed recognized", () => {
    assert.equal(N.normalizeRecord({ title: "X", start_date: "2026-12-12", start_time: "18:00", status: "Cancelled" }, ctx).draft.eventStatus, "canceled");
    const p = N.normalizeRecord({ title: "X", start_date: "2026-12-12", start_time: "18:00", status: "postponed" }, ctx);
    assert.equal(p.draft.eventStatus, "postponed");
    assert.ok(p.warnings.some((w) => /postponed/.test(w)));
  });

  await test("title similarity ignores years, 'annual', punctuation; unrelated titles score low", () => {
    assert.equal(D.titleSimilarity("The 2026 Dover Holiday Parade!", "Dover Holiday Parade"), 1);
    assert.equal(D.titleSimilarity("43rd Annual Swiss Festival", "Swiss Festival"), 1);
    assert.ok(D.titleSimilarity("Dover Christmas Parade", "Dover Holiday Parade") >= 0.6);
    assert.ok(D.titleSimilarity("Story Time", "Monster Truck Rally") < 0.3);
  });

  const base = N.normalizeRecord({ title: "Dover Holiday Parade", start_date: "2026-12-12", start_time: "18:00", venue: "Downtown Dover", city: "Dover", is_free: true, source_url: "https://example.org/parade" }, ctx).draft;
  const cand = (o: Partial<import("@/lib/event-import/duplicates").DupCandidate> = {}) => ({
    kind: "event" as const, id: "e1", title: "Dover Holiday Parade", startAt: D.draftTimes(base).startAt!, endAt: null, allDay: false, venue: "Downtown Dover", address: null, city: "Dover",
    sourceUrl: null, officialUrl: null, ticketUrl: null, recurring: false, status: "PUBLISHED", isFree: true, price: null, ...o,
  });

  await test("duplicates: exact match, same-day similar title, changed time = update, changed details, recurring series, unrelated", () => {
    assert.equal(D.findMatch(base, [cand()])?.kind, "duplicate");
    assert.equal(D.findMatch(base, [cand({ title: "Dover Christmas Parade", venue: null })])?.kind, "possible_duplicate");
    const moved = D.findMatch(base, [cand({ startAt: new Date(D.draftTimes(base).startAt!.getTime() - 3600_000) })]);
    assert.equal(moved?.kind, "update");
    assert.deepEqual(moved?.changes.map((c) => c.field), ["startAt"]);
    const priced = D.findMatch({ ...base, isFree: false, price: "$5" }, [cand()]);
    assert.equal(priced?.kind, "update");
    assert.deepEqual(priced?.changes.map((c) => c.field), ["admission"]);
    const otherDayByUrl = D.findMatch(base, [cand({ title: "Holiday Parade in Dover", venue: null, city: null, sourceUrl: "https://www.example.org/parade/?utm_source=x", startAt: new Date("2026-12-19T23:00:00Z") })]);
    assert.equal(otherDayByUrl?.kind, "update", "same source URL, date changed");
    assert.equal(D.findMatch(base, [cand({ recurring: true, startAt: new Date("2026-06-06T22:00:00Z") })])?.kind, "possible_duplicate");
    assert.equal(D.findMatch(base, [cand({ title: "Monster Truck Rally", venue: "Fairgrounds" })]), null);
    assert.equal(D.findMatch(base, [cand({ title: "Dover Holiday Parade", startAt: new Date("2027-12-11T23:00:00Z"), venue: null, city: "Bolivar" })]), null, "a year later in another town isn't a match");
  });

  await test("canceled: matched to the calendar event; queue items are only possible duplicates", () => {
    const c = D.findMatch({ ...base, eventStatus: "canceled" }, [cand()]);
    assert.equal(c?.kind, "canceled");
    assert.equal(c?.id, "e1");
    assert.equal(D.findMatch(base, [cand({ kind: "item", id: "i1", startAt: new Date("2026-12-19T23:00:00Z") })]), null);
  });

  await test("CSV template: header from the field list, three rows that pass validation", async () => {
    const { parseCsvRecords } = await import("@/lib/event-import/service");
    const p = parseCsvRecords(S.csvTemplate());
    assert.deepEqual(p.errors, []);
    assert.equal(p.records.length, 3);
    for (const rec of p.records) assert.deepEqual(N.normalizeRecord(rec, ctx).errors, [], JSON.stringify(rec).slice(0, 80));
    const story = N.normalizeRecord(p.records[2], ctx).draft;
    assert.deepEqual(story.recurrence, { freq: "WEEKLY", interval: 1, until: "2027-03-27", count: null });
    assert.match(parseCsvRecords("name,date\nX,2026-12-12").errors[0] ?? "", /^$/);
    assert.match(parseCsvRecords("when,where\n1,2").errors[0], /must be the column names, including “title”/);
    assert.match(parseCsvRecords("").errors[0], /empty/);
  });

  await test("JSON parsing: array or {events}; errors for bad JSON, wrong shape, too many", async () => {
    const { parseJsonRecords } = await import("@/lib/event-import/service");
    assert.equal(parseJsonRecords(JSON.stringify(S.EXAMPLE_REQUEST)).records.length, 3);
    assert.equal(parseJsonRecords(JSON.stringify(S.EXAMPLE_REQUEST)).source?.name, "Weekly AI event scan");
    assert.equal(parseJsonRecords("[{\"title\":\"x\"}]").records.length, 1);
    assert.match(parseJsonRecords("{oops").errors[0], /isn't valid JSON/);
    assert.match(parseJsonRecords("{\"items\":[]}").errors[0], /“events” array/);
    assert.match(parseJsonRecords("{\"events\":[]}").errors[0], /No events/);
    assert.match(parseJsonRecords(JSON.stringify({ events: Array.from({ length: 201 }, () => ({})) })).errors[0], /at most 200/);
    for (const e of S.EXAMPLE_EVENTS) assert.deepEqual(N.normalizeRecord(e, ctx).errors, []);
  });

  await test("JSON Schema lists required fields and every JSON field", () => {
    const schema = S.importJsonSchema("https://x/api/v1/events/import/") as { properties: { events: { items: { required: string[]; properties: Record<string, unknown> } } } };
    assert.deepEqual(schema.properties.events.items.required, ["title", "start_date"]);
    assert.ok("recurrence" in schema.properties.events.items.properties);
    assert.ok(!("recurrence_until" in schema.properties.events.items.properties));
  });

  // ───────────── Database ─────────────
  const { db } = await import("@/lib/db");
  const svc = await import("@/lib/event-import/service");
  const keys = await import("@/lib/event-import/api-keys");
  const { countListingEvents } = await import("@/lib/listing-limits");
  const cleanup = async () => {
    await db.eventImportBatch.deleteMany({ where: { sourceName: { startsWith: MARK } } });
    await db.event.deleteMany({ where: { title: { startsWith: MARK } } });
    await db.eventImportApiKey.deleteMany({ where: { name: { startsWith: MARK } } });
  };
  await cleanup();
  const admin = await db.user.findFirst({ where: { role: "ADMIN" }, select: { id: true } });
  const biz = await db.business.findFirst({ where: { deletedAt: null, status: "PUBLISHED" }, select: { id: true, name: true, slug: true } });
  const ev = (title: string, o: Record<string, unknown> = {}) => ({ title: `${MARK} ${title}`, start_date: "2027-01-16", start_time: "18:00", venue: "Tuscora Park", city: "New Philadelphia", is_free: true, category: "Festivals & Fairs", organizer: "Test Org", source_url: `https://example.org/${encodeURIComponent(title)}`, short_description: "Test.", ...o });

  try {
    await test("staging: same-batch duplicate, invalid rows kept with errors, summary counts; nothing published", async () => {
      const r = await svc.stageImport({ method: "JSON", source: { name: `${MARK} batch 1` }, createdById: admin!.id, records: [
        ev("Winter Fest", { external_id: "wf-1", business: biz?.slug }),
        ev("Winter Fest", { external_id: "wf-1", business: biz?.slug }),
        ev("Ice Show", { start_time: "" }),
        ev("Story Hour", { start_date: "2027-01-17", start_time: "10:00", venue: "Library", is_free: "", category: "" }),
      ] });
      assert.deepEqual(r.items.map((i) => i.flag), ["ready", "duplicate", "invalid", "needs_info"]);
      assert.equal(r.items[1].duplicate_of?.type, "queued_import");
      assert.equal(r.items[1].duplicate_of?.id, r.items[0].item_id);
      assert.equal(r.summary.submitted, 4);
      assert.equal(r.summary.new_events, 2);
      assert.equal(r.summary.invalid, 1);
      assert.equal(await db.event.count({ where: { title: { startsWith: MARK } } }), 0, "nothing published by staging");
      const batch = await db.eventImportBatch.findUnique({ where: { id: r.batchId } });
      assert.equal(batch?.submitted, 4);
      assert.equal(batch?.invalid, 1);
    });

    await test("approval: published event with import details; never counts toward the business's event limit", async () => {
      const item = await db.eventImportItem.findFirst({ where: { title: `${MARK} Winter Fest`, flag: "ready" } });
      const before = biz ? await countListingEvents(biz.id) : 0;
      const r = await svc.approveItem(item!.id, admin!.id);
      assert.ok(r.ok, !r.ok ? r.error : "");
      const e = await db.event.findUnique({ where: { id: (r as { eventId: string }).eventId } });
      assert.equal(e?.status, "PUBLISHED");
      assert.ok(e?.importedAt);
      assert.equal(e?.city, "New Philadelphia");
      assert.equal(e?.sourceUrl, "https://example.org/Winter%20Fest");
      assert.equal(e?.imageUrl, null);
      assert.equal(e?.description, "<p>Test.</p>");
      if (biz) {
        assert.equal(e?.businessId, biz.id);
        assert.equal(await countListingEvents(biz.id), before, "imported event not counted");
      }
      const again = await svc.approveItem(item!.id, admin!.id);
      assert.equal(again.ok, false);
    });

    await test("bulk approval refuses duplicates and invalid rows; needs-info rows can be approved", async () => {
      const items = await db.eventImportItem.findMany({ where: { title: { startsWith: MARK }, status: "PENDING" }, orderBy: { position: "asc" } });
      const out = await Promise.all(items.map((i) => svc.approveItem(i.id, admin!.id)));
      const byTitle = Object.fromEntries(items.map((i, k) => [`${i.flag}`, out[k]]));
      assert.equal(byTitle.duplicate.ok, false);
      assert.equal(byTitle.invalid.ok, false);
      assert.equal(byTitle.needs_info.ok, true);
      const e = await db.event.findFirst({ where: { title: `${MARK} Story Hour` } });
      assert.equal(e?.isFree, false);
      assert.equal(e?.price, null, "unknown admission stays unknown");
    });

    await test("re-import: same event flagged as duplicate of the published event; changed time flagged as update", async () => {
      const r = await svc.stageImport({ method: "API", source: { name: `${MARK} batch 2` }, records: [
        ev("Winter Fest", { external_id: "wf-1" }),
        ev("Story Hour", { start_date: "2027-01-17", start_time: "11:00", venue: "Library", is_free: "", category: "" }),
      ] });
      assert.deepEqual(r.items.map((i) => i.flag), ["duplicate", "update"]);
      assert.equal(r.items[0].duplicate_of?.type, "event");
    });

    await test("apply changes only on explicit admin action, only chosen fields", async () => {
      const item = await db.eventImportItem.findFirst({ where: { title: `${MARK} Story Hour`, flag: "update", status: "PENDING" } });
      const e0 = await db.event.findFirst({ where: { title: `${MARK} Story Hour` } });
      assert.equal(new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", hour12: false }).format(e0!.startAt), "10", "not changed by staging");
      const bad = await svc.approveItem(item!.id, admin!.id);
      assert.equal(bad.ok, false, "an update can't be bulk-approved as a new event");
      const r = await svc.applyToExisting(item!.id, admin!.id, ["startAt"]);
      assert.ok(r.ok);
      const e1 = await db.event.findUnique({ where: { id: e0!.id } });
      assert.equal(new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", hour12: false }).format(e1!.startAt), "11");
      assert.equal(e1!.title, e0!.title);
      assert.equal((await db.eventImportItem.findUnique({ where: { id: item!.id } }))?.status, "MERGED");
    });

    await test("cancellation: flagged, matched, unpublished only when the admin chooses", async () => {
      const r = await svc.stageImport({ method: "API", source: { name: `${MARK} batch 3` }, records: [ev("Winter Fest", { external_id: "wf-1", status: "canceled" }), ev("Never Listed", { status: "canceled" })] });
      assert.deepEqual(r.items.map((i) => i.flag), ["canceled", "canceled"]);
      assert.ok(r.items[1].errors.some((e) => /isn't on the calendar/.test(e)));
      const e = await db.event.findFirst({ where: { title: `${MARK} Winter Fest` } });
      assert.equal(e?.status, "PUBLISHED");
      assert.equal((await svc.approveItem(r.items[0].item_id!, admin!.id)).ok, false);
      const c = await svc.applyToExisting(r.items[0].item_id!, admin!.id, "cancel");
      assert.ok(c.ok);
      assert.equal((await db.event.findUnique({ where: { id: e!.id } }))?.status, "UNPUBLISHED");
    });

    await test("editing a queued item re-checks it (invalid → ready); reject and reopen", async () => {
      const item = await db.eventImportItem.findFirst({ where: { title: `${MARK} Ice Show`, status: "PENDING" } });
      assert.equal(item?.flag, "invalid");
      const draft = { ...(item!.data as object), startTime: "19:30" } as import("@/lib/event-import/normalize").ImportDraft;
      const ev2 = await svc.recheckItem(item!.id, draft);
      assert.deepEqual(ev2.errors, []);
      assert.equal(ev2.flag, "ready");
      assert.ok((await svc.rejectItem(item!.id, admin!.id, "Test")).ok);
      assert.equal((await svc.rejectItem(item!.id, admin!.id, "Test")).ok, false);
      assert.ok(await svc.reopenItem(item!.id));
    });

    await test("API keys: only a hash is stored; valid, malformed, unknown and revoked keys", async () => {
      const k = await keys.createApiKey(`${MARK} key`, admin!.id);
      assert.match(k.key, /^tcc_ev_[a-z0-9]{8}_[A-Za-z0-9_-]{43}$/);
      const row = await db.eventImportApiKey.findUnique({ where: { id: k.id } });
      assert.notEqual(row?.keyHash, k.key);
      assert.ok(!JSON.stringify(row).includes(k.key.slice(17)));
      assert.equal((await keys.authenticateApiKey(k.key, "1.2.3.4")).ok, true);
      assert.equal((await db.eventImportApiKey.findUnique({ where: { id: k.id } }))?.requestCount, 1);
      const bad = await keys.authenticateApiKey("nope", null);
      assert.equal(bad.ok ? "" : bad.code, "invalid_key");
      const unknown = await keys.authenticateApiKey(k.key.slice(0, -1) + (k.key.endsWith("A") ? "B" : "A"), null);
      assert.equal(unknown.ok ? "" : unknown.code, "invalid_key");
      assert.equal((await keys.authenticateApiKey(null, null)).ok ? "" : "missing", "missing");
      assert.ok(await keys.revokeApiKey(k.id));
      const rev = await keys.authenticateApiKey(k.key, null);
      assert.equal(rev.ok ? "" : rev.code, "revoked_key");
    });
  } finally {
    if (!process.env.KEEP) await cleanup();
    await db.$disconnect();
  }
  console.log(results.join("\n"));
  console.log(failed ? `${failed} FAILED` : `All ${results.length} event import tests passed`);
  process.exit(failed ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(1); });
