import "server-only";
import { db } from "@/lib/db";
import { communityName } from "@/lib/my-t-county-shared";
import { cuisineLabel, promoCategoryLabel, SPONSOR_KEYS } from "./shared";

/**
 * Dining Guide analytics: aggregate counts from EngagementEvent (no IPs, a daily-rotating visitor hash, never a
 * location), newsletter signups with source "dining", and sponsor impressions/clicks from the sponsorship system.
 */
const SECTION_LABEL: Record<string, string> = { hub: "Guide home", picker: "Where Should We Eat?", kef: "Kids Eat Free", deals: "Local Dining Deals", explore: "Explore Restaurants", profile: "Business profiles" };
const PICK_LABEL: Record<string, string> = { first: "Completed picks", again: "Pick Again", surprise: "Surprise Me" };
const CLICK_LABEL: Record<string, string> = { menu: "View Menu", directions: "Get Directions", phone: "Call", website: "Website", profile: "View Business Profile", share: "Share This Pick" };

export type Row = { label: string; count: number };

export async function diningAnalytics(from: Date, toInclusive: Date) {
  const to = new Date(toInclusive.getTime() + 86400_000);
  const where = (type: string) => ({ type, createdAt: { gte: from, lt: to } });
  const by = async (type: string, label: (id: string) => string, take = 20): Promise<Row[]> => {
    const g = await db.engagementEvent.groupBy({ by: ["targetId"], where: where(type), _count: { _all: true }, orderBy: { _count: { targetId: "desc" } }, take });
    return g.map((x) => ({ label: label(x.targetId ?? ""), count: x._count._all }));
  };
  const [views, picks, cuisines, communities, offers, clicks, topRaw, signups, sponsor] = await Promise.all([
    by("view_dining", (id) => SECTION_LABEL[id] ?? id),
    by("dining_pick", (id) => PICK_LABEL[id] ?? id),
    by("dining_cuisine", (id) => (id === "any" ? "Surprise me (any)" : cuisineLabel(id))),
    by("dining_community", (id) => (id === "anywhere" ? "Anywhere" : id === "near-me" ? "Near me" : communityName(id) ?? id)),
    by("dining_offer", (id) => promoCategoryLabel(id)),
    by("dining_click", (id) => CLICK_LABEL[id] ?? id),
    db.engagementEvent.groupBy({ by: ["businessId"], where: { ...where("dining_click"), businessId: { not: null } }, _count: { _all: true }, orderBy: { _count: { businessId: "desc" } }, take: 15 }),
    db.newsletterSubscriber.count({ where: { source: "dining", createdAt: { gte: from, lt: to } } }),
    db.sponsorshipStat.groupBy({ by: ["resourceKey"], where: { resourceKey: { in: Object.values(SPONSOR_KEYS) }, day: { gte: from, lte: toInclusive }, agreementKey: { not: "" } }, _sum: { impressions: true, clicks: true } }),
  ]);
  const names = new Map((await db.business.findMany({ where: { id: { in: topRaw.map((t) => t.businessId!) } }, select: { id: true, name: true } })).map((b) => [b.id, b.name]));
  const topRestaurants = topRaw.map((t) => ({ label: names.get(t.businessId!) ?? "Removed listing", count: t._count._all }));
  const sponsorRows = sponsor.map((s) => ({ label: s.resourceKey, impressions: s._sum.impressions ?? 0, clicks: s._sum.clicks ?? 0 }));
  return { views, picks, cuisines, communities, offers, clicks, topRestaurants, signups, sponsorRows };
}
export type DiningAnalytics = Awaited<ReturnType<typeof diningAnalytics>>;

export function analyticsCsv(a: DiningAnalytics, from: string, to: string) {
  const esc = (v: string | number) => (typeof v === "number" ? String(v) : /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  const lines = [["section", "item", "count"].join(",")];
  const add = (section: string, rows: Row[]) => rows.forEach((r) => lines.push([section, r.label, r.count].map(esc).join(",")));
  add("Page views", a.views); add("Picker", a.picks); add("Popular cuisines", a.cuisines); add("Popular communities", a.communities);
  add("Offer categories", a.offers); add("Clicks", a.clicks); add("Top restaurants (clicks)", a.topRestaurants);
  lines.push(["Newsletter", "Signups from the Dining Guide", a.signups].map(esc).join(","));
  a.sponsorRows.forEach((s) => { lines.push(["Sponsor impressions", s.label, s.impressions].map(esc).join(",")); lines.push(["Sponsor clicks", s.label, s.clicks].map(esc).join(",")); });
  return `# T County Dining Guide analytics ${from} to ${to}\n${lines.join("\n")}\n`;
}
