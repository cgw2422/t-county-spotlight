/**
 * "Outside of T County" tests (shared community option).
 *
 *   DATABASE_URL=postgresql://tcs:tcs@localhost:5432/tcs npx tsx --conditions=react-server scripts/test-outside-county.ts
 *
 * Unit: the option is always last, only offered where allowed; the picker's fields are read and validated (real
 * town + state required, unknown states refused, other T County communities); places read "Canton, OH" and
 * never "Outside of T County"; community matching ignores outside records; the business directory and specials
 * can't be switched on. Database: Lights on / Events off by default and saved settings; community pages and
 * counts never include outside events, even when the town shares a name with a T County community.
 */
import assert from "node:assert/strict";
import type { CommunityError } from "@/lib/outside-county";

const results: string[] = [];
let failed = 0;
async function test(name: string, fn: () => Promise<void> | void) {
  try { await fn(); results.push(`PASS ${name}`); } catch (e) { failed++; results.push(`FAIL ${name}: ${(e as Error).message.split("\n").slice(0, 6).join(" | ")}`); }
}

async function main() {
  const O = await import("@/lib/outside-county");

  await test("choices: T County communities first (main towns lead), Outside of T County last and only when allowed", () => {
    const off = O.communityChoices();
    assert.ok(!off.some((c) => c.value === O.OUTSIDE_COUNTY));
    assert.equal(off[0].value, "New Philadelphia");
    const on = O.communityChoices({ outside: true });
    assert.deepEqual(on[on.length - 1], { value: "outside", label: "Outside of T County" });
    assert.equal(on.length, off.length + 1);
  });

  await test("reading the picker: real town and state required; unknown state refused; other T County community kept", () => {
    const f = (o: Record<string, string>) => (k: string) => o[k] ?? "";
    assert.deepEqual(O.readCommunity(f({ community: "Dover" }), { allowOutside: true }), { community: "Dover", outsideCounty: false, state: null });
    assert.deepEqual(O.readCommunity(f({ community: "outside", communityOutsideCity: " Canton ", communityState: "oh" }), { allowOutside: true }), { community: "Canton", outsideCounty: true, state: "OH" });
    assert.equal((O.readCommunity(f({ community: "outside", communityState: "OH" }), { allowOutside: true }) as CommunityError).field, "communityOutsideCity");
    assert.equal((O.readCommunity(f({ community: "outside", communityOutsideCity: "Canton", communityState: "ZZ" }), { allowOutside: true }) as CommunityError).field, "communityState");
    assert.match((O.readCommunity(f({ community: "outside", communityOutsideCity: "Canton", communityState: "OH" }), { allowOutside: false }) as CommunityError).error, /only lists places in Tuscarawas County/);
    assert.deepEqual(O.readCommunity(f({ community: "__other", communityOther: "Feed Springs" }), { allowOutside: false }), { community: "Feed Springs", outsideCounty: false, state: null });
    assert.equal(O.readCommunity(f({}), { allowOutside: true, required: false }), null);
    assert.deepEqual(O.readCommunity(f({ city: "outside", cityOutsideCity: "Wheeling", cityState: "WV" }), { name: "city", allowOutside: true }), { community: "Wheeling", outsideCounty: true, state: "WV" });
  });

  await test("labels and matching: 'Canton, OH' (never 'Outside of T County'); outside records never match a T County community", () => {
    assert.equal(O.placeLabel({ community: "Canton", outsideCounty: true, state: "OH" }), "Canton, OH");
    assert.equal(O.placeLabel({ city: "Dover", outsideCounty: false }), "Dover");
    assert.equal(O.communityCity({ city: "Dover", outsideCounty: true }), null, "Dover, DE isn't Dover");
    assert.equal(O.communityCity({ city: "Dover", outsideCounty: false }), "Dover");
  });

  await test("settings: Lights on and Events off by default; business directory and specials stay local", () => {
    assert.deepEqual(O.normalizeOutsideSettings(null), { lights: true, events: false, businesses: false, specials: false });
    assert.deepEqual(O.normalizeOutsideSettings({ lights: false, events: true, businesses: true, specials: true }), { lights: false, events: true, businesses: false, specials: false });
  });

  const { db } = await import("@/lib/db");
  const X = await import("@/lib/outside-county-server");
  const { getCommunityPageData, getCommunityCounts } = await import("@/lib/communities");
  const PFX = "outsidetest-";
  const before = await db.setting.findUnique({ where: { key: X.OUTSIDE_SETTINGS_KEY } });
  const cleanup = () => db.event.deleteMany({ where: { slug: { startsWith: PFX } } });
  await cleanup();
  try {
    await test("saved settings: sections switch on and off; locked ones can't be enabled", async () => {
      await db.setting.deleteMany({ where: { key: X.OUTSIDE_SETTINGS_KEY } });
      assert.equal(await X.outsideAllowed("lights"), true);
      assert.equal(await X.outsideAllowed("events"), false);
      await X.saveOutsideSettings({ events: true, businesses: true } as never);
      assert.equal(await X.outsideAllowed("events"), true);
      assert.equal(await X.outsideAllowed("businesses"), false);
    });

    await test("community pages and counts skip outside events, even in a same-named town (Dover, DE)", async () => {
      const start = new Date(Date.now() + 2 * 86400_000);
      const before = (await getCommunityCounts()).get("dover")!.events;
      await db.event.create({ data: { slug: `${PFX}local`, title: "Dover Local Concert", startAt: start, status: "PUBLISHED", city: "Dover" } });
      await db.event.create({ data: { slug: `${PFX}away`, title: "Dover Delaware Parade", startAt: start, status: "PUBLISHED", city: "Dover", outsideCounty: true, state: "DE" } });
      const titles = (await getCommunityPageData("Dover")).events.map((e) => e.title);
      assert.ok(titles.includes("Dover Local Concert"));
      assert.ok(!titles.includes("Dover Delaware Parade"));
      assert.equal((await getCommunityCounts()).get("dover")!.events, before + 1, "only the county event is counted");
    });
  } finally {
    await cleanup();
    if (before) await db.setting.upsert({ where: { key: X.OUTSIDE_SETTINGS_KEY }, create: { key: X.OUTSIDE_SETTINGS_KEY, value: before.value as object }, update: { value: before.value as object } });
    else await db.setting.deleteMany({ where: { key: X.OUTSIDE_SETTINGS_KEY } });
    await db.$disconnect();
  }
  console.log(results.join("\n"));
  console.log(failed ? `${failed} FAILED` : `All ${results.length} Outside of T County tests passed`);
  process.exit(failed ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(1); });
