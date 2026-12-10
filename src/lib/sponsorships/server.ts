import "server-only";
import crypto from "node:crypto";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { derivePaymentStatus, INQUIRY_PATH, CLICK_PATH, isLive, placeCta, termEnd, type PublicLevel, type PublicSponsorship, type TermType } from "./shared";

/**
 * Community resource sponsorships — one system for every resource (Christmas Lights first). Sponsors are
 * separate from directory memberships; a sponsor may link to a business listing but doesn't need one.
 */

// ───────────── the resources (code registry; their settings live in the database) ─────────────

export type ResourceDefault = {
  key: string; name: string; path: string | null; periodType: "seasonal" | "year_round"; seasonStart?: string; seasonEnd?: string;
  theme?: "dark" | "light"; enabled?: boolean; ctaHeadline: string; ctaDescription: string; ctaButton?: string;
  levels?: { name: string; displayStyle: "presenting" | "supporting"; publicLabel: string; maxSponsors: number; showDescription?: boolean }[];
};

const STANDARD_LEVELS = [
  { name: "Presenting Sponsor", displayStyle: "presenting" as const, publicLabel: "Proudly Presented By", maxSponsors: 1, showDescription: true },
  { name: "Supporting Sponsor", displayStyle: "supporting" as const, publicLabel: "Community Sponsors", maxSponsors: 8 },
];

/** Resources that exist on the site (with a page) and planned ones (path null until they're built). */
export const RESOURCE_DEFAULTS: ResourceDefault[] = [
  {
    key: "christmas-lights", name: "Christmas Light Display Map", path: "/lights/", periodType: "seasonal", seasonStart: "11-01", seasonEnd: "01-10", theme: "dark", enabled: true,
    ctaHeadline: "Help Light Up T County!", ctaDescription: "Partner with T County Connect to help bring a memorable Christmas experience to families throughout Tuscarawas County.",
  },
  { key: "garage-sales", name: "Garage Sale Map", path: "/garage-sales/", periodType: "seasonal", seasonStart: "04-01", seasonEnd: "10-31", ctaHeadline: "Sponsor the Garage Sale Map", ctaDescription: "Help neighbors find great deals all season long, and put your business in front of local shoppers." },
  { key: "food-trucks", name: "Food Truck Tracker", path: "/food-trucks/", periodType: "year_round", ctaHeadline: "Sponsor the Food Truck Tracker", ctaDescription: "Support local food trucks and reach hungry neighbors across Tuscarawas County." },
  { key: "things-to-do", name: "Things to Do", path: "/things-to-do/", periodType: "year_round", ctaHeadline: "Sponsor Things to Do", ctaDescription: "Help residents and visitors discover the best of Tuscarawas County." },
  {
    key: "dining-guide", name: "T County Dining Guide", path: "/guides/dining/", periodType: "year_round", ctaHeadline: "Sponsor the T County Dining Guide",
    ctaDescription: "Help neighbors discover local restaurants, deals and family-friendly dining across Tuscarawas County.",
    levels: [
      ...STANDARD_LEVELS,
      { name: "Sponsored Restaurant Spotlight", displayStyle: "supporting", publicLabel: "Sponsored Restaurant Spotlight", maxSponsors: 1, showDescription: true },
    ],
  },
  { key: "kids-eat-free", name: "Kids Eat Free Guide", path: "/guides/dining/kids-eat-free/", periodType: "year_round", ctaHeadline: "Sponsor Kids Eat Free", ctaDescription: "Help local families find free and discounted kids meals every week. A great fit for pediatric dentists, family services and kid-friendly businesses." },
  { key: "restaurant-decider", name: "Where Should We Eat? (restaurant picker)", path: "/guides/dining/where-to-eat/", periodType: "year_round", ctaHeadline: "Sponsor “Where Should We Eat?”", ctaDescription: "Help hungry neighbors decide where to eat tonight. Sponsors never influence which restaurant is picked." },
  { key: "dining-deals", name: "Local Dining Deals", path: "/guides/dining/deals/", periodType: "year_round", ctaHeadline: "Sponsor Local Dining Deals", ctaDescription: "Help residents find the best local dining deals all week long." },
  { key: "summer-festivals", name: "Summer Festival Guide", path: null, periodType: "seasonal", seasonStart: "05-15", seasonEnd: "09-15", ctaHeadline: "Sponsor the Summer Festival Guide", ctaDescription: "Help families make the most of festival season in Tuscarawas County." },
  { key: "trick-or-treat", name: "Halloween Trick-or-Treat Guide", path: null, periodType: "seasonal", seasonStart: "10-01", seasonEnd: "11-01", ctaHeadline: "Sponsor the Trick-or-Treat Guide", ctaDescription: "Help families find trick-or-treat times and events across the county." },
  { key: "fourth-of-july", name: "Fourth of July Guide", path: null, periodType: "seasonal", seasonStart: "06-15", seasonEnd: "07-10", ctaHeadline: "Sponsor the Fourth of July Guide", ctaDescription: "Help neighbors find fireworks, parades and celebrations." },
  { key: "best-of-t-county", name: "Best of T County", path: null, periodType: "year_round", ctaHeadline: "Sponsor Best of T County", ctaDescription: "Celebrate the people and places residents love most." },
];

