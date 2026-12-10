/**
 * Homepage "Featured Local Businesses" eligibility and selection (pure).
 *   npx tsx --conditions=react-server scripts/test-homepage-featured.ts
 */
import assert from "node:assert/strict";
import {
  eligibilityChecks, homepageEligible, isRealImage, rotationSeed, selectHomepageBusinesses, type HomepageCandidate,
} from "../src/lib/homepage-featured-shared";

let n = 0, failed = 0;
function t(name: string, fn: () => void) {
  try { fn(); n++; console.log(`  ✓ ${name}`); } catch (e) { failed++; console.log(`  ✗ ${name}: ${(e as Error).message}`); }
}
const ABOUT = "<p>Family-owned shop serving Tuscarawas County since 1985 with friendly service.</p>";
const mk = (id: string, x: Partial<HomepageCandidate> = {}): HomepageCandidate => ({
  id, status: "PUBLISHED", deletedAt: null, homepageFeature: "auto", coverUrl: "/media/cover.jpg", logoUrl: null, photoCount: 0,
  description: ABOUT, phone: "330-555-0100", email: null, emailPublic: false, website: null, claimed: true, premium: false,
  diningStatus: null, categoryIds: [`cat-${id}`], ...x,
});

t("each requirement is enforced", () => {
  assert.ok(homepageEligible(mk("ok")));
  assert.ok(!homepageEligible(mk("draft", { status: "DRAFT" })));
  assert.ok(!homepageEligible(mk("deleted", { deletedAt: new Date() })));
  assert.ok(!homepageEligible(mk("closed", { diningStatus: "permanently_closed" })));
  assert.ok(!homepageEligible(mk("nocover", { coverUrl: null })));
  assert.ok(homepageEligible(mk("photo", { coverUrl: null, photoCount: 2 })), "a gallery photo counts");
  assert.ok(!homepageEligible(mk("logoonly", { coverUrl: null, logoUrl: "/media/logo.png" })), "a logo is not a cover");
  assert.ok(!homepageEligible(mk("ph", { coverUrl: "https://cdn.example/placeholder.png" })));
  assert.ok(!homepageEligible(mk("about", { description: "<p>Pizza.</p>" })));
  assert.ok(!homepageEligible(mk("contact", { phone: "555" })));
  assert.ok(homepageEligible(mk("web", { phone: null, website: "https://shop.example" })));
  assert.ok(!homepageEligible(mk("privmail", { phone: null, email: "a@b.co", emailPublic: false })), "a private email isn't public contact info");
  assert.ok(homepageEligible(mk("pubmail", { phone: null, email: "a@b.co", emailPublic: true })));
  assert.ok(!homepageEligible(mk("excluded", { homepageFeature: "excluded" })));
  assert.equal(eligibilityChecks(mk("x")).length, 5);
  assert.ok(!isRealImage("javascript:alert(1)"));
});

t("imported/unclaimed listings need an admin approval; approval still needs a complete profile", () => {
  assert.ok(!homepageEligible(mk("imp", { claimed: false })));
  assert.ok(homepageEligible(mk("imp-ok", { claimed: false, homepageFeature: "approved" })));
  assert.ok(homepageEligible(mk("imp-feat", { claimed: false, homepageFeature: "featured" })));
  assert.ok(!homepageEligible(mk("imp-incomplete", { claimed: false, homepageFeature: "featured", description: null })));
});

t("admin picks first, then premium, then free; fewer cards rather than ineligible ones", () => {
  const all = [mk("free1"), mk("prem1", { premium: true }), mk("feat", { homepageFeature: "featured" }), mk("pin"), mk("bad", { coverUrl: null }), mk("prem2", { premium: true })];
  const out = selectHomepageBusinesses(all, { limit: 4, pinnedIds: ["pin"], seed: "s" }).map((b) => b.id);
  assert.deepEqual(out.slice(0, 2), ["pin", "feat"]);
  assert.deepEqual(new Set(out.slice(2)), new Set(["prem1", "prem2"]));
  const few = selectHomepageBusinesses([mk("a"), mk("b", { description: null })], { limit: 4, seed: "s" });
  assert.deepEqual(few.map((b) => b.id), ["a"]);
});

t("no category takes more than half the section", () => {
  const same = Array.from({ length: 8 }, (_, i) => mk(`r${i}`, { categoryIds: ["restaurants"], premium: true }));
  const other = [mk("shop", { categoryIds: ["shopping"] }), mk("auto", { categoryIds: ["automotive"] })];
  const out = selectHomepageBusinesses([...same, ...other], { limit: 4, seed: "s" });
  assert.equal(out.filter((b) => b.categoryIds.includes("restaurants")).length, 2);
  assert.equal(out.length, 4);
  const only = selectHomepageBusinesses(same, { limit: 4, seed: "s" });
  assert.equal(only.length, 2, "shows fewer instead of a single-category section");
});

t("rotation: stable within a window, varies across windows, every eligible business gets turns", () => {
  const pool = Array.from({ length: 12 }, (_, i) => mk(`b${i}`));
  const a = selectHomepageBusinesses(pool, { limit: 4, seed: "2026-12-10#1" }).map((b) => b.id);
  assert.deepEqual(selectHomepageBusinesses(pool, { limit: 4, seed: "2026-12-10#1" }).map((b) => b.id), a);
  const seen = new Set<string>();
  for (let d = 1; d <= 20; d++) for (let w = 0; w < 4; w++) selectHomepageBusinesses(pool, { limit: 4, seed: `2026-12-${String(d).padStart(2, "0")}#${w}` }).forEach((b) => seen.add(b.id));
  assert.equal(seen.size, 12);
  assert.equal(rotationSeed(new Date("2026-12-10T17:00:00Z")), "2026-12-10#2");
});

console.log(failed ? `\n${failed} failed` : `\nAll ${n} homepage featured tests passed`);
process.exit(failed ? 1 : 0);
