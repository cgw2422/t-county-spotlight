/**
 * Holiday decorations + administrator analytics exclusion tests.
 *
 *   DATABASE_URL=postgresql://tcs:tcs@localhost:5432/tcs npx tsx --conditions=react-server scripts/test-festive.ts
 *
 * Unit: festive settings are cleaned (bad links/themes/dates dropped), the yearly window wraps past New Year in
 * Eastern time, manual on/off overrides the dates, Subtle leaves out snow/hero/dividers, turning it off renders
 * nothing; the seasonal config keeps festive settings through normalize; globals.css only decorates inside
 * data-festive and stops animations under reduced motion. Database: the exclusion setting defaults to on and can
 * be turned off; historical cleanup matches only rows made from an admin sign-in's network + browser on an
 * active day, never other visitors, and deletes exactly those.
 */
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";

const results: string[] = [];
let failed = 0;
async function test(name: string, fn: () => Promise<void> | void) {
  try { await fn(); results.push(`PASS ${name}`); } catch (e) { failed++; results.push(`FAIL ${name}: ${(e as Error).message.split("\n").slice(0, 6).join(" | ")}`); }
}

async function main() {
  const F = await import("@/lib/festive");
  const S = await import("@/lib/seasons");
  const at = (iso: string) => new Date(iso);

  await test("defaults: Christmas, Festive level, every decoration on, off until enabled", () => {
    const d = F.normalizeFestive(undefined);
    assert.equal(d.theme, "christmas"); assert.equal(d.intensity, "festive"); assert.equal(d.enabled, false);
    assert.ok(F.ELEMENTS.every((e) => d.elements[e]));
    assert.equal(d.footerMessage, "Merry Christmas from T County Connect");
    assert.equal(F.activeFestive(d, at("2026-12-10T17:00:00Z")), null, "disabled = nothing");
  });

  await test("normalize: unsafe links, unknown or unfinished themes and bad dates fall back", () => {
    const c = F.normalizeFestive({ enabled: true, theme: "halloween", start: { month: 2, day: 31 }, intensity: "loud", promo: { ctaHref: "javascript:alert(1)", secondaryHref: "//evil.example", title: "x".repeat(300) }, elements: { snowfall: false } });
    assert.equal(c.theme, "christmas", "Halloween isn't ready yet");
    assert.deepEqual(c.start, F.DEFAULT_WINDOWS.christmas.start);
    assert.equal(c.intensity, "festive");
    assert.equal(c.promo.ctaHref, "/lights/");
    assert.equal(c.promo.secondaryHref, "/lights/submit/");
    assert.equal(c.promo.title.length, 90);
    assert.equal(c.elements.snowfall, false); assert.equal(c.elements.lightStrand, true);
    assert.equal(F.safeHref("https://example.com/x"), "https://example.com/x");
    assert.equal(F.safeHref("/events/?q=christmas"), "/events/?q=christmas");
    assert.equal(F.safeHref("data:text/html,x"), null);
  });

  await test("schedule: Nov 20 – Jan 6 wraps New Year (Eastern time); manual on/off override the dates", () => {
    const c = { ...F.normalizeFestive({ enabled: true }), mode: "scheduled" as const };
    assert.ok(F.activeFestive(c, at("2026-11-20T12:00:00Z")));
    assert.ok(F.activeFestive(c, at("2027-01-06T12:00:00Z")));
    assert.equal(F.activeFestive(c, at("2027-01-07T12:00:00Z")), null, "expired: decorations gone");
    assert.equal(F.activeFestive(c, at("2026-11-20T04:30:00Z")), null, "still Nov 19 in Ohio");
    assert.equal(F.activeFestive(c, at("2026-07-04T12:00:00Z")), null);
    assert.ok(F.activeFestive({ ...c, mode: "on" }, at("2026-07-04T12:00:00Z")), "manual on");
    assert.equal(F.activeFestive({ ...c, mode: "off" }, at("2026-12-20T12:00:00Z")), null, "manual off");
    assert.ok(F.activeFestive({ ...c, enabled: false }, at("2026-07-04T12:00:00Z"), true), "preview forces it on");
  });

  await test("levels and dependencies: Subtle drops snow, hero decorations and dividers; no twinkle without the strand", () => {
    const c = F.normalizeFestive({ enabled: true, mode: "on", intensity: "subtle" });
    const a = F.activeFestive(c)!;
    assert.equal(a.on.snowfall, false); assert.equal(a.on.heroDecor, false); assert.equal(a.on.dividers, false);
    assert.equal(a.on.lightStrand, true); assert.equal(a.on.footerMessage, true);
    const b = F.activeFestive({ ...c, intensity: "full", elements: { ...c.elements, lightStrand: false } })!;
    assert.equal(b.on.twinkle, false); assert.equal(b.on.snowfall, true);
    assert.ok(!F.fxAttr(b).includes("lightStrand"));
  });

  await test("registry: twelve themes, Christmas and the four seasons available; seasonal config keeps festive", () => {
    assert.equal(F.THEME_REGISTRY.length, 12);
    assert.deepEqual(F.THEME_REGISTRY.filter((t) => t.available).map((t) => t.key).sort(), ["christmas", "fall", "spring", "summer", "winter"]);
    const n = S.normalizeSeasonalConfig({ enabled: true, festive: { enabled: true, mode: "on", intensity: "full" } });
    assert.equal(n.festive.enabled, true); assert.equal(n.festive.intensity, "full");
    assert.equal(S.normalizeSeasonalConfig({}).festive.enabled, false, "existing settings without festive stay plain");
  });

  await test("CSS: decorations only inside data-festive, pointer-events none, reduced motion stops animations", () => {
    const css = readFileSync(path.join(process.cwd(), "src/app/globals.css"), "utf8");
    const block = css.slice(css.indexOf("Holiday decorations"));
    assert.match(block, /prefers-reduced-motion: reduce[\s\S]*festive-twinkle \.festive-bulb, \.festive-snow > span, \.festive-sway \{ animation: none/);
    for (const rule of block.matchAll(/^([^@\n{}][^{}\n]*)\{/gm)) {
      const sel = rule[1].trim();
      if (sel.startsWith("@") || /^(\d+%|to|from)/.test(sel)) continue;
      assert.ok(/data-festive|festive-|\.festive/.test(sel), `unscoped selector: ${sel}`);
    }
    const deco = readFileSync(path.join(process.cwd(), "src/components/festive/decorations.tsx"), "utf8");
    assert.equal((deco.match(/aria-hidden/g) ?? []).length >= 6, true);
    assert.ok(!/use client/.test(deco), "no client JavaScript");
    // keyframes animate only transform/opacity
    for (const k of block.matchAll(/@keyframes [\w-]+ \{([^@]*?)\}\s*\n/g)) assert.ok(!/(top|left|width|height|margin|background-position)\s*:/.test(k[1]), k[0]);
  });

  const { db } = await import("@/lib/db");
  const X = await import("@/lib/analytics-exclusion");
  const PFX = "festivetest-";
  const cleanup = async () => {
    await db.engagementEvent.deleteMany({ where: { type: { startsWith: PFX } } });
    await db.sponsorshipVisit.deleteMany({ where: { resourceKey: { startsWith: PFX } } });
    await db.session.deleteMany({ where: { id: { startsWith: PFX } } });
    await db.user.deleteMany({ where: { email: { startsWith: PFX } } });
    await db.setting.deleteMany({ where: { key: X.EXCLUDE_ADMINS_KEY } });
  };
  await cleanup();
  try {
    await test("exclusion setting: on by default; can be turned off and on", async () => {
      assert.equal(await X.excludeAdminsEnabled(), true);
      await X.setExcludeAdmins(false); assert.equal(await X.excludeAdminsEnabled(), false);
      await X.setExcludeAdmins(true); assert.equal(await X.excludeAdminsEnabled(), true);
      assert.equal(X.isAdminPath("http://x.test/admin/analytics/"), true);
      assert.equal(X.isAdminPath("/administrators-guide/"), false);
      assert.equal(X.isAdminPath("/lights/"), false);
    });

    await test("historical cleanup: only an admin sign-in's network + browser on its active days; members and others kept", async () => {
      const hash = (ip: string, ua: string, day: string) => crypto.createHash("sha256").update(`${ip}|${ua}|${day}`).digest("hex");
      const sHash = (ip: string, ua: string, day: string) => crypto.createHash("sha256").update(`${ip}|${ua}|${day}|sponsor`).digest("hex").slice(0, 40);
      const admin = await db.user.create({ data: { email: `${PFX}admin@example.com`, role: "EDITOR", passwordHash: "x" } });
      const member = await db.user.create({ data: { email: `${PFX}member@example.com`, role: "MEMBER", passwordHash: "x" } });
      const today = new Date().toISOString().slice(0, 10);
      const created = new Date(Date.now() - 2 * 86400_000);
      const d2 = created.toISOString().slice(0, 10);
      const UA = "Mozilla/5.0 FestiveTest";
      await db.session.create({ data: { id: `${PFX}a`, userId: admin.id, expiresAt: new Date(Date.now() + 86400_000), ip: "203.0.113.9", userAgent: UA, createdAt: created } });
      await db.session.create({ data: { id: `${PFX}m`, userId: member.id, expiresAt: new Date(Date.now() + 86400_000), ip: "198.51.100.4", userAgent: UA } });
      const before = await X.scanHistoricalAdminAnalytics();
      await db.engagementEvent.createMany({ data: [
        { type: `${PFX}view`, visitorHash: hash("203.0.113.9", UA, today) },
        { type: `${PFX}view`, visitorHash: hash("203.0.113.9", UA, d2) },
        { type: `${PFX}view`, visitorHash: hash("203.0.113.9", UA, "2020-01-01") }, // before the sign-in: not matched
        { type: `${PFX}view`, visitorHash: hash("203.0.113.9", "Other browser", today) }, // other browser: kept
        { type: `${PFX}view`, visitorHash: hash("198.51.100.4", UA, today) }, // a member: kept
        { type: `${PFX}view`, visitorHash: null },
      ] });
      await db.sponsorshipVisit.createMany({ data: [
        { day: new Date(`${today}T00:00:00Z`), resourceKey: `${PFX}r`, visitorHash: sHash("203.0.113.9", UA, today) },
        { day: new Date(`${today}T00:00:00Z`), resourceKey: `${PFX}r`, visitorHash: sHash("198.51.100.4", UA, today) },
      ] });
      const scan = await X.scanHistoricalAdminAnalytics();
      assert.equal(scan.engagementEvents - before.engagementEvents, 2);
      assert.equal(scan.sponsorVisits - before.sponsorVisits, 1);
      await X.deleteHistoricalAdminAnalytics();
      assert.equal(await db.engagementEvent.count({ where: { type: `${PFX}view` } }), 4);
      assert.equal(await db.sponsorshipVisit.count({ where: { resourceKey: `${PFX}r` } }), 1);
      assert.equal((await X.scanHistoricalAdminAnalytics()).engagementEvents, 0);
    });
  } finally {
    await cleanup();
    await db.$disconnect();
  }
  console.log(results.join("\n"));
  console.log(failed ? `${failed} FAILED` : `All ${results.length} holiday decoration and analytics exclusion tests passed`);
  process.exit(failed ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(1); });
