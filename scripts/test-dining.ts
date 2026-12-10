/**
 * T County Dining Guide tests.
 *
 *   DATABASE_URL=postgresql://tcs:tcs@localhost:5432/tcs NO_PROXY=127.0.0.1,localhost npx tsx --conditions=react-server scripts/test-dining.ts
 *
 * Unit: hours (regular, split, overnight, 24 hours, holiday closures, special hours, DST, unknown, stale,
 * temporarily/permanently closed); offers (Kids Eat Free eligibility, day/time windows incl. past midnight,
 * expired, unverified, overdue, disputed, several per restaurant, conditions text); picker (filters, empty-result
 * explanations, repeat avoidance, uniform selection unaffected by membership/sponsorship); county check; import
 * normalization (Apify hours text, categories, price) and business matching.
 * Database (cleaned up after): CSV staging (duplicates within a file, already-queued places, closed/outside/low-rated
 * skips, new places with few reviews kept), approval creating an unclaimed listing, matching an existing business
 * (no duplicate, empty fields filled, conflicting owner info flagged and kept), Apify flow against a mock (nothing
 * runs before approval, spending cap sent, failed runs stage nothing), public submissions and offer reports.
 */
import http from "node:http";
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";

process.env.APP_URL ||= "http://localhost:3000";
process.env.AUTH_SECRET ||= "test-secret";
const results: string[] = [];
let failed = 0;
async function test(name: string, fn: () => Promise<void> | void) {
  try { await fn(); results.push(`PASS ${name}`); } catch (e) { failed++; results.push(`FAIL ${name}: ${(e as Error).message.split("\n").slice(0, 6).join(" | ")}`); }
}

// ── mock Apify ──
type Call = { method: string; url: string; body: string };
const calls: Call[] = [];
let runStatus = "RUNNING";
let datasetItems: unknown[] = [];
const apify = http.createServer((req, res) => {
  let body = "";
  req.on("data", (c) => (body += c));
  req.on("end", () => {
    calls.push({ method: req.method!, url: req.url!, body });
    const json = (o: unknown) => res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(o));
    if (req.method === "POST" && req.url!.includes("/runs")) return json({ data: { id: `run${calls.length}`, status: "READY", defaultDatasetId: `ds${calls.length}` } });
    if (req.url!.startsWith("/v2/actor-runs/")) return json({ data: { id: "x", status: runStatus, defaultDatasetId: "ds1", usageTotalUsd: 0.42 } });
    if (req.url!.startsWith("/v2/datasets/")) return json(datasetItems);
    res.writeHead(404).end();
  });
});

const TAG = `zzdining${Date.now().toString(36)}`;

