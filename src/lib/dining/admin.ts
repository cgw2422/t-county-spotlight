import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { hoursFresh } from "./hours";
import { promoState, reverifyDue, type PromoState } from "./promos";
import { getDiningSettings } from "./settings";

/** Restaurants list filters used by the overview cards and the restaurants page. */
export const RESTAURANT_FILTERS = {
  all: "All restaurants",
  active: "Active in the guide",
  missing_hours: "Missing hours",
  stale_hours: "Hours need re-verifying",
  needs_review: "Needs verification / conflicts",
  closed: "Closed (temporarily or permanently)",
  not_in_picker: "Left out of the picker",
  border: "Location to confirm",
} as const;
export type RestaurantFilter = keyof typeof RESTAURANT_FILTERS;

export function restaurantFilterWhere(f: string, maxAgeDays: number, now = new Date()): Prisma.BusinessWhereInput {
  const cutoff = new Date(now.getTime() - maxAgeDays * 86400_000);
  const base: Prisma.BusinessWhereInput = { deletedAt: null, dining: { isNot: null } };
  switch (f) {
    case "active": return { ...base, status: "PUBLISHED", dining: { is: { operatingStatus: { notIn: ["permanently_closed", "temporarily_closed"] }, pickerEligible: true, hoursVerifiedAt: { gte: cutoff } } } };
    case "missing_hours": return { ...base, dining: { is: { hoursVerifiedAt: null } } };
    case "stale_hours": return { ...base, dining: { is: { hoursVerifiedAt: { lt: cutoff } } } };
    case "needs_review": return { ...base, dining: { is: { verificationStatus: { in: ["needs_review", "unverified"] } } } };
    case "closed": return { ...base, dining: { is: { operatingStatus: { in: ["permanently_closed", "temporarily_closed"] } } } };
    case "not_in_picker": return { ...base, dining: { is: { pickerEligible: false } } };
    case "border": return { ...base, dining: { is: { countyCheck: { in: ["border", "unknown", "outside"] } } } };
    default: return base;
  }
}

export const PROMO_STATE_FILTERS: Record<string, string> = {
  pending: "Waiting for approval", active: "Active and verified", overdue: "Verification overdue", unverified: "Approved, not verified",
  disputed: "Reported incorrect", expiring: "Expiring soon", expired: "Expired", inactive: "Unpublished / rejected", all: "All offers",
};

type PromoRow = Prisma.PromotionGetPayload<{ include: { business: { select: { id: true; name: true; city: true; slug: true } }; _count: { select: { reports: true } } } }>;

/** Offers with their computed state (the state depends on today's date and settings, so it's computed here). */
export async function listPromotions(o: { state: string; category?: string; q?: string; businessId?: string }, now = new Date()) {
  const s = await getDiningSettings();
  const rows = (await db.promotion.findMany({
    where: {
      diningCategory: o.category ? o.category : { not: null }, deletedAt: null,
      ...(o.state === "pending" ? { status: "PENDING" } : o.state === "inactive" ? { status: { in: ["REJECTED", "UNPUBLISHED", "DRAFT"] } } : {}),
      ...(o.q ? { OR: [{ title: { contains: o.q, mode: "insensitive" } }, { business: { name: { contains: o.q, mode: "insensitive" } } }] } : {}),
      ...(o.businessId ? { businessId: o.businessId } : {}),
    },
    include: { business: { select: { id: true, name: true, city: true, slug: true } }, _count: { select: { reports: { where: { status: "open" } } } } },
    orderBy: [{ updatedAt: "desc" }],
    take: 1000,
  })) as PromoRow[];
  const soon = new Date(now.getTime() + 14 * 86400_000);
  const withState = rows.map((p) => {
    const st: PromoState | "pending" = p.status === "PENDING" ? "pending" : promoState(p, s.reverifyDays, now);
    const due = reverifyDue(p, s.reverifyDays);
    const expiring = (st === "active" || st === "scheduled") && ((p.endsAt && p.endsAt < soon) || (due && due < soon));
    return { ...p, state: st, due, expiring: !!expiring };
  });
  const filtered = withState.filter((p) => {
    switch (o.state) {
      case "all": return true;
      case "pending": case "inactive": return true;
      case "active": return p.state === "active" || p.state === "scheduled";
      case "expiring": return p.expiring;
      default: return p.state === o.state;
    }
  });
  return { rows: filtered, settings: s };
}

export async function overviewStats(now = new Date()) {
  const s = await getDiningSettings();
  const [total, active, missingHours, staleHours, needsReview, pendingCandidates, openSubmissions, openReports, pendingPromos] = await Promise.all([
    db.business.count({ where: restaurantFilterWhere("all", s.hoursMaxAgeDays, now) }),
    db.business.count({ where: restaurantFilterWhere("active", s.hoursMaxAgeDays, now) }),
    db.business.count({ where: restaurantFilterWhere("missing_hours", s.hoursMaxAgeDays, now) }),
    db.business.count({ where: restaurantFilterWhere("stale_hours", s.hoursMaxAgeDays, now) }),
    db.business.count({ where: restaurantFilterWhere("needs_review", s.hoursMaxAgeDays, now) }),
    db.diningImportCandidate.count({ where: { status: "pending" } }),
    db.diningSubmission.count({ where: { status: "open" } }),
    db.diningReport.count({ where: { status: "open" } }),
    db.promotion.count({ where: { diningCategory: { not: null }, status: "PENDING", deletedAt: null } }),
  ]);
  const { rows } = await listPromotions({ state: "all" }, now);
  const activeKef = rows.filter((p) => (p.state === "active") && (p.diningCategory === "kids_eat_free" || p.diningCategory === "kids_discount")).length;
  const activeSpecials = rows.filter((p) => p.state === "active" && !(p.diningCategory === "kids_eat_free" || p.diningCategory === "kids_discount")).length;
  const overdue = rows.filter((p) => p.state === "overdue").length;
  const expiring = rows.filter((p) => p.expiring).length;
  return { total, active, missingHours, staleHours, needsVerification: needsReview + staleHours, pendingCandidates, openSubmissions, openReports, pendingPromos, activeKef, activeSpecials, overdue, expiring, settings: s };
}

export const freshLabel = (d: Date | null, maxAgeDays: number, now = new Date()) => (!d ? "No hours" : hoursFresh(d, maxAgeDays, now) ? "Verified" : "Needs re-verifying");