const SETUP_MARKER = "sponsorshipsSetupV1";
let setupDone = false;

/**
 * Creates the registry's resources (with Presenting + Supporting levels) that don't exist yet, and moves the
 * Christmas Lights' earlier sponsor list (LightSponsor) into the central system once. Idempotent; cheap after
 * the first call in a process.
 */
export async function ensureSponsorshipSetup() {
  if (setupDone) return;
  const existing = new Set((await db.sponsorshipResource.findMany({ select: { key: true } })).map((r) => r.key));
  for (const [i, r] of RESOURCE_DEFAULTS.entries()) {
    if (existing.has(r.key)) continue;
    try {
      await db.sponsorshipResource.create({
        data: {
          key: r.key, name: r.name, path: r.path, enabled: !!r.enabled, periodType: r.periodType, seasonStart: r.seasonStart ?? null, seasonEnd: r.seasonEnd ?? null,
          theme: r.theme ?? "light", ctaHeadline: r.ctaHeadline, ctaDescription: r.ctaDescription, ctaButton: r.ctaButton ?? "Become a Sponsor", sortOrder: i,
          levels: { create: (r.levels ?? STANDARD_LEVELS).map((l, j) => ({ ...l, sortOrder: j })) },
        },
      });
    } catch (e) { if ((e as { code?: string }).code !== "P2002") throw e; }
  }
  // Planned resources whose page now exists: fill in the path once (never overrides a path an admin set).
  for (const r of RESOURCE_DEFAULTS) {
    if (r.path && existing.has(r.key)) await db.sponsorshipResource.updateMany({ where: { key: r.key, path: null }, data: { path: r.path, name: r.name } });
  }
  const marker = await db.setting.findUnique({ where: { key: SETUP_MARKER } });
  if (!marker) {
    await migrateLightSponsors();
    await db.setting.upsert({ where: { key: SETUP_MARKER }, create: { key: SETUP_MARKER, value: { at: new Date().toISOString() } }, update: {} });
  }
  setupDone = true;
}

/** One-time: the Christmas Lights sponsors added before the central system become sponsor profiles + agreements. */
async function migrateLightSponsors() {
  const old = await db.lightSponsor.findMany();
  if (!old.length) return;
  const res = await db.sponsorshipResource.findUnique({ where: { key: "christmas-lights" }, include: { levels: true } });
  if (!res) return;
  const level = (tier: string) => res.levels.find((l) => l.displayStyle === (tier === "presenting" ? "presenting" : "supporting")) ?? res.levels[0];
  for (const s of old) {
    const year = s.season ?? new Date().getUTCFullYear();
    const sponsor = await db.sponsor.create({ data: { name: s.name, logoUrl: s.logoUrl, linkUrl: s.url, description: s.tagline, logoAlt: `${s.name} logo` } });
    await db.sponsorshipAgreement.create({
      data: {
        sponsorId: sponsor.id, resourceId: res.id, levelId: level(s.tier).id, status: s.active ? "active" : "inactive", termType: "seasonal", seasonYear: s.season,
        startsAt: new Date(Date.UTC(year, 10, 1)), endsAt: s.season ? new Date(Date.UTC(year + 1, 0, 10, 23, 59, 59)) : null, displayOrder: s.sortOrder,
        priceCents: 0, paymentStatus: "unpaid", notes: "Moved from the earlier Christmas Lights sponsor list. Record the agreed price and payments here.",
      },
    });
  }
}

