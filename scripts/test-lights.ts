/**
 * T County Christmas Lights tests.
 *
 *   DATABASE_URL=postgresql://tcs:tcs@localhost:5432/tcs npx tsx --conditions=react-server scripts/test-lights.ts
 *
 * Unit: Christmas countdown (Eastern Time, rollover after Dec 25), seasons, route optimization, Google/Apple
 * tour links (legs of up to 10 stops), publishing rules for nominated private homes. Database (cleaned up after):
 * only published displays of the current season are public and private fields never leave the server; loves (one
 * per member or device, device ids stored only as a keyed hash, counts kept in sync); archive and reactivation for
 * a new season; address lookup (mock geocoder, Ohio only); favorites on the Saved page.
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

let geoReply: unknown = [];
const geo = http.createServer((req, res) => { res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify(geoReply)); });

async function main() {
  await new Promise<void>((r) => geo.listen(0, "127.0.0.1", () => r()));
  process.env.GEOCODER_URL = `http://127.0.0.1:${(geo.address() as AddressInfo).port}/search`;
  const L = await import("@/lib/lights/shared");

  await test("countdown: Christmas midnight Eastern; after Dec 25 it rolls to next year; parts add up", () => {
    assert.equal(L.nextChristmas(new Date("2026-11-30T15:00:00Z")).toISOString(), "2026-12-25T05:00:00.000Z");
    assert.equal(L.nextChristmas(new Date("2026-12-25T04:59:00Z")).toISOString(), "2026-12-25T05:00:00.000Z", "Christmas Eve night in Ohio");
    assert.equal(L.nextChristmas(new Date("2026-12-26T06:00:00Z")).toISOString(), "2027-12-25T05:00:00.000Z");
    assert.equal(L.isChristmasDay(new Date("2026-12-25T15:00:00Z")), true);
    assert.equal(L.isChristmasDay(new Date("2026-12-25T03:00:00Z")), false, "still Christmas Eve in Ohio");
    const p = L.countdownParts(new Date("2026-12-24T05:00:00Z"), new Date("2026-12-25T05:00:00Z"));
    assert.deepEqual(p, { days: 1, hours: 0, minutes: 0, seconds: 0, done: false });
    assert.equal(L.countdownParts(new Date("2026-12-26T00:00:00Z"), new Date("2026-12-25T05:00:00Z")).done, true);
    assert.equal(L.seasonFor(new Date("2026-11-30T12:00:00Z")), 2026);
    assert.equal(L.seasonFor(new Date("2027-01-03T12:00:00Z")), 2026, "January still belongs to last Christmas");
  });

  await test("route optimization: shorter than the order they were added; first stop kept without a start point; start point honored", () => {
    // Points on a line, added out of order.
    const pts = [0, 4, 1, 3, 2, 5].map((x, i) => ({ id: String(i), lat: 40.4, lng: -81.5 + x * 0.02 }));
    const opt = L.optimizeRoute(pts);
    assert.equal(opt[0].id, "0", "first stop fixed");
    assert.deepEqual(opt.map((p) => p.lng), [...pts].sort((a, b) => a.lng - b.lng).map((p) => p.lng));
    assert.ok(L.routeLengthKm(opt) < L.routeLengthKm(pts));
    const fromEast = L.optimizeRoute(pts, { lat: 40.4, lng: -81.3 });
    assert.equal(fromEast[0].lng.toFixed(2), (-81.5 + 5 * 0.02).toFixed(2), "starts nearest the visitor");
    assert.equal(L.optimizeRoute(pts.slice(0, 2)).length, 2);
  });

  await test("tour links: Google Maps with waypoints, split into legs of 10 stops; Apple Maps directions with waypoints", () => {
    const stops = Array.from({ length: 23 }, (_, i) => ({ lat: 40.4 + i / 100, lng: -81.4 }));
    const links = L.googleTourLinks(stops);
    assert.equal(links.length, 3);
    const u0 = new URL(links[0]);
    assert.equal(u0.searchParams.get("api"), "1"); assert.equal(u0.searchParams.get("travelmode"), "driving");
    assert.equal(u0.searchParams.get("origin"), null, "starts from current location");
    assert.equal(u0.searchParams.get("waypoints")!.split("|").length, 9);
    assert.equal(u0.searchParams.get("destination"), "40.490000,-81.400000");
    assert.equal(new URL(links[1]).searchParams.get("origin"), "40.490000,-81.400000", "the next leg starts where the last ended");
    assert.equal(new URL(links[2]).searchParams.get("waypoints")!.split("|").length, 2);
    assert.equal(L.googleTourLinks([stops[0]]).length, 1);
    assert.equal(new URL(L.googleTourLinks([stops[0]])[0]).searchParams.get("waypoints"), null);
    const a = new URL(L.appleTourLink(stops.slice(0, 3), { lat: 40, lng: -81 })!);
    assert.equal(a.host, "maps.apple.com"); assert.equal(a.searchParams.getAll("waypoint").length, 2); assert.equal(a.searchParams.get("source"), "40.000000,-81.000000");
    assert.equal(L.tourShareUrl("https://tcountyconnect.com/", ["a-b", "c"]), "https://tcountyconnect.com/lights/?tour=a-b,c");
  });

  await test("seasonal navigation: Christmas Lights right after Things to Do, Nov 1 – Jan 10 only, never twice", async () => {
    const { withSeasonalLinks } = await import("@/components/site/nav-data");
    const menu = [{ label: "Home", href: "/" }, { label: "Things to Do", href: "/things-to-do/" }, { label: "Jobs", href: "/jobs/" }];
    const dec = withSeasonalLinks("HEADER", menu, new Date("2026-12-05T15:00:00Z"));
    assert.deepEqual(dec.map((i) => i.label), ["Home", "Things to Do", "Christmas Lights", "Jobs"]);
    assert.equal(dec[2].href, "/lights/");
    assert.equal(withSeasonalLinks("MOBILE", menu, new Date("2027-01-10T15:00:00Z")).length, 4);
    assert.equal(withSeasonalLinks("HEADER", menu, new Date("2027-01-11T15:00:00Z")).length, 3, "gone after Jan 10");
    assert.equal(withSeasonalLinks("HEADER", menu, new Date("2026-07-04T15:00:00Z")).length, 3);
    assert.equal(withSeasonalLinks("HEADER", [...menu, { label: "Lights", href: "/lights" }], new Date("2026-12-05T15:00:00Z")).length, 4, "not added twice");
    assert.equal(withSeasonalLinks("HEADER", [{ label: "Home", href: "/" }], new Date("2026-12-05T15:00:00Z")).at(-1)!.href, "/lights/", "appended without Things to Do");
  });

  await test("publishing rules: a nominated private home needs the owner's permission; declined never publishes; a pin is required", () => {
    const base = { category: "residential", relationship: "nominating", permissionStatus: "unverified", latitude: 40.5, longitude: -81.4 };
    assert.match(L.publishBlocker(base)!, /owner's permission/);
    assert.equal(L.publishBlocker({ ...base, permissionStatus: "confirmed" }), null);
    assert.equal(L.publishBlocker({ ...base, permissionStatus: "publicly_advertised" }), null);
    assert.equal(L.publishBlocker({ ...base, category: "business" }), null, "businesses and public displays can be nominated");
    assert.equal(L.publishBlocker({ ...base, relationship: "owner", permissionStatus: "confirmed" }), null);
    assert.match(L.publishBlocker({ ...base, relationship: "owner", permissionStatus: "declined" })!, /declined/);
    assert.match(L.publishBlocker({ ...base, permissionStatus: "confirmed", latitude: null })!, /pin/);
  });

  const H = await import("@/lib/lights/schedule");
  const week = (spec: Partial<Record<string, [string, string][] | "closed">>) => H.parseSchedule({
    days: H.EDIT_ORDER.map((day) => { const v = spec[day]; return v === "closed" ? { day, status: "closed", periods: [] } : v ? { day, status: "open", periods: v.map(([open, close]) => ({ open, close })) } : { day, status: "unknown", periods: [] }; }),
    special: [], weatherDependent: false,
  })!;
  const at = (date: string, hm: string) => ({ date, minutes: H.toMin(hm) });
  const NONE = { startDate: null, endDate: null };

  await test("schedule: parsing drops bad times, sorts periods, keeps old records (null) compatible", () => {
    assert.equal(H.parseSchedule(null), null);
    assert.equal(H.parseSchedule("Nightly 5-10"), null, "legacy free-text hours are not a schedule");
    const s = H.parseSchedule({ days: [{ day: "Mon", status: "open", periods: [{ open: "21:00", close: "23:00" }, { open: "17:00", close: "19:00" }, { open: "x", close: "1" }] }, { day: "Funday", status: "open" }], special: [{ date: "2026-12-24", status: "open", periods: [] }, { date: "2026-12-25", status: "closed" }] })!;
    assert.deepEqual(s.days[0].periods.map((p) => p.open), ["17:00", "21:00"]);
    assert.equal(s.days.length, 7);
    assert.equal(s.days[1].status, "unknown");
    assert.deepEqual(s.special.map((x) => x.date), ["2026-12-25"], "special hours without times are ignored, not read as closed");
    assert.ok(H.scheduleIsEmpty(H.emptySchedule()));
  });

  await test("schedule form input: friendly errors for missing times; empty becomes null; weather notice alone is kept", () => {
    const e = H.scheduleFromForm(JSON.stringify({ days: [{ day: "Fri", status: "open", periods: [{ open: "17:00", close: "" }] }] }));
    assert.match(e.error!, /Friday/);
    assert.match(H.scheduleFromForm(JSON.stringify({ special: [{ date: "2026-12-24", status: "open", periods: [] }] })).error!, /Dec 24/);
    assert.equal(H.scheduleFromForm(JSON.stringify(H.emptySchedule())).schedule, null);
    assert.equal(H.scheduleFromForm("").schedule, null);
    assert.equal(H.scheduleFromForm("{bad").error !== undefined, true);
    assert.equal(H.scheduleFromForm(JSON.stringify({ ...H.emptySchedule(), weatherDependent: true })).schedule?.weatherDependent, true);
    const clean = H.scheduleFromForm(JSON.stringify({ special: [{ date: "2026-12-25", status: "closed", note: "<b>Family</b> day" }] }), (t) => t.replace(/<[^>]*>/g, ""));
    assert.equal(clean.schedule?.special[0].note, "Family day");
  });

  await test("statuses from the schedule: on now, on tonight, off for tonight, not operating, unconfirmed, season ended", () => {
    const s = week({ Mon: [["17:00", "22:00"]], Tue: "closed" }); // 2026-11-30 is a Monday
    assert.equal(H.lightStatus(s, NONE, at("2026-11-30", "18:00")).label, "Lights On Now");
    assert.equal(H.lightStatus(s, NONE, at("2026-11-30", "18:00")).detail, "Scheduled until 10 PM");
    assert.equal(H.lightStatus(s, NONE, at("2026-11-30", "16:00")).label, "Lights On Tonight at 5 PM");
    assert.equal(H.lightStatus(s, NONE, at("2026-11-30", "22:00")).label, "Lights Off for Tonight", "off at the closing minute");
    assert.equal(H.lightStatus(s, NONE, at("2026-12-01", "18:00")).label, "Not Operating Today");
    assert.equal(H.lightStatus(s, NONE, at("2026-12-02", "18:00")).label, "Hours Not Confirmed");
    assert.equal(H.lightStatus(null, NONE, at("2026-12-02", "18:00")).label, "Hours Not Confirmed", "old records without a schedule");
    assert.equal(H.lightStatus(s, { endDate: "2026-12-31T12:00:00.000Z" }, at("2027-01-02", "18:00")).label, "Season Has Ended");
    const early = H.lightStatus(s, { startDate: "2026-12-07T12:00:00.000Z" }, at("2026-11-30", "18:00"));
    assert.equal(early.label, "Not Operating Today"); assert.match(early.detail!, /Dec 7/);
  });

  await test("past midnight: Friday 6 PM to 1 AM is still on early Saturday; Saturday's own hours start later", () => {
    const s = week({ Fri: [["18:00", "01:00"]], Sat: [["17:00", "23:00"]] }); // 2026-12-04 is a Friday
    assert.equal(H.scheduledAt(s, NONE, at("2026-12-04", "23:30")), true);
    assert.equal(H.scheduledAt(s, NONE, at("2026-12-05", "00:30")), true, "after midnight, Friday's hours");
    assert.equal(H.lightStatus(s, NONE, at("2026-12-05", "00:30")).detail, "Scheduled until 1 AM");
    assert.equal(H.scheduledAt(s, NONE, at("2026-12-05", "01:30")), false);
    assert.equal(H.lightStatus(s, NONE, at("2026-12-05", "01:30")).label, "Lights On Today at 5 PM");
    assert.equal(H.scheduledAt(s, { endDate: "2026-12-04T12:00:00.000Z" }, at("2026-12-05", "00:30")), true, "the last night runs past midnight");
  });

  await test("multiple periods a day and special dates (Christmas Eve hours, closed Christmas Day)", () => {
    const s = week({ Thu: [["17:00", "19:00"], ["20:00", "22:00"]], Fri: [["17:00", "22:00"]] });
    s.special = [{ date: "2026-12-24", status: "open", periods: [{ open: "16:00", close: "23:59" }], note: "Christmas Eve" }, { date: "2026-12-25", status: "closed", periods: [] }];
    assert.equal(H.scheduledAt(s, NONE, at("2026-12-03", "19:30")), false, "between the two periods");
    assert.equal(H.lightStatus(s, NONE, at("2026-12-03", "19:30")).label, "Lights On Tonight at 8 PM");
    assert.equal(H.scheduledAt(s, NONE, at("2026-12-24", "16:30")), true, "Christmas Eve is a Thursday but has its own hours");
    assert.equal(H.lightStatus(s, NONE, at("2026-12-25", "18:00")).label, "Not Operating Today", "closed Christmas Day (a Friday)");
    assert.equal(H.dayText(H.hoursOn(s, "2026-12-03")), "5 PM to 7 PM, 8 PM to 10 PM");
    assert.equal(H.operatingTonight(s, NONE, at("2026-12-03", "12:00")), true);
    assert.equal(H.operatingTonight(s, NONE, at("2026-12-02", "12:00")), null, "unknown is not 'no'");
  });

  await test("weekly summary groups consecutive days; schema.org hours reuse the business helper", () => {
    const s = week({ Sun: [["17:00", "21:00"]], Mon: [["17:00", "21:00"]], Tue: [["17:00", "21:00"]], Wed: [["17:00", "21:00"]], Thu: [["17:00", "21:00"]], Fri: [["17:00", "23:00"]], Sat: [["17:00", "23:00"]] });
    assert.deepEqual(H.groupedWeek(s), [{ days: "Sunday through Thursday", hours: "5 PM to 9 PM" }, { days: "Friday and Saturday", hours: "5 PM to 11 PM" }]);
    const all = week(Object.fromEntries(H.EDIT_ORDER.map((d) => [d, [["17:30", "22:00"]]])) as never);
    assert.deepEqual(H.groupedWeek(all), [{ days: "Every day", hours: "5:30 PM to 10 PM" }]);
    assert.deepEqual(H.groupedWeek(null), []);
    assert.equal(H.toHoursRows(s).length, 7);
  });

  await test("New York time: a UTC instant maps to the Eastern date and minute (DST aware)", () => {
    assert.deepEqual(H.nyMoment(new Date("2026-12-01T02:30:00Z")), { date: "2026-11-30", minutes: 21 * 60 + 30 });
    assert.deepEqual(H.nyMoment(new Date("2026-07-01T02:30:00Z")), { date: "2026-06-30", minutes: 22 * 60 + 30 });
    assert.deepEqual(H.momentFromLocal("2026-12-24T18:05"), { date: "2026-12-24", minutes: 18 * 60 + 5 });
  });

  const { db } = await import("@/lib/db");
  const S = await import("@/lib/lights/server");
  const { findSaveableTarget, resolveSavedItems } = await import("@/lib/saved");
  const PFX = "lightstest-";
  const cleanup = async () => {
    const ids = (await db.lightDisplay.findMany({ where: { slug: { startsWith: PFX } }, select: { id: true } })).map((d) => d.id);
    await db.savedItem.deleteMany({ where: { type: "LIGHT_DISPLAY", targetId: { in: ids } } });
    await db.lightDisplay.deleteMany({ where: { id: { in: ids } } });
    await db.user.deleteMany({ where: { email: { startsWith: PFX } } });
  };
  await cleanup();
  const season = (await S.getLightsSettings()).season;
  const mk = (slug: string, o: Record<string, unknown> = {}) => db.lightDisplay.create({
    data: { slug: PFX + slug, name: `Test ${slug}`, category: "residential", community: "Dover", address: "1 Main St", latitude: 40.52, longitude: -81.47, description: "Lots of lights",
      status: "published", season, submitterEmail: "private@example.com", relationship: "owner", permissionStatus: "confirmed", adminNotes: "secret note", ...o },
  });

  try {
    const pub = await mk("pub", { featured: true });
    const pending = await mk("pending", { status: "pending" });
    const old = await mk("old", { season: season - 1 });
    await mk("nopin", { latitude: null, longitude: null });

    await test("public data: only published displays of the current season with a pin; no private fields", async () => {
      const list = (await S.publicDisplays(season)).filter((d) => d.slug.startsWith(PFX));
      assert.deepEqual(list.map((d) => d.slug), [PFX + "pub"]);
      const json = JSON.stringify(list);
      for (const secret of ["private@example.com", "secret note", "submitterEmail", "relationship", "permissionStatus", "adminNotes"]) assert.ok(!json.includes(secret), secret);
      assert.equal(await S.publicDisplayBySlug(PFX + "pending", season), null);
      assert.equal(await S.publicDisplayBySlug(PFX + "old", season), null);
    });

    await test("loves: one per device and per member; device ids stored only as a hash; counts stay in sync", async () => {
      const dev = "device-0123456789abcdef";
      const k = S.voterKeyFor(null, dev)!;
      assert.ok(k.startsWith("d:") && !k.includes(dev));
      assert.deepEqual(await S.toggleLove(pub.id, k, null, true), { loved: true, count: 1 });
      assert.deepEqual(await S.toggleLove(pub.id, k, null, true), { loved: true, count: 1 }, "same device can't love twice");
      const u = await db.user.create({ data: { email: `${PFX}member@example.com` } });
      assert.equal((await S.toggleLove(pub.id, S.voterKeyFor(u.id, dev)!, u.id, true))!.count, 2, "member counts separately from the device");
      assert.equal((await S.toggleLove(pub.id, k, null, false))!.count, 1);
      assert.equal(await S.toggleLove(pending.id, k, null, true), null, "unpublished displays can't be loved");
      await db.lightDisplay.update({ where: { id: pub.id }, data: { loveCount: 99 } });
      assert.ok((await S.reconcileLoveCounts()) >= 1);
      assert.equal((await db.lightDisplay.findUniqueOrThrow({ where: { id: pub.id } })).loveCount, 1);
    });

    await test("seasons: archive earlier seasons; reactivate brings them back for review in the new season with fresh loves", async () => {
      await db.lightLove.create({ data: { displayId: old.id, voterKey: "d:x" } });
      await db.lightDisplay.update({ where: { id: old.id }, data: { loveCount: 1 } });
      assert.ok((await S.archivePastSeasons(season)) >= 1);
      assert.equal((await db.lightDisplay.findUniqueOrThrow({ where: { id: old.id } })).status, "archived");
      assert.equal((await db.lightDisplay.findUniqueOrThrow({ where: { id: pub.id } })).status, "published", "current season untouched");
      assert.equal(await S.reactivateForSeason([old.id], season), 1);
      const r = await db.lightDisplay.findUniqueOrThrow({ where: { id: old.id } });
      assert.equal(r.status, "pending"); assert.equal(r.season, season); assert.equal(r.loveCount, 0);
      assert.equal(await db.lightLove.count({ where: { displayId: old.id } }), 0);
    });

    await test("address lookup: coordinates in Ohio accepted; results elsewhere or errors ignored", async () => {
      geoReply = [{ lat: "40.5209", lon: "-81.4743" }];
      assert.deepEqual(await S.geocodeAddress("1 Main St", "Dover"), { lat: 40.5209, lng: -81.4743 });
      geoReply = [{ lat: "34.05", lon: "-118.24" }];
      assert.equal(await S.geocodeAddress("1 Main St", "Dover"), null);
      geoReply = [];
      assert.equal(await S.geocodeAddress("nowhere", "Dover"), null);
      // Outside the county: looked up in its own state, no distance limit (Pittsburgh, PA is fine).
      let lastQ = "";
      geo.removeAllListeners("request");
      geo.on("request", (req, res) => { lastQ = new URL(req.url ?? "/", "http://x").searchParams.get("q") ?? ""; res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify(geoReply)); });
      geoReply = [{ lat: "40.4406", lon: "-79.9959" }];
      assert.deepEqual(await S.geocodeAddress("1 Main St", "Pittsburgh", "PA"), { lat: 40.4406, lng: -79.9959 });
      assert.match(lastQ, /Pittsburgh, Pennsylvania$/);
      assert.equal(await S.geocodeAddress("1 Main St", "Dover"), null, "a county display found in Pennsylvania is still rejected");
      await S.geocodeAddress("1 Main St", "Dover");
      assert.match(lastQ, /Dover, Ohio$/);
    });

    await test("favorites: displays can be saved and appear on the Saved page; unpublished ones can't be saved", async () => {
      assert.ok(await findSaveableTarget("LIGHT_DISPLAY", pub.id));
      assert.equal(await findSaveableTarget("LIGHT_DISPLAY", pending.id), null);
      const [r] = await resolveSavedItems([{ type: "LIGHT_DISPLAY", targetId: pub.id, savedAt: new Date().toISOString() }]);
      assert.equal(r.available, true); assert.equal(r.title, "Test pub"); assert.equal(r.href, `/lights/${PFX}pub/`); assert.equal(r.location, "Dover");
      await db.lightDisplay.update({ where: { id: pub.id }, data: { status: "archived" } });
      const [past] = await resolveSavedItems([{ type: "LIGHT_DISPLAY", targetId: pub.id, savedAt: null }]);
      assert.equal(past.statusLabel, "Past season");
    });

    await test("schedule is stored and returned with public data; displays without one still load", async () => {
      const sch = H.scheduleFromForm(JSON.stringify(week({ Mon: [["17:00", "22:00"]] }))).schedule!;
      await mk("sched", { schedule: sch, hours: "Music on the hour" });
      await mk("legacy", { hours: "Nightly 5-10" });
      const list = (await S.publicDisplays(season)).filter((d) => d.slug.startsWith(PFX));
      const withS = list.find((d) => d.slug === PFX + "sched")!;
      assert.equal(withS.schedule?.days[0].periods[0].open, "17:00");
      assert.equal(withS.hours, "Music on the hour");
      const legacy = list.find((d) => d.slug === PFX + "legacy")!;
      assert.equal(legacy.schedule, null);
      assert.equal(legacy.hours, "Nightly 5-10", "old free-text hours still shown");
      await db.lightDisplay.deleteMany({ where: { slug: { in: [PFX + "sched", PFX + "legacy"] } } });
    });

    await test("outside the county: real town and state kept, shown as 'Town, ST', on the same public map", async () => {
      await mk("canton", { community: "Canton", outsideCounty: true, state: "OH" });
      await mk("dover-de", { community: "Dover", outsideCounty: true, state: "DE" });
      await mk("dover-oh", { community: "Dover" });
      const list = (await S.publicDisplays(season)).filter((d) => d.slug.startsWith(PFX));
      const canton = list.find((d) => d.slug === PFX + "canton")!;
      assert.equal(canton.place, "Canton, OH"); assert.equal(canton.outsideCounty, true);
      assert.equal(list.find((d) => d.slug === PFX + "dover-de")!.place, "Dover, DE");
      assert.equal(list.find((d) => d.slug === PFX + "dover-oh")!.place, "Dover", "county displays keep their plain community");
      await db.lightDisplay.deleteMany({ where: { slug: { in: [PFX + "canton", PFX + "dover-de", PFX + "dover-oh"] } } });
    });

    await test("slugs are unique and readable", async () => {
      const s1 = await S.uniqueLightSlug("Test pub", "Dover");
      assert.match(s1, /^test-pub-dover/);
      await mk("x", { slug: s1 });
    });
  } finally {
    await cleanup();
    geo.close();
    await db.$disconnect();
  }
  console.log(results.join("\n"));
  console.log(failed ? `${failed} FAILED` : `All ${results.length} Christmas Lights tests passed`);
  process.exit(failed ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(1); });