async function main() {
  await new Promise<void>((r) => apify.listen(0, "127.0.0.1", () => r()));
  process.env.APIFY_API_BASE = `http://127.0.0.1:${(apify.address() as AddressInfo).port}`;
  const H = await import("@/lib/dining/hours");
  const P = await import("@/lib/dining/promos");
  const K = await import("@/lib/dining/picker-core");
  const C = await import("@/lib/dining/county");
  const N = await import("@/lib/dining/import-normalize");

  const now = new Date("2026-12-10T17:00:00Z"); // Thursday noon in New York
  const day = (status: string, periods: [string, string][] = []) => ({ status, periods: periods.map(([open, close]) => ({ open, close })) });
  const week = (d: Record<string, ReturnType<typeof day>>, special: unknown[] = []) => ({
    version: 1, special, weatherDependent: false,
    days: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((k) => ({ day: k, ...(d[k] ?? day("unknown")) })),
  });
  const prof = (schedule: unknown, extra: Partial<{ hoursVerifiedAt: Date | null; operatingStatus: string; reopensOn: string | null }> = {}) => ({
    schedule, hoursVerifiedAt: new Date("2026-12-01T12:00:00Z"), operatingStatus: "operational", reopensOn: null, ...extra,
  });
  const at = (date: string, time: string) => H.momentAt(date, time)!;
  const open = (p: ReturnType<typeof prof>, date: string, time: string) => H.openAt(p, at(date, time), 180, now);

  // ───────────── hours ─────────────
  await test("hours: regular hours, closed days and unknown days", () => {
    const p = prof(week({ Thu: day("open", [["11:00", "21:00"]]), Mon: day("closed") }));
    assert.equal(open(p, "2026-12-10", "12:00").open, true);
    assert.equal(open(p, "2026-12-10", "10:59").open, false);
    assert.equal(open(p, "2026-12-10", "21:00").open, false, "closing time itself is closed");
    const mon = open(p, "2026-12-14", "12:00");
    assert.equal(mon.open, false); assert.equal(!mon.open && mon.reason, "closed");
    const tue = open(p, "2026-12-15", "12:00");
    assert.equal(!tue.open && tue.reason, "unknown_hours", "unknown day never counts as open");
  });

  await test("hours: split hours (lunch and dinner)", () => {
    const p = prof(week({ Thu: day("open", [["11:00", "14:00"], ["17:00", "21:00"]]) }));
    assert.equal(open(p, "2026-12-10", "13:30").open, true);
    assert.equal(open(p, "2026-12-10", "15:30").open, false, "gap between periods");
    assert.equal(open(p, "2026-12-10", "18:00").open, true);
  });

  await test("hours: overnight hours carry into the next morning, not the next night", () => {
    const p = prof(week({ Fri: day("open", [["17:00", "02:00"]]), Sat: day("closed") }));
    assert.equal(open(p, "2026-12-11", "23:30").open, true);
    const sat1am = open(p, "2026-12-12", "01:30");
    assert.equal(sat1am.open, true, "Friday's hours still running at 1:30 AM Saturday");
    assert.equal(sat1am.open && sat1am.closes, "02:00");
    assert.equal(open(p, "2026-12-12", "02:30").open, false);
    assert.equal(open(p, "2026-12-12", "20:00").open, false, "Saturday itself is closed");
  });

  await test("hours: open 24 hours", () => {
    const all = Object.fromEntries(["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((k) => [k, day("open", [["00:00", "23:59"]])]));
    const p = prof(week(all));
    assert.equal(open(p, "2026-12-10", "03:00").open, true);
    assert.equal(open(p, "2026-12-10", "23:59").open, true);
    const lbl = H.openLabel(open(p, "2026-12-10", "12:00"));
    assert.equal(lbl, "Open all day");
  });

  await test("hours: holiday closure and special hours override the weekly schedule", () => {
    const p = prof(week({ Fri: day("open", [["07:00", "21:00"]]), Thu: day("open", [["07:00", "21:00"]]) }, [
      { date: "2026-12-25", status: "closed", note: "Christmas Day" },
      { date: "2026-12-24", status: "open", periods: [{ open: "07:00", close: "14:00" }], note: "Christmas Eve" },
    ]));
    const xmas = open(p, "2026-12-25", "12:00");
    assert.equal(!xmas.open && xmas.reason, "closed_special");
    assert.equal(open(p, "2026-12-24", "13:00").open, true);
    const eve = open(p, "2026-12-24", "15:00");
    assert.equal(eve.open, false, "special hours end early");
    assert.equal(open(p, "2027-01-01", "12:00").open, true, "a normal Friday");
  });

  await test("hours: daylight saving time (New York wall clock on both sides of the change)", () => {
    const p = prof(week({ Sat: day("open", [["07:00", "21:00"]]), Sun: day("open", [["07:00", "21:00"]]) }));
    const before = H.nyMoment(new Date("2026-03-07T11:30:00Z")); // 6:30 AM EST
    const after = H.nyMoment(new Date("2026-03-08T11:30:00Z")); // 7:30 AM EDT
    assert.deepEqual(before, { date: "2026-03-07", minutes: 6 * 60 + 30 });
    assert.deepEqual(after, { date: "2026-03-08", minutes: 7 * 60 + 30 });
    assert.equal(H.openAt(p, before, 180, new Date("2026-03-07T12:00:00Z")).open, false);
    assert.equal(H.openAt(p, after, 180, new Date("2026-03-08T12:00:00Z")).open, true);
    const fallBack = H.nyMoment(new Date("2026-11-01T06:30:00Z")); // 1:30 AM EST (second time)
    assert.equal(fallBack.date, "2026-11-01"); assert.equal(fallBack.minutes, 90);
  });

  await test("hours: stale, missing, temporarily and permanently closed never count as open", () => {
    const sched = week({ Thu: day("open", [["00:00", "23:59"]]) });
    const stale = H.openAt(prof(sched, { hoursVerifiedAt: new Date("2026-01-01T12:00:00Z") }), at("2026-12-10", "12:00"), 180, now);
    assert.equal(!stale.open && stale.reason, "stale_hours");
    const none = H.openAt(prof(sched, { hoursVerifiedAt: null }), at("2026-12-10", "12:00"), 180, now);
    assert.equal(!none.open && none.reason, "unknown_hours");
    const noSched = H.openAt(prof(null), at("2026-12-10", "12:00"), 180, now);
    assert.equal(!noSched.open && noSched.reason, "unknown_hours");
    const temp = H.openAt(prof(sched, { operatingStatus: "temporarily_closed" }), at("2026-12-10", "12:00"), 180, now);
    assert.equal(!temp.open && temp.reason, "temporarily_closed");
    const reopened = H.openAt(prof(sched, { operatingStatus: "temporarily_closed", reopensOn: "2026-12-10" }), at("2026-12-10", "12:00"), 180, now);
    assert.equal(reopened.open, true, "reopening date reached");
    const perm = H.openAt(prof(sched, { operatingStatus: "permanently_closed" }), at("2026-12-10", "12:00"), 180, now);
    assert.equal(!perm.open && perm.reason, "permanently_closed");
  });

  // ───────────── offers ─────────────
  const promo = (o: Partial<import("@/lib/dining/picker-core").GuidePromo> = {}) => ({
    id: `p${Math.random()}`, diningCategory: "kids_eat_free", status: "APPROVED", deletedAt: null,
    startsAt: new Date("2026-01-01T12:00:00Z"), endsAt: null, recurring: true, daysOfWeek: ["Tue"], startTime: "16:00", endTime: "20:00",
    excludedDates: [], verificationStatus: "verified", lastVerifiedAt: new Date("2026-12-01T12:00:00Z"), reverifyDays: null, ...o,
  });

  await test("offers: Kids Eat Free valid only on its days and times", () => {
    const p = promo();
    assert.equal(P.usableAt(p, at("2026-12-15", "17:00"), 30, now), true, "Tuesday 5 PM");
    assert.equal(P.usableAt(p, at("2026-12-15", "15:59"), 30, now), false, "before it starts");
    assert.equal(P.usableAt(p, at("2026-12-15", "20:00"), 30, now), false, "end time is exclusive");
    assert.equal(P.usableAt(p, at("2026-12-16", "17:00"), 30, now), false, "Wednesday");
    assert.equal(P.usableOn(p, "2026-12-15", 30, now), true);
    assert.equal(P.usableAt(promo({ excludedDates: ["2026-12-15"] }), at("2026-12-15", "17:00"), 30, now), false, "excluded date");
  });

  await test("offers: windows past midnight", () => {
    const p = promo({ diningCategory: "happy_hour", daysOfWeek: ["Fri"], startTime: "22:00", endTime: "01:00" });
    assert.equal(P.usableAt(p, at("2026-12-11", "23:00"), 30, now), true);
    assert.equal(P.usableAt(p, at("2026-12-12", "00:30"), 30, now), true, "Friday's window into Saturday");
    assert.equal(P.usableAt(p, at("2026-12-13", "00:30"), 30, now), false, "Saturday night is not Friday");
  });

  await test("offers: expired, unverified, overdue, disputed and unpublished are never usable", () => {
    const t = at("2026-12-15", "17:00");
    assert.equal(P.promoState(promo({ endsAt: new Date("2026-12-01T12:00:00Z") }), 30, now), "expired");
    assert.equal(P.usableAt(promo({ endsAt: new Date("2026-12-01T12:00:00Z") }), t, 30, now), false);
    assert.equal(P.promoState(promo({ verificationStatus: "unverified", lastVerifiedAt: null }), 30, now), "unverified");
    assert.equal(P.usableAt(promo({ verificationStatus: "unverified" }), t, 30, now), false);
    const old = promo({ lastVerifiedAt: new Date("2026-10-01T12:00:00Z") });
    assert.equal(P.promoState(old, 30, now), "overdue", "recurring, verified 70 days ago, 30-day rule");
    assert.equal(P.usableAt(old, t, 30, now), false);
    assert.equal(P.promoState(old, 90, now), "active", "the period is configurable");
    assert.equal(P.promoState(promo({ lastVerifiedAt: new Date("2026-10-01T12:00:00Z"), reverifyDays: 120 }), 30, now), "active", "per-offer override");
    assert.equal(P.promoState(promo({ verificationStatus: "needs_reverification" }), 30, now), "overdue");
    assert.equal(P.promoState(promo({ verificationStatus: "disputed" }), 30, now), "disputed");
    assert.equal(P.promoState(promo({ status: "PENDING" }), 30, now), "inactive", "AI-found offers wait for approval");
    assert.equal(P.promoState(promo({ deletedAt: new Date() }), 30, now), "inactive");
    const oneTime = promo({ recurring: false, daysOfWeek: [], startsAt: new Date("2026-12-12T05:00:00Z"), endsAt: new Date("2026-12-13T04:59:00Z"), startTime: null, endTime: null, lastVerifiedAt: new Date("2026-06-01T12:00:00Z") });
    assert.equal(P.usableOn(oneTime, "2026-12-12", 30, now), true, "one-time offers don't need re-verification");
    assert.equal(P.usableOn(oneTime, "2026-12-13", 30, now), false);
  });

  await test("offers: conditions are always spelled out; missing kids details are reported", () => {
    const c = P.conditionsList({ isFree: true, minAge: null, maxAge: 12, adultPurchaseRequired: true, adultPurchaseNote: "one adult entrée", kidsPerAdult: 2, serviceRestriction: "dine_in_only", terms: "Kids menu only", holidayExclusions: "Holidays" });
    assert.deepEqual(c, ["Ages 12 and under", "Requires an adult purchase: one adult entrée", "2 children per paying adult", "Dine-in only", "Not valid: Holidays", "Kids menu only"]);
    const miss = P.missingKidsDetails({ diningCategory: "kids_eat_free", isFree: null, minAge: null, maxAge: null, adultPurchaseRequired: null, adultPurchaseNote: null, kidsPerAdult: null, serviceRestriction: null, terms: null, holidayExclusions: null });
    assert.equal(miss.length, 3);
    assert.equal(P.daysText({ recurring: true, daysOfWeek: ["Tue"], startsAt: now, endsAt: null }), "Tuesdays");
    assert.equal(P.daysText({ recurring: true, daysOfWeek: ["Mon", "Tue", "Wed", "Thu", "Fri"], startsAt: now, endsAt: null }), "Weekdays");
  });

  // ───────────── picker ─────────────
  const everyday = week(Object.fromEntries(["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((k) => [k, day("open", [["07:00", "22:00"]])])));
  const rest = (id: string, o: Partial<import("@/lib/dining/picker-core").GuideRestaurant["profile"]> = {}, extra: Partial<import("@/lib/dining/picker-core").GuideRestaurant> = {}) => ({
    id, name: id, city: "Dover", lat: 40.52, lng: -81.47, promos: [],
    profile: { ...prof(everyday), cuisines: ["pizza"], priceLevel: 1, meals: [], pickerEligible: true, dineIn: true, takeout: true, outdoorSeating: null, familyFriendly: true, dateNight: null, quickBite: null, locallyOwned: true, ...o },
    ...extra,
  });
  const opt = { hoursMaxAgeDays: 180, reverifyDays: 30, now };
  const q = (o: Partial<import("@/lib/dining/picker-core").PickerQuery> = {}) => ({ meal: "any" as const, cuisine: "any", location: { type: "any" as const }, at: at("2026-12-10", "18:00"), budget: null, features: [], ...o });

  await test("picker: only restaurants confirmed open at the chosen time; no closed fallback", () => {
    const list = [rest("a"), rest("b", { schedule: null }), rest("c", { operatingStatus: "permanently_closed" }), rest("d", { pickerEligible: false })];
    const r = K.filterRestaurants(list, q(), opt);
    assert.deepEqual(r.matches.map((x) => x.id), ["a"]);
    const late = K.filterRestaurants(list, q({ at: at("2026-12-10", "23:30") }), opt);
    assert.equal(late.matches.length, 0);
    assert.equal(late.empty?.stage, "open");
    assert.match(late.empty!.message, /none are confirmed open/);
  });

  await test("picker: filters (community, near me, cuisine family, budget, extras, meals) and explanations", () => {
    const list = [
      rest("pizza-dover"), rest("sushi-np", { cuisines: ["japanese"], priceLevel: 2 }, { city: "New Philadelphia", lat: 40.49, lng: -81.44 }),
      rest("brk", { cuisines: ["american"], meals: ["breakfast"] }, { city: "Sugarcreek", lat: 40.503, lng: -81.64 }),
    ];
    assert.deepEqual(K.filterRestaurants(list, q({ location: { type: "community", name: "New Philadelphia" } }), opt).matches.map((x) => x.id), ["sushi-np"]);
    assert.deepEqual(K.filterRestaurants(list, q({ cuisine: "asian" }), opt).matches.map((x) => x.id), ["sushi-np"], "Asian includes Japanese");
    assert.deepEqual(K.filterRestaurants(list, q({ budget: 2 }), opt).matches.map((x) => x.id), ["sushi-np"]);
    const near = K.filterRestaurants(list, q({ location: { type: "near", lat: 40.52, lng: -81.47, miles: 3 } }), opt).matches.map((x) => x.id).sort();
    assert.deepEqual(near, ["pizza-dover", "sushi-np"]);
    assert.deepEqual(K.filterRestaurants(list, q({ meal: "breakfast", at: at("2026-12-10", "08:00") }), opt).matches.map((x) => x.id).sort(), ["brk", "pizza-dover", "sushi-np"], "untagged places count inside the breakfast window");
    assert.deepEqual(K.filterRestaurants(list, q({ meal: "breakfast", at: at("2026-12-10", "18:00") }), opt).matches.map((x) => x.id), ["brk"], "only tagged places serve breakfast at dinnertime");
    const none = K.filterRestaurants(list, q({ cuisine: "mexican", location: { type: "community", name: "Dover" } }), opt);
    assert.equal(none.empty?.stage, "cuisine"); assert.match(none.empty!.message, /Mexican restaurants in Dover/);
    const zoar = K.filterRestaurants(list, q({ location: { type: "community", name: "Zoar" } }), opt);
    assert.equal(zoar.empty?.stage, "location");
  });

  await test("picker: Kids Eat Free / specials filters need a verified offer valid at that day and time", () => {
    const kef = promo({ daysOfWeek: ["Thu"], startTime: "16:00", endTime: "20:00" });
    const list = [rest("with", {}, { promos: [kef] }), rest("expired", {}, { promos: [promo({ daysOfWeek: ["Thu"], endsAt: new Date("2026-12-01T12:00:00Z") })] }), rest("unverified", {}, { promos: [promo({ daysOfWeek: ["Thu"], verificationStatus: "unverified" })] }), rest("none")];
    assert.deepEqual(K.filterRestaurants(list, q({ features: ["kef"] }), opt).matches.map((x) => x.id), ["with"]);
    assert.equal(K.filterRestaurants(list, q({ features: ["kef"], at: at("2026-12-10", "21:00") }), opt).matches.length, 0, "outside the offer window");
    assert.equal(K.filterRestaurants(list, q({ features: ["specials"] }), opt).matches.length, 0, "a kids offer is not a daily special");
    const multi = rest("multi", {}, { promos: [promo({ daysOfWeek: ["Mon"] }), promo({ diningCategory: "daily_special", daysOfWeek: ["Thu"], startTime: null, endTime: null })] });
    assert.deepEqual(K.filterRestaurants([multi], q({ features: ["specials"] }), opt).matches.map((x) => x.id), ["multi"], "several offers per restaurant");
    assert.equal(K.filterRestaurants([multi], q({ features: ["kef"] }), opt).matches.length, 0);
  });

  await test("picker: no repeats until every match was shown, then a new cycle", () => {
    const m = ["a", "b", "c"].map((id) => ({ id }));
    const seen: string[] = [];
    for (let i = 0; i < 3; i++) { const r = K.pickOne(m, seen); assert.ok(r.pick && !seen.includes(r.pick.id)); assert.equal(r.exhausted, false); seen.push(r.pick!.id); }
    const again = K.pickOne(m, seen);
    assert.equal(again.exhausted, true); assert.ok(again.pick);
    assert.deepEqual(K.pickOne([], []), { pick: null, exhausted: false });
  });

  await test("picker: fair, uniform selection; membership and sponsorship are not inputs", () => {
    const m = Array.from({ length: 5 }, (_, i) => ({ id: `r${i}`, premium: i === 0, sponsor: i === 1 }));
    const counts = new Map<string, number>();
    let seed = 7;
    const rng = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 20000; i++) { const p = K.pickOne(m, [], rng).pick!; counts.set(p.id, (counts.get(p.id) ?? 0) + 1); }
    for (const v of counts.values()) assert.ok(Math.abs(v - 4000) < 300, `count ${v} should be ~4000`);
    // The filter never reads plan/sponsor/featured fields: a premium + sponsored restaurant that is closed is still excluded.
    const r = K.filterRestaurants([rest("premium", { schedule: null }, { isFeatured: true, plan: "premium", sponsored: true } as never)], q(), opt);
    assert.equal(r.matches.length, 0);
  });

  // ───────────── county + import normalization ─────────────
  await test("county: by map location (inside, near the line, outside, unknown)", () => {
    assert.equal(C.countyCheck(40.4898, -81.4457), "inside", "New Philadelphia");
    assert.equal(C.countyCheck(40.5206, -81.474), "inside", "Dover");
    assert.equal(C.countyCheck(40.7989, -81.3784), "outside", "Canton");
    assert.equal(C.countyCheck(40.27, -81.33), "border", "beside the eastern line");
    assert.equal(C.countyCheck(null, null), "unknown");
    assert.ok(Math.abs(C.milesBetween({ lat: 40.4898, lng: -81.4457 }, { lat: 40.5206, lng: -81.474 }) - 2.6) < 0.3);
  });

  await test("import: Google hours text is read exactly or left unknown", () => {
    assert.deepEqual(N.parseHoursText("11 AM to 9 PM"), { status: "open", periods: [{ open: "11:00", close: "21:00" }] });
    assert.deepEqual(N.parseHoursText("11 AM to 2 PM, 5 to 9 PM"), { status: "open", periods: [{ open: "11:00", close: "14:00" }, { open: "17:00", close: "21:00" }] });
    assert.deepEqual(N.parseHoursText("11:30 AM–2 AM"), { status: "open", periods: [{ open: "11:30", close: "02:00" }] });
    assert.deepEqual(N.parseHoursText("Closed"), { status: "closed", periods: [] });
    assert.deepEqual(N.parseHoursText("Open 24 hours"), { status: "open", periods: [{ open: "00:00", close: "23:59" }] });
    assert.equal(N.parseHoursText("Hours might differ"), null);
    assert.equal(N.parseHoursText("11 to 9"), null, "never guesses AM/PM");
    const s = N.scheduleFromOpeningHours([{ day: "Monday", hours: "Closed" }, { day: "Tuesday", hours: "7 AM to 2 PM" }, { day: "Wednesday", hours: "???" }]);
    assert.equal(s!.days.find((d) => d.day === "Mon")!.status, "closed");
    assert.equal(s!.days.find((d) => d.day === "Wed")!.status, "unknown");
    assert.equal(s!.days.find((d) => d.day === "Sun")!.status, "unknown");
  });

  await test("import: Apify result normalization (cuisines, price, services, closures, chains)", () => {
    const r = N.fromApify({
      title: "Uncle Joe's Pizza", categoryName: "Pizza restaurant", categories: ["Pizza restaurant", "Greek restaurant"], address: "123 W 3rd St, Dover, OH 44622",
      street: "123 W 3rd St", city: "Dover", postalCode: "44622", state: "Ohio", location: { lat: 40.52, lng: -81.474 }, phone: "(330) 555-0100", website: "https://joes.example",
      price: "$10–20", totalScore: 4.6, reviewsCount: 210, placeId: "ChIJtest1", url: "https://www.google.com/maps/place/?q=place_id:ChIJtest1",
      openingHours: [{ day: "Monday", hours: "11 AM to 9 PM" }], additionalInfo: { "Service options": [{ "Dine-in": true }, { Takeout: true }, { Delivery: false }], Children: [{ "Good for kids": true }] },
    })!;
    assert.deepEqual(r.cuisines, ["pizza", "mediterranean"]);
    assert.equal(r.restaurantType, "pizzeria"); assert.equal(r.priceLevel, 1); assert.equal(r.state, "OH");
    assert.equal(r.dineIn, true); assert.equal(r.delivery, false); assert.equal(r.familyFriendly, true); assert.equal(r.outdoorSeating, null, "unknown stays unknown");
    assert.equal(r.countyCheck, "inside"); assert.equal(r.phone, "(330) 555-0100");
    assert.equal(N.fromApify({ title: "X", permanentlyClosed: true })!.operatingStatus, "permanently_closed");
    assert.equal(N.fromApify({ title: "McDonald's" })!.locallyOwned, false);
    assert.equal(N.fromApify({ title: "Main Street Diner" })!.locallyOwned, null, "not assumed local");
  });

  await test("import: matching existing businesses (Place ID, phone, address, name)", () => {
    const ex = [
      { id: "b1", name: "Uncle Joe's Pizza", address: "123 West 3rd Street", city: "Dover", phone: "330-555-0100", googlePlaceId: null },
      { id: "b2", name: "Other Place", address: "9 Main St", city: "Dover", phone: null, googlePlaceId: "ChIJother" },
    ];
    assert.deepEqual(N.matchBusiness({ name: "Anything", address: null, city: null, phone: null, googlePlaceId: "ChIJother" }, ex), { type: "match", businessId: "b2", reason: "Same Google Place ID" });
    assert.equal(N.matchBusiness({ name: "Uncle Joes Pizza", address: null, city: "Dover", phone: "(330) 555-0100", googlePlaceId: null }, ex).type, "match");
    assert.equal(N.matchBusiness({ name: "Uncle Joe's", address: "123 W 3rd St", city: "Dover", phone: null, googlePlaceId: null }, ex).type, "match");
    assert.equal(N.matchBusiness({ name: "Totally Different Cafe", address: "123 W 3rd St", city: "Dover", phone: null, googlePlaceId: null }, ex).type, "possible_match");
    assert.equal(N.matchBusiness({ name: "Brand New Grill", address: "1 Elm", city: "Zoar", phone: null, googlePlaceId: null }, ex).type, "new");
  });

  // ───────────── picker request + offer views ─────────────
  const Q = await import("@/lib/dining/picker-query");
  const V = await import("@/lib/dining/offer-views");
  await test("picker request: times, near-me rounding, unsafe input ignored, Surprise Me ignores filters", () => {
    const base = Q.readPickBody({ meal: "dinner", cuisine: "Pizza", location: "near", lat: 40.523456, lng: -81.476543, miles: 500, when: "later", time: "18:30", budget: 2, features: ["kef", "bogus"], seen: ["abc12345", "<script>"] }, now, 10);
    assert.equal(base.error, undefined);
    assert.deepEqual(base.query.location, { type: "near", lat: 40.52, lng: -81.48, miles: 50 });
    assert.deepEqual(base.query.at, { date: "2026-12-10", minutes: 18 * 60 + 30 });
    assert.equal(base.query.cuisine, "pizza"); assert.equal(base.query.budget, 2);
    assert.deepEqual(base.query.features, ["kef"]); assert.deepEqual(base.seen, ["abc12345"]);
    assert.match(Q.readPickBody({ when: "later", time: "09:00" }, now).error ?? "", /already passed/);
    assert.deepEqual(Q.readPickBody({ when: "tomorrow", meal: "breakfast" }, now).query.at, { date: "2026-12-11", minutes: 8 * 60 + 30 });
    assert.match(Q.readPickBody({ when: "date", date: "2026-12-01", time: "12:00" }, now).error ?? "", /hasn't passed/);
    const sur = Q.readPickBody({ mode: "surprise", meal: "dinner", cuisine: "pizza", budget: 3, features: ["kef"], when: "tomorrow" }, now);
    assert.equal(sur.query.meal, "any"); assert.equal(sur.query.cuisine, "any"); assert.equal(sur.query.budget, null);
    assert.deepEqual(sur.query.features, []); assert.deepEqual(sur.query.at, { date: "2026-12-10", minutes: 12 * 60 }, "Surprise Me is always right now");
  });

  await test("offer views: today, weekday, weekend, all; time-of-day overlap incl. past midnight", () => {
    assert.deepEqual(V.viewDates("today", now), ["2026-12-10"]);
    assert.deepEqual(V.viewDates("Thu", now), ["2026-12-10"]);
    assert.deepEqual(V.viewDates("Mon", now), ["2026-12-14"]);
    assert.deepEqual(V.viewDates("weekend", now), ["2026-12-11", "2026-12-12", "2026-12-13"]);
    assert.equal(V.viewDates("all", now), null);
    assert.ok(V.overlapsRange(null, "dinner"), "no window = all day");
    assert.ok(V.overlapsRange({ start: "16:00", end: "20:00" }, "dinner"));
    assert.ok(!V.overlapsRange({ start: "07:00", end: "10:00" }, "dinner"));
    assert.ok(V.overlapsRange({ start: "22:00", end: "01:00" }, "late"));
  });

  await test("cuisines: blank or symbol-only input is no cuisine (never the slug fallback)", async () => {
    const SH = await import("@/lib/dining/shared");
    assert.equal(SH.cuisineSlug(""), ""); assert.equal(SH.cuisineSlug(" & "), "");
    assert.equal(SH.cuisineSlug("Amish & Homestyle"), "amish-homestyle");
    assert.equal(Q.readPickBody({ cuisine: "" }, now).query.cuisine, "any");
  });

  // ───────────── database ─────────────
  const { db } = await import("@/lib/db");
  const IS = await import("@/lib/dining/import-server");
  const staff = await db.user.create({ data: { email: `${TAG}@example.com`, role: "ADMIN", name: "Dining Test" } });
  const cat = await db.businessCategory.upsert({ where: { slug: "food-dining" }, create: { name: "Food & Dining", slug: "food-dining" }, update: {} });
  const owner = await db.user.create({ data: { email: `${TAG}-owner@example.com`, name: "Owner" } });
  const existing = await db.business.create({
    data: { slug: `${TAG}-joes`, name: `${TAG} Joes Pizza`, address: "123 W 3rd St", city: "Dover", phone: "(330) 555-0199", website: "https://owner-site.example/", status: "PUBLISHED", owners: { create: { userId: owner.id } } },
  });
  const runIds: string[] = [];
  try {
    await test("import: CSV staging — duplicates, closures, outside county, low ratings, new places kept", async () => {
      const rows = [
        { name: `${TAG} Joes Pizza`, address: "123 W 3rd St", city: "Dover", phone: "330-555-0123", website: "https://imported.example", latitude: "40.52", longitude: "-81.474", hours: "Mon 11:00-21:00; Tue closed", cuisines: "Pizza", google_place_id: `${TAG}-pid-joes` },
        { name: `${TAG} Brand New Bistro`, address: "1 Elm St", city: "Sugarcreek", latitude: "40.503", longitude: "-81.64", cuisines: "American|Amish & Homestyle", hours: "Thu 07:00-14:00" },
        { name: `${TAG} Brand New Bistro`, address: "1 Elm St", city: "Sugarcreek", latitude: "40.503", longitude: "-81.64" },
        { name: `${TAG} Canton Diner`, address: "5 Market Ave", city: "Canton", latitude: "40.7989", longitude: "-81.3784" },
        { name: `${TAG} Gone Grill`, address: "7 Oak", city: "Dover", latitude: "40.52", longitude: "-81.47", operating_status: "permanently_closed" },
        { name: "" },
      ];
      const run = await IS.importFile("csv", "test.csv", rows, staff.id);
      runIds.push(run.id);
      assert.equal(run.staged, 2);
      const log = run.log as { name: string; reason: string }[];
      assert.ok(log.some((l) => /twice/.test(l.reason)), "duplicate within the file");
      assert.ok(log.some((l) => /Outside Tuscarawas County/.test(l.reason)));
      assert.ok(log.some((l) => /Permanently closed/.test(l.reason)));
      assert.ok(log.some((l) => /No restaurant name/.test(l.reason)));
      const cands = await db.diningImportCandidate.findMany({ where: { runId: run.id }, orderBy: { name: "asc" } });
      const joes = cands.find((c) => c.name.includes("Joes"))!;
      assert.equal(joes.matchType, "match"); assert.equal(joes.businessId, existing.id);
      assert.ok(joes.flags.includes("conflicts"), "different phone/website flagged");
      // importing the same file again: everything is already waiting in the queue
      const again = await IS.importFile("csv", "test.csv", rows.slice(0, 2), staff.id);
      runIds.push(again.id);
      assert.equal(again.staged, 0);
      assert.ok((again.log as { reason: string }[]).every((l) => /review queue/.test(l.reason)));
    });

    await test("import: approval merges into the existing business — empty fields filled, owner details kept, conflicts flagged", async () => {
      const c = await db.diningImportCandidate.findFirstOrThrow({ where: { runId: runIds[0], name: { contains: "Joes" } } });
      const id = await IS.approveCandidate(c.id, staff.id);
      assert.equal(id, existing.id, "no duplicate listing");
      const b = await db.business.findUniqueOrThrow({ where: { id }, include: { dining: true } });
      assert.equal(b.phone, "(330) 555-0199", "owner phone kept");
      assert.equal(b.website, "https://owner-site.example/", "owner website kept");
      assert.equal(b.googlePlaceId, `${TAG}-pid-joes`, "empty field filled");
      assert.equal(b.latitude, 40.52);
      assert.equal(b.dining?.verificationStatus, "needs_review");
      const conf = b.dining?.conflicts as { field: string; owner: boolean }[];
      assert.deepEqual(conf.map((x) => x.field).sort(), ["phone", "website"]);
      assert.ok(conf.every((x) => x.owner));
      assert.deepEqual(b.dining?.cuisines, ["pizza"]);
      assert.equal(await db.business.count({ where: { name: `${TAG} Joes Pizza` } }), 1);
      await assert.rejects(IS.approveCandidate(c.id, staff.id), /already reviewed/);
    });

    await test("import: approving a new restaurant creates an unclaimed free listing with its dining profile", async () => {
      const c = await db.diningImportCandidate.findFirstOrThrow({ where: { runId: runIds[0], name: { contains: "Bistro" } } });
      assert.equal(c.matchType, "new");
      const id = await IS.approveCandidate(c.id, staff.id);
      const b = await db.business.findUniqueOrThrow({ where: { id }, include: { dining: true, owners: true, categories: true } });
      assert.equal(b.owners.length, 0, "unclaimed");
      assert.equal(b.status, "PUBLISHED");
      assert.ok(b.categories.some((x) => x.id === cat.id));
      assert.deepEqual(b.dining?.cuisines, ["american", "amish-homestyle"]);
      assert.ok(b.dining?.hoursVerifiedAt, "hours carry their source date");
      assert.equal((b.wpMeta as { import: { ownership: string } }).import.ownership, "unclaimed");
      assert.equal(b.dining?.countyCheck, "inside");
    });

    await test("import: rating threshold applies only with enough reviews", async () => {
      const recs = [
        N.fromApify({ title: `${TAG} Low Rated`, totalScore: 2.9, reviewsCount: 80, location: { lat: 40.52, lng: -81.47 }, placeId: `${TAG}-low` })!,
        N.fromApify({ title: `${TAG} Just Opened`, totalScore: 2.0, reviewsCount: 2, location: { lat: 40.52, lng: -81.47 }, placeId: `${TAG}-new` })!,
        N.fromApify({ title: `${TAG} No Reviews Yet`, location: { lat: 40.52, lng: -81.47 }, placeId: `${TAG}-none` })!,
      ];
      const run = await db.diningImportRun.create({ data: { method: "json", status: "running" } });
      runIds.push(run.id);
      const r = await IS.stageRecords(run.id, recs, { refresh: false });
      assert.equal(r.staged, 2);
      assert.match(r.skipped[0].reason, /Rated 2.9 from 80 reviews/);
    });

    await test("guide: verified hours + verified offer are public; unverified offers, other days and closed days are not", async () => {
      const S = await import("@/lib/dining/server");
      const NL = await import("@/lib/dining/newsletter");
      const b = await db.business.create({
        data: {
          slug: `${TAG}-guide`, name: `${TAG} Guide Diner`, city: "New Philadelphia", status: "PUBLISHED", latitude: 40.49, longitude: -81.44,
          dining: { create: { cuisines: ["american"], schedule: JSON.parse(JSON.stringify(week({ Thu: day("open", [["07:00", "20:00"]]), Fri: day("closed") }))), hoursVerifiedAt: new Date("2026-12-01T12:00:00Z"), operatingStatus: "operational" } },
        },
      });
      const mk = (title: string, extra: Record<string, unknown>) => db.promotion.create({ data: {
        businessId: b.id, slug: `${TAG}-${title.toLowerCase().replace(/\W+/g, "-")}`, title, status: "APPROVED", startsAt: new Date("2026-11-01T05:00:00Z"),
        diningCategory: "kids_eat_free", isFree: true, recurring: true, daysOfWeek: ["Thu", "Fri"], minAge: 0, maxAge: 12, adultPurchaseRequired: true, kidsPerAdult: 1,
        serviceRestriction: "dine_in_only", verificationStatus: "verified", lastVerifiedAt: new Date("2026-12-05T12:00:00Z"), ...extra,
      } });
      await mk("Verified KEF", {});
      await mk("Unverified KEF", { verificationStatus: "unverified", lastVerifiedAt: null });
      S.clearRestaurantCache();
      const thu = (await S.offersFor(["kids_eat_free"], "2026-12-10", now)).filter((i) => i.restaurant.id === b.id);
      assert.deepEqual(thu.map((i) => i.offer.title), ["Verified KEF"]);
      assert.ok(thu[0].offer.conditions.some((c) => /12/.test(c)), "age condition listed");
      assert.ok(thu[0].offer.conditions.some((c) => /adult/i.test(c)), "adult purchase listed");
      assert.equal((await S.offersFor(["kids_eat_free"], "2026-12-11", now)).filter((i) => i.restaurant.id === b.id).length, 0, "closed all day Friday");
      const pub = thu[0].restaurant as unknown as Record<string, unknown>;
      assert.ok(!("rating" in pub) && !("reviewCount" in pub), "no Google rating/reviews in public data");
      const sections = await NL.newsletterSections(now);
      assert.ok(sections.find((x) => x.key.includes("kef"))?.items.some((i) => i.offer === "Verified KEF"));
      await db.promotion.update({ where: { slug: `${TAG}-verified-kef` }, data: { lastVerifiedAt: new Date("2026-10-01T12:00:00Z") } });
      const m = await S.runDiningMaintenance(now);
      assert.ok(m.overdue >= 1, "overdue recurring offer flagged");
      assert.equal((await db.promotion.findUniqueOrThrow({ where: { slug: `${TAG}-verified-kef` } })).verificationStatus, "needs_reverification");
      assert.equal((await S.offersFor(["kids_eat_free"], "2026-12-10", now)).filter((i) => i.restaurant.id === b.id).length, 0, "overdue offers drop out");
      await db.promotion.deleteMany({ where: { businessId: b.id } });
    });

    await test("apify: estimate first, nothing runs before approval; spending cap sent; failures stage nothing", async () => {
      const before = calls.length;
      const run = await IS.createDiscoveryRun({ mode: "communities", communities: ["dover", "zoar"], searchTerms: ["restaurants", "pizza"], maxPerSearch: 20, userId: staff.id });
      runIds.push(run.id);
      assert.equal(run.status, "awaiting_approval");
      assert.equal(calls.length, before, "no call to Apify when estimating");
      assert.equal(run.estimatedCostCents, Math.ceil(2 * 2 * 20 * 0.6));
      delete process.env.APIFY_TOKEN;
      await assert.rejects(IS.approveAndStartRun(run.id, staff.id), /APIFY_TOKEN/);
      assert.equal(calls.length, before);
      process.env.APIFY_TOKEN = "test-token";
      await IS.approveAndStartRun(run.id, staff.id);
      const starts = calls.slice(before).filter((c) => c.method === "POST");
      assert.equal(starts.length, 2, "one run per community");
      assert.match(starts[0].url, /maxTotalChargeUsd=0\.2[0-9]/);
      const input = JSON.parse(starts[0].body);
      assert.equal(input.locationQuery, "Dover, Ohio, USA"); assert.equal(input.maxReviews, 0); assert.equal(input.maxImages, 0);
      runStatus = "RUNNING";
      assert.equal((await IS.checkRun(run.id))!.status, "running");
      runStatus = "SUCCEEDED";
      datasetItems = [{ title: `${TAG} Mock Diner`, city: "Dover", location: { lat: 40.52, lng: -81.47 }, placeId: `${TAG}-mock`, openingHours: [{ day: "Monday", hours: "6 AM to 2 PM" }], categoryName: "Diner" }];
      const done = await IS.checkRun(run.id);
      assert.equal(done!.status, "staged"); assert.equal(done!.actualCostCents, 84);
      assert.equal(done!.staged, 1, "the same place from both community runs is staged once");
      const big = await IS.createDiscoveryRun({ mode: "county", communities: [], searchTerms: ["restaurants"], maxPerSearch: 500, userId: staff.id });
      runIds.push(big.id);
      await db.setting.upsert({ where: { key: "diningGuide" }, create: { key: "diningGuide", value: { maxRunCostCents: 100 } }, update: { value: { maxRunCostCents: 100 } } });
      await assert.rejects(IS.approveAndStartRun(big.id, staff.id), /above the per-run limit/);
      await db.setting.delete({ where: { key: "diningGuide" } });
      const failing = await IS.createDiscoveryRun({ mode: "county", communities: [], searchTerms: ["restaurants"], maxPerSearch: 10, userId: staff.id });
      runIds.push(failing.id);
      await IS.approveAndStartRun(failing.id, staff.id);
      runStatus = "FAILED";
      const f = await IS.checkRun(failing.id);
      assert.equal(f!.status, "failed"); assert.match(f!.error!, /Nothing was staged/);
      assert.equal(await db.diningImportCandidate.count({ where: { runId: failing.id } }), 0);
    });
  } finally {
    await db.diningImportCandidate.deleteMany({ where: { runId: { in: runIds } } });
    await db.diningImportRun.deleteMany({ where: { id: { in: runIds } } });
    await db.auditLog.deleteMany({ where: { userId: staff.id } });
    await db.business.deleteMany({ where: { name: { startsWith: TAG } } });
    await db.user.deleteMany({ where: { email: { startsWith: TAG } } });
  }

  apify.close();
  console.log(results.join("\n"));
  console.log(`\n${results.length - failed}/${results.length} passed`);
  await db.$disconnect();
  process.exit(failed ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(1); });