// ───────────── public display ─────────────

export const liveWhere = (now = new Date()): Prisma.SponsorshipAgreementWhereInput => ({
  status: "active", startsAt: { lte: now }, OR: [{ endsAt: null }, { endsAt: { gt: now } }],
});
/** Agreements that hold a spot (live now or starting later, not ended). */
const holdingWhere = (now = new Date()): Prisma.SponsorshipAgreementWhereInput => ({ status: "active", OR: [{ endsAt: null }, { endsAt: { gt: now } }] });

/** Open spots per level (max minus agreements holding a spot). */
export async function levelAvailability(resourceId: string, now = new Date()) {
  const levels = await db.sponsorshipLevel.findMany({ where: { resourceId }, orderBy: { sortOrder: "asc" } });
  const counts = await db.sponsorshipAgreement.groupBy({ by: ["levelId"], where: { resourceId, ...holdingWhere(now) }, _count: { _all: true } });
  const used = new Map(counts.map((c) => [c.levelId, c._count._all]));
  return levels.map((l) => ({ ...l, used: used.get(l.id) ?? 0, open: l.active ? Math.max(0, l.maxSponsors - (used.get(l.id) ?? 0)) : 0 }));
}

/**
 * Everything a resource page shows: confirmed, live sponsors only (by level and display order) and one
 * "Become a Sponsor" invitation while spots are open and inquiries are on. Null when sponsorships are off.
 * Never includes prices, contacts or notes.
 */
export async function getPublicSponsorship(key: string, now = new Date(), opts: { preview?: boolean } = {}): Promise<PublicSponsorship | null> {
  await ensureSponsorshipSetup();
  const r = await db.sponsorshipResource.findUnique({ where: { key } });
  if (!r || (!r.enabled && !opts.preview)) return null;
  const [agreements, avail] = await Promise.all([
    db.sponsorshipAgreement.findMany({
      where: { resourceId: r.id, ...liveWhere(now), level: { active: true }, sponsor: { archived: false } },
      orderBy: [{ displayOrder: "asc" }, { createdAt: "asc" }],
      select: { id: true, levelId: true, descriptionOverride: true, linkOverride: true, sponsor: { select: { name: true, logoUrl: true, logoAlt: true, description: true, linkUrl: true } } },
    }),
    levelAvailability(r.id, now),
  ]);
  const levels: PublicLevel[] = avail.filter((l) => l.active).map((l) => ({
    id: l.id, name: l.name, displayStyle: l.displayStyle === "presenting" ? "presenting" : "supporting",
    publicLabel: l.publicLabel || (l.displayStyle === "presenting" ? "Proudly Presented By" : "Community Sponsors"),
    sponsors: agreements.filter((a) => a.levelId === l.id).slice(0, Math.max(l.maxSponsors, 0)).map((a) => ({
      agreementId: a.id, name: a.sponsor.name, logoUrl: a.sponsor.logoUrl, logoAlt: a.sponsor.logoAlt || `${a.sponsor.name} logo`,
      description: l.showDescription ? (a.descriptionOverride || a.sponsor.description) : null,
      href: a.linkOverride || a.sponsor.linkUrl ? CLICK_PATH(a.id) : null,
    })),
  }));
  const open = avail.some((l) => l.active && l.open > 0);
  const presenting = r.presentingPlacement === "hidden" ? [] : levels.filter((l) => l.displayStyle === "presenting" && l.sponsors.length);
  const where = placeCta({
    ctaPlacement: r.ctaPlacement, presentingPlacement: r.presentingPlacement, ctaOk: r.inquiriesEnabled && open, presentingLive: presenting.length > 0,
    presentingOpen: avail.some((l) => l.active && l.displayStyle === "presenting" && l.open > 0),
  });
  const cta = { headline: r.ctaHeadline || `Sponsor ${r.name}`, description: r.ctaDescription || "", button: r.ctaButton || "Become a Sponsor", href: INQUIRY_PATH(r.key) };
  return {
    resourceKey: r.key, resourceName: r.name, theme: r.theme === "dark" ? "dark" : "light",
    presenting,
    supporting: r.supportingPlacement === "hidden" ? [] : levels.filter((l) => l.displayStyle === "supporting" && l.sponsors.length),
    topCta: where === "top" ? cta : null,
    bottomCta: where === "bottom" ? cta : null,
  };
}

