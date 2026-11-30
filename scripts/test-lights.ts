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
