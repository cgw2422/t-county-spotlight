/**
 * Listing type conversion tests (business ⇄ church ⇄ nonprofit, pending application → church).
 *
 *   DATABASE_URL=postgresql://tcs:tcs@localhost:5432/tcs npx tsx --conditions=react-server scripts/test-listing-conversion.ts
 *
 * Real conversions against the database: shared fields, photos, creation date, approval and claimed state, owners
 * (same accounts, roles mapped), events, saves and redirects carry over; church ⇄ nonprofit keeps the same record;
 * converting back reuses the archived record (no duplicates, no redirect loops); pending listings stay pending;
 * active paid memberships, pending claims and duplicates block the conversion with nothing changed; a failure in
 * the middle of a conversion rolls everything back; every conversion is logged and audited.
 */
import assert from "node:assert/strict";

const results: string[] = [];
let failed = 0;
async function test(name: string, fn: () => Promise<void> | void) {
  try { await fn(); results.push(`PASS ${name}`); } catch (e) { failed++; results.push(`FAIL ${name}: ${(e as Error).message.split("\n").slice(0, 8).join(" | ")}`); }
}

async function main() {
  const { db } = await import("@/lib/db");
  const C = await import("@/lib/listing-conversion");
  const PFX = "lctest-";
  const cleanup = async () => {
    await db.$executeRawUnsafe(`DROP TRIGGER IF EXISTS lctest_fail ON "ListingConversion"`);
    await db.$executeRawUnsafe(`DROP FUNCTION IF EXISTS lctest_fail_fn()`);
    const bIds = (await db.business.findMany({ where: { OR: [{ slug: { startsWith: PFX } }, { name: { startsWith: "LC Test" } }] }, select: { id: true } })).map((x) => x.id);
    const oIds = (await db.organization.findMany({ where: { OR: [{ slug: { startsWith: PFX } }, { name: { startsWith: "LC Test" } }] }, select: { id: true } })).map((x) => x.id);
    await db.listingConversion.deleteMany({ where: { OR: [{ fromId: { in: [...bIds, ...oIds] } }, { toId: { in: [...bIds, ...oIds] } }] } });
    await db.redirect.deleteMany({ where: { OR: [{ fromPath: { contains: PFX } }, { toPath: { contains: PFX } }, { fromPath: { contains: "lc-test" } }, { toPath: { contains: "lc-test" } }] } });
    await db.event.deleteMany({ where: { slug: { startsWith: PFX } } });
    await db.subscription.deleteMany({ where: { businessId: { in: bIds } } });
    await db.membershipPlan.deleteMany({ where: { slug: { startsWith: PFX } } });
    await db.businessApplication.deleteMany({ where: { businessName: { startsWith: "LC Test" } } });
    await db.auditLog.deleteMany({ where: { action: "listing.convert", entityId: { in: [...bIds, ...oIds] } } });
    await db.business.deleteMany({ where: { id: { in: bIds } } });
    await db.organization.deleteMany({ where: { id: { in: oIds } } });
    await db.user.deleteMany({ where: { email: { startsWith: PFX } } });
  };
  await cleanup();
  const admin = await db.user.create({ data: { email: `${PFX}admin@example.com`, role: "ADMIN" } });
  const owner = await db.user.create({ data: { email: `${PFX}pastor@example.com`, name: "Pastor Dan", role: "BUSINESS_OWNER" } });
  const mgr = await db.user.create({ data: { email: `${PFX}mgr@example.com`, role: "BUSINESS_OWNER" } });
  const fan = await db.user.create({ data: { email: `${PFX}fan@example.com`, role: "MEMBER" } });
  const created = new Date("2025-03-04T12:00:00Z");
  const day = 86400_000;
  try {
    // An approved, claimed "business" that is really a church, with photos, events, a save and a manager.
    const biz = await db.business.create({
      data: {
        slug: `${PFX}grace-church`, name: "LC Test Grace Church", tagline: "All are welcome", description: "<p>Sunday worship</p>", logoUrl: "/media/logo.png", coverUrl: "/media/cover.jpg",
        coverFocusX: 30, coverFocusY: 60, address: "1 Church St", city: "Dover", zip: "44622", phone: "330-555-0101", email: "office@grace.example", emailPublic: true, website: "https://grace.example",
        socials: { facebook: "https://facebook.com/grace" }, status: "PUBLISHED", publishedAt: created, createdAt: created, legacyPath: `/old/${PFX}grace/`,
        photos: { create: [{ url: "/media/p1.jpg", alt: "Sanctuary", sortOrder: 0, isPrimary: true }, { url: "/media/p2.jpg", alt: "Choir", sortOrder: 1 }] },
        owners: { create: [{ userId: owner.id, role: "OWNER" }, { userId: mgr.id, role: "MANAGER" }] },
      },
    });
    await db.event.create({ data: { slug: `${PFX}ev1`, title: "LC Test Christmas Eve Service", startAt: new Date(Date.now() + 5 * day), status: "PUBLISHED", businessId: biz.id } });
    await db.savedItem.create({ data: { userId: fan.id, type: "BUSINESS", targetId: biz.id } });
    let churchId = "";

    await test("business → church: same details, photos, creation date, approval, owners, events, saves; old URLs redirect", async () => {
      const prev = await C.conversionPreview({ kind: "business", id: biz.id });
      const opt = prev!.options.find((o) => o.to === "CHURCH")!;
      assert.deepEqual(opt.blockers, []);
      assert.ok(opt.changes.some((c) => /2 owners\/managers keep access/.test(c)), opt.changes.join(" / "));
      const r = await C.convertListing({ kind: "business", id: biz.id }, "CHURCH", admin.id);
      assert.ok(r.ok, !r.ok ? r.error : "");
      churchId = r.ok ? r.id : "";
      const o = await db.organization.findUniqueOrThrow({ where: { id: churchId }, include: { members: true, events: true } });
      assert.equal(o.kind, "CHURCH");
      for (const k of ["name", "tagline", "description", "logoUrl", "coverUrl", "coverFocusX", "coverFocusY", "address", "city", "zip", "phone", "email", "emailPublic", "website"] as const) assert.deepEqual(o[k], biz[k], k);
      assert.deepEqual(o.socials, biz.socials);
      assert.deepEqual(C.readOrgPhotos(o.photos).map((p) => [p.url, p.alt]), [["/media/p1.jpg", "Sanctuary"], ["/media/p2.jpg", "Choir"]]);
      assert.equal(o.createdAt.toISOString(), created.toISOString(), "original creation date");
      assert.equal(o.status, "APPROVED"); assert.equal(o.isPublished, true); assert.equal(o.ownershipStatus, "CLAIMED");
      assert.deepEqual(o.members.map((m) => [m.userId, m.role]).sort(), [[mgr.id, "ADMIN"], [owner.id, "OWNER"]].sort());
      assert.equal(o.events.length, 1);
      assert.equal(await db.savedItem.count({ where: { userId: fan.id, type: "ORGANIZATION", targetId: o.id } }), 1);
      const old = await db.business.findUniqueOrThrow({ where: { id: biz.id } });
      assert.ok(old.deletedAt); assert.equal(old.convertedToOrganizationId, o.id);
      assert.equal(await db.businessOwner.count({ where: { businessId: biz.id } }), 0, "no stale business access");
      assert.equal(await db.businessPhoto.count({ where: { businessId: biz.id } }), 2, "kept with the archived record");
      assert.equal((await db.redirect.findUnique({ where: { fromPath: `/business/${PFX}grace-church/` } }))?.toPath, `/churches/${o.slug}/`);
      assert.equal((await db.redirect.findUnique({ where: { fromPath: `/old/${PFX}grace/` } }))?.toPath, `/churches/${o.slug}/`);
      const log = await db.listingConversion.findFirstOrThrow({ where: { fromId: biz.id } });
      assert.deepEqual([log.fromType, log.toType, log.toId, log.adminId], ["BUSINESS", "CHURCH", o.id, admin.id]);
      assert.equal(await db.auditLog.count({ where: { action: "listing.convert", entityId: o.id, userId: admin.id } }), 1);
    });

    await test("church → nonprofit: the same record, only the type changes; the church URL redirects", async () => {
      const r = await C.convertListing({ kind: "organization", id: churchId }, "NONPROFIT", admin.id);
      assert.ok(r.ok, !r.ok ? r.error : "");
      assert.equal(r.ok && r.id, churchId);
      const o = await db.organization.findUniqueOrThrow({ where: { id: churchId }, include: { _count: { select: { members: true, events: true } } } });
      assert.equal(o.kind, "NONPROFIT"); assert.equal(o._count.members, 2); assert.equal(o._count.events, 1);
      assert.equal((await db.redirect.findUnique({ where: { fromPath: `/churches/${o.slug}/` } }))?.toPath, `/organizations/${o.slug}/`);
      assert.equal((await db.redirect.findUnique({ where: { fromPath: `/business/${PFX}grace-church/` } }))?.toPath, `/organizations/${o.slug}/`, "older redirects updated (one hop)");
    });

    await test("nonprofit → business: reuses the original business record (no duplicate), roles, events, saves back; no loops", async () => {
      const r = await C.convertListing({ kind: "organization", id: churchId }, "BUSINESS", admin.id);
      assert.ok(r.ok, !r.ok ? r.error : "");
      assert.equal(r.ok && r.id, biz.id, "same business record restored");
      const b = await db.business.findUniqueOrThrow({ where: { id: biz.id }, include: { owners: true, photos: true, events: true } });
      assert.equal(b.deletedAt, null); assert.equal(b.convertedToOrganizationId, null); assert.equal(b.status, "PUBLISHED");
      assert.deepEqual(b.owners.map((x) => [x.userId, x.role]).sort(), [[mgr.id, "MANAGER"], [owner.id, "OWNER"]].sort());
      assert.equal(b.photos.length, 2, "photos not duplicated");
      assert.equal(b.events.length, 1);
      assert.equal(await db.savedItem.count({ where: { userId: fan.id, type: "BUSINESS", targetId: biz.id } }), 1);
      const o = await db.organization.findUniqueOrThrow({ where: { id: churchId } });
      assert.ok(o.deletedAt); assert.equal(o.convertedToBusinessId, biz.id);
      assert.equal(await db.organizationMember.count({ where: { organizationId: churchId } }), 0);
      assert.equal(await db.redirect.count({ where: { fromPath: `/business/${PFX}grace-church/` } }), 0, "no redirect away from the live page");
      assert.equal((await db.redirect.findUnique({ where: { fromPath: `/organizations/${o.slug}/` } }))?.toPath, `/business/${PFX}grace-church/`);
      assert.equal(await db.business.count({ where: { name: "LC Test Grace Church" } }), 1);
      // …and to a church again: the archived organization is reused too.
      const again = await C.convertListing({ kind: "business", id: biz.id }, "CHURCH", admin.id);
      assert.ok(again.ok && again.id === churchId, "same organization record reused");
      assert.equal(await db.organization.count({ where: { name: "LC Test Grace Church" } }), 1);
      assert.equal(C.readOrgPhotos((await db.organization.findUniqueOrThrow({ where: { id: churchId } })).photos).length, 2);
    });

    await test("pending, unclaimed business → nonprofit stays pending and unclaimed; org → business sets a free, owner-managed business", async () => {
      const p = await db.business.create({ data: { slug: `${PFX}pantry`, name: "LC Test Food Pantry", city: "Dover", status: "PENDING" } });
      const r = await C.convertListing({ kind: "business", id: p.id }, "NONPROFIT", admin.id);
      assert.ok(r.ok);
      const o = await db.organization.findUniqueOrThrow({ where: { id: r.ok ? r.id : "" } });
      assert.equal(o.status, "PENDING"); assert.equal(o.ownershipStatus, "UNCLAIMED"); assert.equal(o.kind, "NONPROFIT");
      // A church registered as a church (approved but unpublished) whose member is a plain resident account.
      const resident = await db.user.create({ data: { email: `${PFX}resident@example.com`, role: "MEMBER" } });
      const ch = await db.organization.create({ data: { slug: `${PFX}hope`, name: "LC Test Hope Bakery", kind: "CHURCH", status: "APPROVED", isPublished: false, city: "Dover", ownershipStatus: "CLAIMED", members: { create: { userId: resident.id, role: "OWNER" } } } });
      const r2 = await C.convertListing({ kind: "organization", id: ch.id }, "BUSINESS", admin.id);
      assert.ok(r2.ok, !r2.ok ? r2.error : "");
      const b = await db.business.findUniqueOrThrow({ where: { id: r2.ok ? r2.id : "" }, include: { owners: true, subscriptions: true } });
      assert.equal(b.status, "DRAFT", "approved but unpublished stays hidden");
      assert.deepEqual(b.owners.map((x) => x.role), ["OWNER"]);
      assert.equal(b.subscriptions.length, 0, "free business membership (no subscription)");
      assert.equal((await db.user.findUniqueOrThrow({ where: { id: resident.id } })).role, "BUSINESS_OWNER", "can open the business dashboard");
    });

    await test("blocked with nothing changed: active paid membership, pending claim, duplicate listing", async () => {
      const plan = await db.membershipPlan.create({ data: { slug: `${PFX}premium`, name: "Premium", entitlements: {} } });
      const paid = await db.business.create({ data: { slug: `${PFX}paid`, name: "LC Test Paid Chapel", city: "Dover", status: "PUBLISHED" } });
      await db.subscription.create({ data: { businessId: paid.id, planId: plan.id, status: "ACTIVE", source: "stripe", currentPeriodEnd: new Date(Date.now() + 20 * day) } });
      const r = await C.convertListing({ kind: "business", id: paid.id }, "CHURCH", admin.id);
      assert.ok(!r.ok && /active paid Premium membership/.test(r.error), JSON.stringify(r));
      assert.equal((await db.business.findUniqueOrThrow({ where: { id: paid.id } })).deletedAt, null);
      assert.equal(await db.subscription.count({ where: { businessId: paid.id, status: "ACTIVE" } }), 1, "billing untouched");

      const claimed = await db.business.create({ data: { slug: `${PFX}claim`, name: "LC Test Claim Chapel", city: "Dover", status: "PUBLISHED" } });
      await db.businessApplication.create({ data: { businessName: "LC Test Claim Chapel", email: `${PFX}c@example.com`, status: "PENDING", businessId: claimed.id, data: { claim: { businessId: claimed.id, name: "x" } } } });
      const r2 = await C.convertListing({ kind: "business", id: claimed.id }, "CHURCH", admin.id);
      assert.ok(!r2.ok && /claim request is waiting/.test(r2.error));

      await db.organization.create({ data: { slug: `${PFX}dupe`, name: "LC Test Dup Church", kind: "CHURCH", city: "Dover", status: "APPROVED" } });
      const d = await db.business.create({ data: { slug: `${PFX}dupb`, name: "LC Test Dup Church", city: "Dover", status: "PUBLISHED" } });
      const r3 = await C.convertListing({ kind: "business", id: d.id }, "CHURCH", admin.id);
      assert.ok(!r3.ok && /already listed/.test(r3.error));
      assert.equal(await db.organization.count({ where: { name: "LC Test Dup Church" } }), 1);
    });

    await test("a failure mid-conversion rolls back everything (no partial changes)", async () => {
      const f = await db.business.create({ data: { slug: `${PFX}fail`, name: "LC Test Rollback Church", city: "Bolivar", status: "PUBLISHED", owners: { create: { userId: owner.id, role: "OWNER" } } } });
      await db.event.create({ data: { slug: `${PFX}ev-fail`, title: "LC Test Rollback Event", startAt: new Date(Date.now() + 3 * day), status: "PUBLISHED", businessId: f.id } });
      // The conversion log is written last inside the transaction: make that write fail.
      await db.$executeRawUnsafe(`CREATE OR REPLACE FUNCTION lctest_fail_fn() RETURNS trigger AS $$ BEGIN RAISE EXCEPTION 'simulated failure'; END $$ LANGUAGE plpgsql`);
      await db.$executeRawUnsafe(`CREATE TRIGGER lctest_fail BEFORE INSERT ON "ListingConversion" FOR EACH ROW EXECUTE FUNCTION lctest_fail_fn()`);
      const origErr = console.error; console.error = () => {};
      const r = await C.convertListing({ kind: "business", id: f.id }, "CHURCH", admin.id);
      console.error = origErr;
      await db.$executeRawUnsafe(`DROP TRIGGER IF EXISTS lctest_fail ON "ListingConversion"`);
      assert.ok(!r.ok && /nothing was changed/.test(r.error), JSON.stringify(r));
      const b = await db.business.findUniqueOrThrow({ where: { id: f.id }, include: { owners: true, events: true } });
      assert.equal(b.deletedAt, null); assert.equal(b.owners.length, 1); assert.equal(b.events.length, 1);
      assert.equal(await db.organization.count({ where: { name: "LC Test Rollback Church" } }), 0, "no half-created church");
      assert.equal(await db.redirect.count({ where: { fromPath: `/business/${PFX}fail/` } }), 0);
    });

    await test("pending application → church: applicant owns the new pending registration; application closed as converted", async () => {
      const app = await db.businessApplication.create({ data: { businessName: "LC Test New Life Church", email: `${PFX}nl@example.com`, contactName: "Pastor Kim", phone: "330-555-0303", city: "Sugarcreek", message: "We meet Sundays at 10.", userId: owner.id, status: "PENDING", data: { source: "public_form" } } });
      const prev = await C.conversionPreview({ kind: "application", id: app.id });
      assert.deepEqual(prev!.options.map((o) => o.to), ["CHURCH", "NONPROFIT"]);
      const r = await C.convertListing({ kind: "application", id: app.id }, "CHURCH", admin.id);
      assert.ok(r.ok, !r.ok ? r.error : "");
      const o = await db.organization.findUniqueOrThrow({ where: { id: r.ok ? r.id : "" }, include: { members: true } });
      assert.deepEqual([o.kind, o.status, o.ownershipStatus, o.phone, o.city], ["CHURCH", "PENDING", "CLAIMED", "330-555-0303", "Sugarcreek"]);
      assert.deepEqual(o.members.map((m) => [m.userId, m.role]), [[owner.id, "OWNER"]]);
      const a = await db.businessApplication.findUniqueOrThrow({ where: { id: app.id } });
      assert.equal(a.status, "APPROVED"); assert.equal(a.businessId, null);
      assert.equal((a.data as Record<string, { organizationId: string }>).convertedTo.organizationId, o.id);
      const again = await C.convertListing({ kind: "application", id: app.id }, "CHURCH", admin.id);
      assert.ok(!again.ok && /already reviewed/.test(again.error), "no duplicate from a second click");
      assert.equal(await db.organization.count({ where: { name: "LC Test New Life Church" } }), 1);
    });
  } finally {
    await cleanup();
    await db.$disconnect();
  }
  console.log(results.join("\n"));
  console.log(failed ? `${failed} FAILED` : `All ${results.length} listing conversion tests passed`);
  process.exit(failed ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(1); });