// ───────────── payments, renewals, expiry ─────────────

export async function syncPaymentStatus(agreementId: string) {
  const a = await db.sponsorshipAgreement.findUniqueOrThrow({ where: { id: agreementId }, select: { priceCents: true, paymentStatus: true } });
  const paid = (await db.sponsorshipPayment.aggregate({ where: { agreementId }, _sum: { amountCents: true } }))._sum.amountCents ?? 0;
  const status = derivePaymentStatus(a.priceCents, paid, a.paymentStatus);
  if (status !== a.paymentStatus) await db.sponsorshipAgreement.update({ where: { id: agreementId }, data: { paymentStatus: status } });
  return { paid, status };
}

/** Renew: a new agreement for the next period (same sponsor, resource, level, price and benefits), linked to the old one. */
export async function renewAgreement(agreementId: string) {
  const a = await db.sponsorshipAgreement.findUniqueOrThrow({ where: { id: agreementId }, include: { benefits: true, resource: true } });
  const start = a.endsAt && a.endsAt > new Date() ? new Date(a.endsAt.getTime() + 1000)
    : a.termType === "seasonal" && a.resource.seasonStart ? nextSeasonStart(a.resource.seasonStart) : new Date();
  const term = (["seasonal", "monthly", "annual", "custom"].includes(a.termType) ? a.termType : "custom") as TermType;
  const end = termEnd(term, start, a.resource.seasonEnd) ?? (a.endsAt ? new Date(start.getTime() + (a.endsAt.getTime() - a.startsAt.getTime())) : null);
  const next = await db.sponsorshipAgreement.create({
    data: {
      sponsorId: a.sponsorId, resourceId: a.resourceId, levelId: a.levelId, status: "active", termType: a.termType, startsAt: start, endsAt: end,
      seasonYear: a.seasonYear ? a.seasonYear + 1 : null, displayOrder: a.displayOrder, descriptionOverride: a.descriptionOverride, linkOverride: a.linkOverride,
      priceCents: a.priceCents, paymentStatus: a.priceCents > 0 ? "unpaid" : "waived", renewedFromId: a.id,
      benefits: { create: a.benefits.map((b) => ({ kind: b.kind, label: b.label, promised: b.promised, completed: 0, notes: null })) },
    },
  });
  return next;
}

function nextSeasonStart(mmdd: string) {
  const [m, d] = mmdd.split("-").map(Number);
  const now = new Date();
  let s = new Date(Date.UTC(now.getUTCFullYear(), m - 1, d));
  if (s < now) s = new Date(Date.UTC(now.getUTCFullYear() + 1, m - 1, d));
  return s;
}

/** Cron: mark ended agreements expired (they stop showing at their end time regardless). */
export async function expireAgreements(now = new Date()) {
  const r = await db.sponsorshipAgreement.updateMany({ where: { status: "active", endsAt: { lte: now } }, data: { status: "expired" } });
  return r.count;
}

export const EXPIRY_NOTICE_DAYS = 14;

