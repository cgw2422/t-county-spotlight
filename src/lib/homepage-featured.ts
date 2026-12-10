import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "./db";
import { businessCardSelect, publicBusinessWhere } from "./queries";
import { eligibilityChecks, rotationSeed, selectHomepageBusinesses, type HomepageCandidate } from "./homepage-featured-shared";

/** Fields the homepage rules read: all existing listing fields plus `homepageFeature`. */
export const homepageCandidateSelect = (now = new Date()) => ({
  id: true, status: true, deletedAt: true, homepageFeature: true, coverUrl: true, logoUrl: true, description: true,
  phone: true, email: true, emailPublic: true, website: true,
  _count: { select: { photos: true } },
  owners: { where: { user: { status: "ACTIVE" } }, select: { userId: true }, take: 1 },
  subscriptions: {
    where: { status: { in: ["ACTIVE", "TRIALING"] }, plan: { interval: { not: "FREE" } }, OR: [{ currentPeriodEnd: null }, { currentPeriodEnd: { gte: now } }] },
    select: { id: true }, take: 1,
  },
  dining: { select: { operatingStatus: true } },
  categories: { select: { id: true } },
}) satisfies Prisma.BusinessSelect;
type CandidateRow = Prisma.BusinessGetPayload<{ select: ReturnType<typeof homepageCandidateSelect> }>;

export function toCandidate(b: CandidateRow): HomepageCandidate {
  return {
    id: b.id, status: b.status, deletedAt: b.deletedAt, homepageFeature: b.homepageFeature, coverUrl: b.coverUrl, logoUrl: b.logoUrl,
    photoCount: b._count.photos, description: b.description, phone: b.phone, email: b.email, emailPublic: b.emailPublic, website: b.website,
    claimed: b.owners.length > 0, premium: b.subscriptions.length > 0, diningStatus: b.dining?.operatingStatus ?? null,
    categoryIds: b.categories.map((c) => c.id),
  };
}

/** Admin checklist for one listing. */
export async function homepageEligibilityFor(businessId: string, now = new Date()) {
  const b = await db.business.findUnique({ where: { id: businessId }, select: homepageCandidateSelect(now) });
  if (!b) return null;
  const c = toCandidate(b);
  return { candidate: c, checks: eligibilityChecks(c) };
}

/**
 * Homepage "Featured Local Businesses". Only listings that could pass the rules are loaded (published, not excluded,
 * with an image and About text); the full rules then run in code. See homepage-featured-shared.ts.
 */
export async function getHomepageFeaturedBusinesses(pinnedIds: string[], limit: number, now = new Date()) {
  const rows = await db.business.findMany({
    where: publicBusinessWhere({
      homepageFeature: { not: "excluded" },
      description: { not: null },
      OR: [{ coverUrl: { not: null } }, { photos: { some: {} } }],
    }),
    select: homepageCandidateSelect(now),
    take: 2000,
  });
  const picked = selectHomepageBusinesses(rows.map(toCandidate), { limit, pinnedIds, seed: rotationSeed(now) });
  if (!picked.length) return [];
  const cards = await db.business.findMany({ where: { id: { in: picked.map((p) => p.id) } }, select: businessCardSelect() });
  const byId = new Map(cards.map((c) => [c.id, c]));
  return picked.map((p) => byId.get(p.id)).filter((c): c is NonNullable<typeof c> => !!c);
}
