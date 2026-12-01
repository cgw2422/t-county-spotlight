/**
 * Advertising & sponsorship interest tests.
 *
 *   DATABASE_URL=postgresql://tcs:tcs@localhost:5432/tcs npx tsx --conditions=react-server scripts/test-advertising-interest.ts
 *
 * Off by default for businesses; turning it on/off records when and by whom (and is audited) and never touches
 * membership, status or features; unchanged saves are no-ops; the opt-in on an application is read correctly;
 * the leads list uses the best available contact (owner → business → approved application) and excludes deleted
 * listings; the CSV has the requested columns and neutralises spreadsheet formulas.
 */
import assert from "node:assert/strict";

const results: string[] = [];
let failed = 0;
async function test(name: string, fn: () => Promise<void> | void) {
  try { await fn(); results.push(`PASS ${name}`); } catch (e) { failed++; results.push(`FAIL ${name}: ${(e as Error).message.split("\n").slice(0, 6).join(" | ")}`); }
}

async function main() {
  const { db } = await import("@/lib/db");
  const A = await import("@/lib/advertising-interest");
  const { applicationWantsAdvertising } = await import("@/lib/applications");
  const PFX = "adtest-";
  const cleanup = async () => {
    const ids = (await db.business.findMany({ where: { slug: { startsWith: PFX } }, select: { id: true } })).map((b) => b.id);
    await db.auditLog.deleteMany({ where: { entityType: "Business", entityId: { in: ids } } });
    await db.businessApplication.deleteMany({ where: { businessId: { in: ids } } });
    await db.business.deleteMany({ where: { id: { in: ids } } });
    await db.user.deleteMany({ where: { email: { startsWith: PFX } } });
  };
  await cleanup();
  try {
    await test("application opt-in is read from the application only when explicitly true", () => {
      assert.equal(applicationWantsAdvertising({ data: { advertisingInterest: true } }), true);
      assert.equal(applicationWantsAdvertising({ data: { advertisingInterest: false } }), false);
      assert.equal(applicationWantsAdvertising({ data: { advertisingInterest: "on" } }), false);
      assert.equal(applicationWantsAdvertising({ data: null }), false);
    });

    const owner = await db.user.create({ data: { email: `${PFX}owner@example.com`, firstName: "Pat", lastName: "Baker", role: "BUSINESS_OWNER" } });
    const biz = await db.business.create({ data: { slug: `${PFX}bakery`, name: "Adtest Bakery", phone: "330-555-0100", status: "PUBLISHED", city: "Dover", categories: { connectOrCreate: { where: { slug: `${PFX}bakeries` }, create: { slug: `${PFX}bakeries`, name: "Bakeries" } } } } });
    await db.businessOwner.create({ data: { userId: owner.id, businessId: biz.id, role: "OWNER" } });

    await test("off by default; turning it on records when and by whom, audited; membership/status untouched", async () => {
      assert.equal((await db.business.findUniqueOrThrow({ where: { id: biz.id } })).advertisingInterest, false);
      const before = await db.business.findUniqueOrThrow({ where: { id: biz.id }, select: { status: true, isFeatured: true } });
      assert.equal(await A.setAdvertisingInterest(biz.id, true, { userId: owner.id, source: "dashboard" }), true);
      const after = await db.business.findUniqueOrThrow({ where: { id: biz.id } });
      assert.equal(after.advertisingInterest, true);
      assert.ok(after.advertisingInterestUpdatedAt && Date.now() - after.advertisingInterestUpdatedAt.getTime() < 60_000);
      assert.equal(after.advertisingInterestUpdatedById, owner.id);
      assert.deepEqual({ status: after.status, isFeatured: after.isFeatured }, before);
      assert.equal(await db.auditLog.count({ where: { entityId: biz.id, action: "business.advertising_interest_on" } }), 1);
      assert.equal(await A.setAdvertisingInterest(biz.id, true, { userId: owner.id, source: "dashboard" }), false, "unchanged = no-op");
      assert.equal(await db.auditLog.count({ where: { entityId: biz.id, action: { startsWith: "business.advertising_interest" } } }), 1);
    });

    await test("leads: owner's name and email, business phone and category; off or deleted listings excluded", async () => {
      const app = await db.businessApplication.create({ data: { businessName: "Adtest Shop", email: `${PFX}shop@example.com`, contactName: "Sam Shop", phone: "330-555-0200", status: "APPROVED" } });
      const shop = await db.business.create({ data: { slug: `${PFX}shop`, name: "=Adtest Shop", status: "PUBLISHED", advertisingInterest: true } });
      await db.businessApplication.update({ where: { id: app.id }, data: { businessId: shop.id } });
      await db.business.create({ data: { slug: `${PFX}gone`, name: "Adtest Gone", advertisingInterest: true, deletedAt: new Date() } });
      await db.business.create({ data: { slug: `${PFX}no`, name: "Adtest No" } });
      const leads = (await A.getAdvertisingLeads()).filter((l) => l.name.includes("Adtest"));
      assert.deepEqual(leads.map((l) => l.name).sort(), ["=Adtest Shop", "Adtest Bakery"]);
      const bakery = leads.find((l) => l.name === "Adtest Bakery")!;
      assert.deepEqual([bakery.contactName, bakery.email, bakery.phone, bakery.categories], ["Pat Baker", `${PFX}owner@example.com`, "330-555-0100", "Bakeries"]);
      const s = leads.find((l) => l.name === "=Adtest Shop")!;
      assert.deepEqual([s.contactName, s.email, s.phone], ["Sam Shop", `${PFX}shop@example.com`, "330-555-0200"], "falls back to the approved application");
      const csv = A.advertisingLeadsCsv(leads);
      assert.match(csv, /^﻿"Business name","Contact name","Email","Phone","Business category","City","Interested since"\r\n/);
      assert.ok(csv.includes(`"'=Adtest Shop"`), "spreadsheet formulas neutralised");
    });

    await test("turning it off keeps the listing as is and records the change", async () => {
      assert.equal(await A.setAdvertisingInterest(biz.id, false, { userId: owner.id, source: "dashboard" }), true);
      const b = await db.business.findUniqueOrThrow({ where: { id: biz.id } });
      assert.equal(b.advertisingInterest, false); assert.equal(b.status, "PUBLISHED");
      assert.equal(await db.auditLog.count({ where: { entityId: biz.id, action: "business.advertising_interest_off" } }), 1);
    });
  } finally {
    await cleanup();
    await db.businessCategory.deleteMany({ where: { slug: { startsWith: PFX } } });
    await db.$disconnect();
  }
  console.log(results.join("\n"));
  console.log(failed ? `${failed} FAILED` : `All ${results.length} advertising interest tests passed`);
  process.exit(failed ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(1); });