/** Agreements ending within the notice window that haven't been announced yet (marked as announced). */
export async function takeExpiringForNotice(now = new Date()) {
  const soon = new Date(now.getTime() + EXPIRY_NOTICE_DAYS * 86400_000);
  const rows = await db.sponsorshipAgreement.findMany({
    where: { status: "active", endsAt: { gt: now, lte: soon }, expiryNotifiedAt: null },
    include: { sponsor: { select: { name: true } }, resource: { select: { name: true } }, level: { select: { name: true } } },
    orderBy: { endsAt: "asc" },
  });
  if (rows.length) await db.sponsorshipAgreement.updateMany({ where: { id: { in: rows.map((r) => r.id) } }, data: { expiryNotifiedAt: now } });
  return rows;
}

// ───────────── analytics ─────────────

export const utcDay = (d = new Date()) => new Date(`${d.toISOString().slice(0, 10)}T00:00:00Z`);
export const visitorHash = (ip: string, ua: string, day: Date) => crypto.createHash("sha256").update(`${ip}|${ua}|${day.toISOString().slice(0, 10)}|sponsor`).digest("hex").slice(0, 40);

/** Counts a resource page view (and a unique daily visitor). */
export async function recordPageView(resourceKey: string, vh: string, now = new Date(), countUnique = true) {
  if (!(await db.sponsorshipResource.findUnique({ where: { key: resourceKey }, select: { id: true } }))) return;
  const day = utcDay(now);
  await db.sponsorshipStat.upsert({ where: { day_resourceKey_agreementKey: { day, resourceKey, agreementKey: "" } }, create: { day, resourceKey, agreementKey: "", pageViews: 1 }, update: { pageViews: { increment: 1 } } });
  if (countUnique) await db.sponsorshipVisit.createMany({ data: [{ day, resourceKey, visitorHash: vh }], skipDuplicates: true });
}

/** Counts impressions (sponsor seen on screen) or clicks for live agreements of the resource only. */
export async function recordSponsorEvents(resourceKey: string, kind: "impression" | "click", agreementIds: string[], now = new Date()) {
  const ids = [...new Set(agreementIds)].slice(0, 30);
  if (!ids.length) return 0;
  const valid = await db.sponsorshipAgreement.findMany({ where: { id: { in: ids }, resource: { key: resourceKey }, ...liveWhere(now) }, select: { id: true } });
  const day = utcDay(now);
  for (const a of valid) {
    const inc = kind === "click" ? { clicks: { increment: 1 } } : { impressions: { increment: 1 } };
    await db.sponsorshipStat.upsert({
      where: { day_resourceKey_agreementKey: { day, resourceKey, agreementKey: a.id } },
      create: { day, resourceKey, agreementKey: a.id, agreementId: a.id, ...(kind === "click" ? { clicks: 1 } : { impressions: 1 }) }, update: inc,
    });
  }
  return valid.length;
}

export { isLive };

/**
 * Cron step: mark ended agreements expired (every run), and once a day email the admin about sponsorships
 * ending within two weeks and inquiry follow-ups that are due. Never throws.
 */
export async function runSponsorshipCron(now = new Date()) {
  const out: Record<string, unknown> = {};
  try {
    await ensureSponsorshipSetup();
    out.expired = await expireAgreements(now);
    const key = "sponsorshipDailyNotice";
    const today = now.toISOString().slice(0, 10);
    const last = await db.setting.findUnique({ where: { key } });
    if ((last?.value as { day?: string } | null)?.day !== today) {
      await db.setting.upsert({ where: { key }, create: { key, value: { day: today } }, update: { value: { day: today } } });
      const { notifyExpiring, notifyFollowUps } = await import("./email");
      const expiring = await takeExpiringForNotice(now);
      if (expiring.length) await notifyExpiring(expiring);
      const due = await db.sponsorshipInquiry.findMany({ where: { followUpAt: { lte: new Date(now.getTime() + 86400_000) }, status: { notIn: ["won", "declined"] } }, select: { id: true, businessName: true, followUpAt: true, status: true }, take: 50 });
      if (due.length) await notifyFollowUps(due);
      out.notices = { expiring: expiring.length, followUps: due.length };
    }
  } catch (e) { out.error = (e as Error).message; }
  return out;
}
