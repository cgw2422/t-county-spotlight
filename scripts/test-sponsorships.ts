/**
 * Community resource sponsorships tests.
 *
 *   DATABASE_URL=postgresql://tcs:tcs@localhost:5432/tcs npx tsx --conditions=react-server scripts/test-sponsorships.ts
 *
 * Covers: money parsing and payment status; term end dates (seasons crossing New Year); setup (registry
 * resources, Christmas Lights on with Presenting + Supporting levels; earlier Lights sponsors moved over once);
 * public data (only confirmed live sponsors; expired/paused/future ones hidden; one invitation only while a spot is
 * open and inquiries are on; nothing at all when off; never prices, contacts or notes); level limits;
 * analytics (page views vs impressions vs clicks; only live agreements count; CTR); payments; renewals; expiry
 * and the one-time expiry notice; converting an inquiry without re-entering details.
 */
import assert from "node:assert/strict";

process.env.APP_URL ||= "http://localhost:3000";
const results: string[] = [];
let failed = 0;
async function test(name: string, fn: () => Promise<void> | void) {
  try { await fn(); results.push(`PASS ${name}`); } catch (e) { failed++; results.push(`FAIL ${name}: ${(e as Error).message.split("\n").slice(0, 6).join(" | ")}`); }
}

async function main() {
  const S = await import("@/lib/sponsorships/shared");
  await test("money and payment status", () => {
    assert.equal(S.parseMoney("$1,250.50"), 125050); assert.equal(S.parseMoney("500"), 50000); assert.equal(S.parseMoney(""), null); assert.ok(Number.isNaN(S.parseMoney("12.345")));
    assert.equal(S.derivePaymentStatus(50000, 0, "unpaid"), "unpaid");
    assert.equal(S.derivePaymentStatus(50000, 20000, "unpaid"), "partial");
    assert.equal(S.derivePaymentStatus(50000, 50000, "partial"), "paid");
    assert.equal(S.derivePaymentStatus(0, 0, "unpaid"), "unpaid", "no price agreed yet");
    assert.equal(S.derivePaymentStatus(0, 0, "waived"), "waived");
    assert.equal(S.derivePaymentStatus(50000, 0, "waived"), "waived", "manual status kept");
    assert.equal(S.formatMoney(125050), "$1,250.50"); assert.equal(S.formatMoney(50000), "$500");
  });
  await test("invitation placement: one place at most; top band only while the presenting spot is open; configurable", () => {
    const base = { ctaPlacement: "auto", presentingPlacement: "below_header", ctaOk: true, presentingLive: false, presentingOpen: true };
    assert.equal(S.placeCta(base), "top");
    assert.equal(S.placeCta({ ...base, presentingLive: true, presentingOpen: false }), "bottom");
    assert.equal(S.placeCta({ ...base, presentingOpen: false }), "bottom", "presenting level full or off");
    assert.equal(S.placeCta({ ...base, presentingPlacement: "hidden" }), "bottom");
    assert.equal(S.placeCta({ ...base, ctaPlacement: "bottom" }), "bottom");
    assert.equal(S.placeCta({ ...base, ctaPlacement: "top", presentingLive: true }), null);
    assert.equal(S.placeCta({ ...base, ctaPlacement: "none" }), null);
    assert.equal(S.placeCta({ ...base, ctaOk: false }), null);
  });
  await test("term end dates: monthly, annual, seasonal across New Year", () => {
    const start = new Date("2026-11-15T00:00:00Z");
    assert.equal(S.termEnd("monthly", start)!.toISOString().slice(0, 10), "2026-12-15");
    assert.equal(S.termEnd("annual", start)!.toISOString().slice(0, 10), "2027-11-15");
    assert.equal(S.termEnd("seasonal", start, "01-10")!.toISOString().slice(0, 10), "2027-01-10");
    assert.equal(S.termEnd("custom", start), null);
  });

  const { db } = await import("@/lib/db");
  const SV = await import("@/lib/sponsorships/server");
  const A = await import("@/lib/sponsorships/admin");
  const KEY = "sp-test-resource";
  const created: { sponsors: string[]; lightSponsors: string[] } = { sponsors: [], lightSponsors: [] };
  const cleanup = async () => {
    await db.sponsorshipStat.deleteMany({ where: { resourceKey: KEY } });
    await db.sponsorshipVisit.deleteMany({ where: { resourceKey: KEY } });
    await db.sponsorshipInquiry.deleteMany({ where: { OR: [{ resource: { key: KEY } }, { businessName: { startsWith: "SPTEST" } }] } });
    await db.sponsorshipAgreement.deleteMany({ where: { OR: [{ resource: { key: KEY } }, { sponsor: { name: { startsWith: "SPTEST" } } }] } });
    await db.sponsorshipResource.deleteMany({ where: { key: KEY } });
    await db.sponsor.deleteMany({ where: { OR: [{ name: { startsWith: "SPTEST" } }, { id: { in: created.sponsors } }] } });
    await db.lightSponsor.deleteMany({ where: { id: { in: created.lightSponsors } } });
  };
  await cleanup();
  try {
    await test("setup: registry resources exist; Christmas Lights is on with Presenting (1) and Supporting levels; earlier Lights sponsors moved over once", async () => {
      const ls = await db.lightSponsor.create({ data: { name: "SPTEST Old Lights Sponsor", tier: "presenting", url: "https://example.com/old", active: true, season: 2026 } });
      created.lightSponsors.push(ls.id);
      await db.setting.deleteMany({ where: { key: "sponsorshipsSetupV1" } });
      await SV.ensureSponsorshipSetup();
      const lights = await db.sponsorshipResource.findUniqueOrThrow({ where: { key: "christmas-lights" }, include: { levels: { orderBy: { sortOrder: "asc" } } } });
      assert.equal(lights.enabled, true); assert.equal(lights.ctaHeadline, "Help Light Up T County!"); assert.equal(lights.path, "/lights/");
      assert.equal(lights.levels[0].displayStyle, "presenting"); assert.equal(lights.levels[0].maxSponsors, 1); assert.equal(lights.levels[0].publicLabel, "Proudly Presented By");
      for (const k of ["garage-sales", "food-trucks", "kids-eat-free", "restaurant-decider", "trick-or-treat", "fourth-of-july", "best-of-t-county", "summer-festivals"]) assert.ok(await db.sponsorshipResource.findUnique({ where: { key: k } }), k);
      assert.equal((await db.sponsorshipResource.findUniqueOrThrow({ where: { key: "kids-eat-free" } })).enabled, false, "future resources start off");
      const moved = await db.sponsor.findFirstOrThrow({ where: { name: "SPTEST Old Lights Sponsor" }, include: { agreements: { include: { level: true } } } });
      created.sponsors.push(moved.id);
      assert.equal(moved.agreements[0].level.displayStyle, "presenting"); assert.equal(moved.agreements[0].seasonYear, 2026);
      await SV.ensureSponsorshipSetup();
      assert.equal(await db.sponsor.count({ where: { name: "SPTEST Old Lights Sponsor" } }), 1, "moved only once");
    });

    const res = await db.sponsorshipResource.create({ data: { key: KEY, name: "Test Guide", path: "/test/", enabled: true, ctaHeadline: "Sponsor the Test Guide", ctaDescription: "Help!", ctaButton: "Become a Sponsor",
      levels: { create: [{ name: "Presenting Sponsor", displayStyle: "presenting", publicLabel: "Proudly Presented By", maxSponsors: 1, showDescription: true, priceCents: 150000, sortOrder: 0 }, { name: "Supporting Sponsor", displayStyle: "supporting", maxSponsors: 2, priceCents: 25000, sortOrder: 1 }] } }, include: { levels: { orderBy: { sortOrder: "asc" } } } });
    const [presentLevel, supportLevel] = res.levels;
    const mkSponsor = async (name: string) => { const s = await db.sponsor.create({ data: { name: `SPTEST ${name}`, linkUrl: "https://example.com/" + name, logoUrl: "https://cdn.example.com/" + name + ".png", description: `${name} desc`, contactEmail: `${name}@private.example`, contactPhone: "330-555-0100", internalNotes: "PRIVATE NOTE" } }); created.sponsors.push(s.id); return s; };
    const now = new Date();
    const day = 86400_000;

    await test("public data: invitation only, nothing private, until sponsors are added", async () => {
      const p = (await SV.getPublicSponsorship(KEY))!;
      assert.deepEqual(p.presenting, []); assert.deepEqual(p.supporting, []);
      assert.equal(p.topCta?.headline, "Sponsor the Test Guide", "presenting spot open → the opportunity sits in the band below the header");
      assert.equal(p.topCta?.href, `/sponsor/${KEY}/`);
      assert.equal(p.bottomCta, null, "never twice");
    });

    const hardware = await mkSponsor("hardware");
    const cocoa = await mkSponsor("cocoa");
    const bakery = await mkSponsor("bakery");
    const pres = await db.sponsorshipAgreement.create({ data: { sponsorId: hardware.id, resourceId: res.id, levelId: presentLevel.id, startsAt: new Date(now.getTime() - day), endsAt: new Date(now.getTime() + 30 * day), priceCents: 150000, notes: "PRIVATE AGREEMENT NOTE" } });
    const sup = await db.sponsorshipAgreement.create({ data: { sponsorId: cocoa.id, resourceId: res.id, levelId: supportLevel.id, startsAt: new Date(now.getTime() - day), endsAt: null, priceCents: 25000 } });
    const expired = await db.sponsorshipAgreement.create({ data: { sponsorId: bakery.id, resourceId: res.id, levelId: supportLevel.id, startsAt: new Date(now.getTime() - 60 * day), endsAt: new Date(now.getTime() - day), priceCents: 25000 } });

    await test("public data: confirmed live sponsors by level; expired hidden; links counted through /go/; no prices, contacts or notes", async () => {
      const p = (await SV.getPublicSponsorship(KEY))!;
      assert.equal(p.presenting[0].publicLabel, "Proudly Presented By");
      assert.equal(p.presenting[0].sponsors[0].name, "SPTEST hardware"); assert.equal(p.presenting[0].sponsors[0].description, "hardware desc");
      assert.equal(p.presenting[0].sponsors[0].href, `/go/sponsor/${pres.id}/`);
      assert.deepEqual(p.supporting[0].sponsors.map((s) => s.name), ["SPTEST cocoa"]);
      assert.equal(p.supporting[0].sponsors[0].description, null, "supporting level doesn't show descriptions");
      const json = JSON.stringify(p);
      for (const secret of ["150000", "25000", "private.example", "330-555", "PRIVATE", "priceCents"]) assert.ok(!json.includes(secret), secret);
      assert.equal(p.topCta, null, "a live presenting sponsor replaces the opportunity");
      assert.ok(p.bottomCta, "one supporting spot still open → invitation at the bottom");
    });

    await test("placement settings: supporting and presenting placements can be hidden per resource", async () => {
      await db.sponsorshipResource.update({ where: { id: res.id }, data: { supportingPlacement: "hidden" } });
      let p = (await SV.getPublicSponsorship(KEY))!;
      assert.deepEqual(p.supporting, []); assert.equal(p.presenting.length, 1);
      await db.sponsorshipResource.update({ where: { id: res.id }, data: { supportingPlacement: "bottom", presentingPlacement: "hidden" } });
      p = (await SV.getPublicSponsorship(KEY))!;
      assert.deepEqual(p.presenting, []); assert.equal(p.supporting.length, 1);
      await db.sponsorshipResource.update({ where: { id: res.id }, data: { presentingPlacement: "below_header" } });
    });

    await test("invitation hides when every level is full, when inquiries are off; everything hides when sponsorships are off; paused and future sponsors hidden", async () => {
      const fut = await db.sponsorshipAgreement.create({ data: { sponsorId: bakery.id, resourceId: res.id, levelId: supportLevel.id, startsAt: new Date(now.getTime() + 5 * day), priceCents: 0 } });
      let p = (await SV.getPublicSponsorship(KEY))!;
      assert.equal(p.topCta ?? p.bottomCta, null, "presenting 1/1, supporting 2/2 (a future agreement holds its spot)");
      assert.ok(!JSON.stringify(p).includes("bakery"), "future sponsor not shown yet");
      await db.sponsorshipAgreement.update({ where: { id: fut.id }, data: { status: "inactive" } });
      p = (await SV.getPublicSponsorship(KEY))!;
      assert.ok(p.bottomCta, "a paused agreement frees the spot");
      await db.sponsorshipResource.update({ where: { id: res.id }, data: { inquiriesEnabled: false } });
      const off = (await SV.getPublicSponsorship(KEY))!;
      assert.equal(off.topCta ?? off.bottomCta, null);
      await db.sponsorshipResource.update({ where: { id: res.id }, data: { inquiriesEnabled: true, enabled: false } });
      assert.equal(await SV.getPublicSponsorship(KEY), null);
      assert.ok(await SV.getPublicSponsorship(KEY, new Date(), { preview: true }), "admin preview still works");
      await db.sponsorshipResource.update({ where: { id: res.id }, data: { enabled: true } });
      await db.sponsorshipAgreement.delete({ where: { id: fut.id } });
    });

    await test("analytics: page views, unique daily visitors, impressions and clicks are separate; only live agreements count; CTR", async () => {
      await SV.recordPageView(KEY, "v1"); await SV.recordPageView(KEY, "v1"); await SV.recordPageView(KEY, "v2");
      assert.equal(await SV.recordSponsorEvents(KEY, "impression", [pres.id, sup.id, expired.id]), 2, "expired agreement ignored");
      await SV.recordSponsorEvents(KEY, "impression", [pres.id]);
      await SV.recordSponsorEvents(KEY, "click", [pres.id]);
      assert.equal(await SV.recordSponsorEvents("christmas-lights", "click", [pres.id]), 0, "agreement must belong to the resource");
      const { from, to } = A.parseRange(null, null, 7);
      const r = await A.sponsorAnalytics({ from, to, resourceKey: KEY });
      const row = r.rows.find((x) => x.a.id === pres.id)!;
      assert.equal(row.impressions, 2); assert.equal(row.clicks, 1); assert.equal(row.ctr, 0.5);
      assert.equal(row.resourcePageViews, 3); assert.equal(row.resourceUniqueVisitors, 2);
      const one = await A.sponsorAnalytics({ from, to, agreementId: sup.id });
      assert.equal(one.rows.length, 1); assert.equal(one.rows[0].impressions, 1);
    });

    await test("payments: partial then paid; outstanding in the overview", async () => {
      await db.sponsorshipPayment.create({ data: { agreementId: pres.id, amountCents: 50000, method: "check", paidAt: new Date() } });
      assert.equal((await SV.syncPaymentStatus(pres.id)).status, "partial");
      const o = await A.overviewStats();
      assert.ok(o.outstandingList.some((x) => x.id === pres.id && x.balance === 100000));
      assert.ok(o.revenueByResource.some((x) => x.key === KEY && x.paid === 50000 && x.agreed >= 150000));
      await db.sponsorshipPayment.create({ data: { agreementId: pres.id, amountCents: 100000, method: "card", paidAt: new Date() } });
      assert.equal((await SV.syncPaymentStatus(pres.id)).status, "paid");
    });

    await test("renewal: next period linked to the old one; benefits copied with nothing completed; payments start fresh", async () => {
      await db.sponsorshipBenefit.create({ data: { agreementId: pres.id, kind: "newsletter_mention", label: "Newsletter mention", promised: 3, completed: 2 } });
      const next = await SV.renewAgreement(pres.id);
      const n = await db.sponsorshipAgreement.findUniqueOrThrow({ where: { id: next.id }, include: { benefits: true, payments: true } });
      assert.equal(n.renewedFromId, pres.id); assert.equal(n.priceCents, 150000); assert.equal(n.paymentStatus, "unpaid"); assert.equal(n.payments.length, 0);
      assert.equal(n.benefits[0].promised, 3); assert.equal(n.benefits[0].completed, 0);
      assert.ok(n.startsAt > pres.endsAt!, "starts after the current period ends");
    });

    await test("expiry: ended agreements become expired (and stop showing); the two-week notice is sent once", async () => {
      assert.ok((await SV.expireAgreements()) >= 1);
      assert.equal((await db.sponsorshipAgreement.findUniqueOrThrow({ where: { id: expired.id } })).status, "expired");
      await db.sponsorshipAgreement.update({ where: { id: sup.id }, data: { endsAt: new Date(now.getTime() + 3 * day) } });
      const first = await SV.takeExpiringForNotice();
      assert.ok(first.some((a) => a.id === sup.id));
      assert.ok(!(await SV.takeExpiringForNotice()).some((a) => a.id === sup.id), "not announced twice");
    });

    await test("inquiry → sponsorship without re-entering details; reuses the profile; inquiry marked won", async () => {
      const q = await db.sponsorshipInquiry.create({ data: { resourceId: res.id, levelId: supportLevel.id, businessName: "SPTEST Pizza Place", contactName: "Pat Doe", email: "pat@pizza.example", phone: "330-555-0199", website: "https://pizza.example/" } });
      const r1 = await A.convertInquiry(q.id, null);
      const a = await db.sponsorshipAgreement.findUniqueOrThrow({ where: { id: r1.agreementId }, include: { sponsor: true } });
      assert.equal(a.status, "draft", "nothing goes public until activated");
      assert.equal(a.paymentStatus, "unpaid", "never marked no-charge just because a price isn't set yet");
      assert.equal(a.levelId, supportLevel.id); assert.equal(a.priceCents, 25000, "level price as a starting point");
      assert.equal(a.sponsor.contactEmail, "pat@pizza.example"); assert.equal(a.sponsor.linkUrl, "https://pizza.example/");
      assert.equal((await db.sponsorshipInquiry.findUniqueOrThrow({ where: { id: q.id } })).status, "won");
      const q2 = await db.sponsorshipInquiry.create({ data: { resourceId: res.id, businessName: "SPTEST pizza place", contactName: "Pat", email: "other@pizza.example" } });
      const r2 = await A.convertInquiry(q2.id, null);
      assert.equal(r2.sponsorId, r1.sponsorId, "same business → same sponsor profile");
    });
  } finally {
    await cleanup();
    await db.$disconnect();
  }
  console.log(results.join("\n"));
  console.log(failed ? `${failed} FAILED` : `All ${results.length} sponsorship tests passed`);
  process.exit(failed ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(1); });
