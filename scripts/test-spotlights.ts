/**
 * Business Spotlight (derived) + Featured Local Businesses ordering tests against the local DB.
 *
 *   DATABASE_URL=postgresql://tcs:tcs@localhost:5432/tcs npx tsx --conditions=react-server scripts/test-spotlights.ts
 *
 * Creates TEST-prefixed businesses/articles/placements and deletes them at the end.
 * Refuses to run when DATABASE_URL does not point at localhost.
 */
import "dotenv/config";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

const dbUrl = process.env.DATABASE_URL ?? "";
if (!/@(localhost|127\.0\.0\.1)(:\d+)?\//.test(dbUrl)) throw new Error("test-spotlights only runs against a local database.");

const P = "test-spot-";
let n = 0;
async function t(name: string, fn: () => Promise<void> | void) { await fn(); n++; console.log(`  ✓ ${name}`); }

async function main() {
  const { db } = await import("../src/lib/db");
  const { businessCardSelect } = await import("../src/lib/queries");
  const { spotlightArticlesSelect, spotlightFrom, hasPublishedSpotlightWhere, getBusinessSpotlightArticles } = await import("../src/lib/spotlights");

  const cleanup = async () => {
    await db.placement.deleteMany({ where: { title: { startsWith: "TEST " } } });
    await db.article.deleteMany({ where: { slug: { startsWith: P } } });
    await db.business.deleteMany({ where: { slug: { startsWith: P } } });
    await db.user.deleteMany({ where: { email: { startsWith: P } } });
  };
  await cleanup();

  const day = 86400_000;
  const now = Date.now();
  const biz = (slug: string, extra: Record<string, unknown> = {}) =>
    db.business.create({ data: { slug: P + slug, name: `TEST ${slug}`, status: "PUBLISHED", publishedAt: new Date(now - 30 * day), ...extra } });
  const article = (slug: string, businessId: string | null, extra: Record<string, unknown> = {}) =>
    db.article.create({
      data: {
        slug: P + slug, title: `TEST ${slug}`, content: "<p>TEST</p>", kind: "SPOTLIGHT", status: "PUBLISHED", publishedAt: new Date(now - day), ...extra,
        ...(businessId ? { businesses: { create: { businessId } } } : {}),
      },
    });
  const spot = async (id: string) =>
    spotlightFrom((await db.business.findUniqueOrThrow({ where: { id }, select: { articles: spotlightArticlesSelect() } })).articles);
  const card = async (id: string) => {
    const b = await db.business.findUniqueOrThrow({ where: { id }, select: businessCardSelect() });
    return spotlightFrom(b.articles);
  };

  try {
    console.log("Derived spotlight");
    const a = await biz("a");
    await t("published SPOTLIGHT linked → spotlight href + title (card select + direct select)", async () => {
      await article("a-story", a.id);
      assert.deepEqual(await spot(a.id), { href: `/articles/${P}a-story/`, title: "TEST a-story" });
      assert.deepEqual(await card(a.id), { href: `/articles/${P}a-story/`, title: "TEST a-story" });
    });
    await t("legacyPath is the canonical href", async () => {
      const b = await biz("legacy");
      await article("legacy-story", b.id, { legacyPath: `/2024/05/${P}legacy-story/` });
      assert.equal((await spot(b.id))?.href, `/2024/05/${P}legacy-story/`);
    });
    const none = async (slug: string, extra: Record<string, unknown>) => {
      const b = await biz(slug);
      await article(`${slug}-story`, b.id, extra);
      assert.equal(await spot(b.id), null);
      assert.equal(await card(b.id), null);
      assert.equal(await db.business.count({ where: { id: b.id, ...hasPublishedSpotlightWhere() } }), 0);
    };
    await t("DRAFT spotlight → null", () => none("draft", { status: "DRAFT", publishedAt: null }));
    await t("UNPUBLISHED spotlight → null", () => none("unpub", { status: "UNPUBLISHED" }));
    await t("SCHEDULED spotlight → null", () => none("sched", { status: "SCHEDULED", publishedAt: new Date(now + 3 * day) }));
    await t("PUBLISHED but future-dated spotlight → null", () => none("future", { publishedAt: new Date(now + 3 * day) }));
    await t("soft-deleted spotlight → null", () => none("deleted", { deletedAt: new Date() }));
    await t("GENERAL article linked → null", () => none("general", { kind: "GENERAL" }));
    await t("NEWS article linked → null", () => none("news", { kind: "NEWS" }));
    await t("isSpotlighted=true with no article → null", async () => {
      const b = await biz("flag-only", { isSpotlighted: true });
      assert.equal(await spot(b.id), null);
      assert.equal(await card(b.id), null);
    });

    await t("two published spotlights → most recent publishedAt; unpublishing the newest falls back; unpublishing all → null", async () => {
      const b = await biz("two");
      const older = await article("two-older", b.id, { publishedAt: new Date(now - 10 * day) });
      const newer = await article("two-newer", b.id, { publishedAt: new Date(now - 2 * day) });
      assert.equal((await spot(b.id))?.title, "TEST two-newer");
      await db.article.update({ where: { id: newer.id }, data: { status: "UNPUBLISHED" } });
      assert.equal((await spot(b.id))?.title, "TEST two-older");
      await db.article.update({ where: { id: older.id }, data: { status: "UNPUBLISHED" } });
      assert.equal(await spot(b.id), null);
    });
    await t("changing kind / deleting the story removes the badge", async () => {
      const b = await biz("rekind");
      const s = await article("rekind-story", b.id);
      assert.ok(await spot(b.id));
      await db.article.update({ where: { id: s.id }, data: { kind: "NEWS" } });
      assert.equal(await spot(b.id), null);
      await db.article.update({ where: { id: s.id }, data: { kind: "SPOTLIGHT" } });
      assert.ok(await spot(b.id));
      await db.article.delete({ where: { id: s.id } });
      assert.equal(await spot(b.id), null);
    });
    await t("admin helper lists linked spotlight articles with live flag", async () => {
      const b = await biz("admin");
      await article("admin-live", b.id, { publishedAt: new Date(now - 5 * day) });
      await article("admin-draft", b.id, { status: "DRAFT", publishedAt: null });
      await article("admin-general", b.id, { kind: "GENERAL" });
      const rows = await getBusinessSpotlightArticles(b.id);
      assert.deepEqual(rows.map((r) => [r.title, r.live]), [["TEST admin-live", true], ["TEST admin-draft", false]]);
    });

    console.log("Featured Local Businesses (homepage eligibility)");
    await t("only complete, claimed or approved listings; admin pins first; spotlight and sponsored placements have no effect", async () => {
      const owner = await db.user.create({ data: { email: `${P}owner@example.com`, name: "TEST owner" } });
      const full = { coverUrl: "/media/test-cover.jpg", description: "<p>" + "A complete about section for this local business. ".repeat(2) + "</p>", phone: "(330) 555-0100" };
      const claimed = (slug: string, extra: Record<string, unknown> = {}) => biz(slug, { ...full, owners: { create: { userId: owner.id } }, ...extra });
      const a = await claimed("hp-claimed-a");
      const spotted = await claimed("hp-spotlighted", { isSpotlighted: true });
      await article("hp-spot-story", spotted.id);
      const approved = await biz("hp-approved-unclaimed", { ...full, homepageFeature: "approved" });
      const pinned = await claimed("hp-pinned");
      const imported = await biz("hp-imported-unclaimed", { ...full, wpMeta: { import: { source: "Google Maps (via Apify)", ownership: "unclaimed" } } });
      const noCover = await claimed("hp-no-cover", { coverUrl: null });
      const placeholder = await claimed("hp-placeholder", { coverUrl: "/media/placeholder-cover.png" });
      const noAbout = await claimed("hp-no-about", { description: "<p>Hi</p>" });
      const noContact = await claimed("hp-no-contact", { phone: null });
      const excluded = await claimed("hp-excluded", { homepageFeature: "excluded" });
      const legacyFeatured = await biz("hp-legacy-isfeatured", { ...full, isFeatured: true });
      await db.placement.create({ data: { businessId: imported.id, slot: "homepage_featured", title: "TEST sponsored", isActive: true, startsAt: new Date(now - day) } });
      const { getHomepageFeaturedBusinesses } = await import("../src/lib/homepage-featured");
      const list = await getHomepageFeaturedBusinesses([pinned.id], 50);
      const ids = list.map((b) => b.id);
      assert.equal(ids[0], pinned.id, "pinned first");
      for (const ok of [a.id, spotted.id, approved.id]) assert.ok(ids.includes(ok), "eligible listing shown");
      for (const bad of [imported.id, noCover.id, placeholder.id, noAbout.id, noContact.id, excluded.id, legacyFeatured.id]) assert.ok(!ids.includes(bad), "ineligible listing never shown");
      // Not hidden anywhere else: still published.
      assert.equal((await db.business.findUniqueOrThrow({ where: { id: imported.id } })).status, "PUBLISHED");
    });
    await t("limit respected; pinned unpublished or incomplete business is skipped (fewer cards, never filler)", async () => {
      const hidden = await biz("ord-hidden", { status: "DRAFT" });
      const incomplete = await biz("ord-incomplete");
      const { getHomepageFeaturedBusinesses } = await import("../src/lib/homepage-featured");
      const list = await getHomepageFeaturedBusinesses([hidden.id, incomplete.id], 2);
      assert.ok(list.length <= 2);
      assert.ok(!list.some((b) => b.id === hidden.id || b.id === incomplete.id));
    });
    await t("homepage businesses section no longer reads placements (source check)", () => {
      const src = readFileSync(path.join(__dirname, "../src/app/(site)/page.tsx"), "utf8");
      const block = src.slice(src.indexOf('case "businesses"'), src.indexOf('case "spotlights"'));
      assert.ok(block.length > 0);
      assert.ok(!block.includes("getActivePlacements"), "no placements in businesses section");
      assert.ok(!/sponsored[=I]|badge-sponsored/.test(block), "no sponsored cards in businesses section");
    });
  } finally {
    await cleanup();
    await db.$disconnect();
  }
  console.log(`\n${n} spotlight tests passed`);
}

main().catch((e) => { console.error(e); process.exit(1); });
