import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { ensureSponsorshipSetup, levelAvailability, liveWhere } from "./server";
import { termEnd, type TermType } from "./shared";

/** Money and pipeline numbers for the Sponsorships overview (admin only). */
export async function overviewStats(now = new Date()) {
  await ensureSponsorshipSetup();
  const in30 = new Date(now.getTime() + 30 * 86400_000);
  const yearStart = new Date(Date.UTC(now.getUTCFullYear(), 0, 1));
  const [live, pending, expiring, resources, agreements, payments, followUps] = await Promise.all([
    db.sponsorshipAgreement.findMany({ where: liveWhere(now), select: { sponsorId: true } }),
    db.sponsorshipInquiry.count({ where: { status: { notIn: ["won", "declined"] } } }),
    db.sponsorshipAgreement.findMany({ where: { status: "active", endsAt: { gt: now, lte: in30 } }, orderBy: { endsAt: "asc" }, include: { sponsor: { select: { name: true } }, resource: { select: { name: true } }, level: { select: { name: true } } } }),
    db.sponsorshipResource.findMany({ orderBy: [{ sortOrder: "asc" }, { name: "asc" }] }),
    db.sponsorshipAgreement.findMany({ where: { status: { not: "draft" } }, select: { id: true, resourceId: true, priceCents: true, paymentStatus: true, status: true, sponsor: { select: { name: true } }, resource: { select: { name: true } }, payments: { select: { amountCents: true, paidAt: true } } } }),
    db.sponsorshipPayment.aggregate({ _sum: { amountCents: true } }),
    db.sponsorshipInquiry.findMany({ where: { followUpAt: { lte: new Date(now.getTime() + 86400_000) }, status: { notIn: ["won", "declined"] } }, orderBy: { followUpAt: "asc" }, take: 10, select: { id: true, businessName: true, followUpAt: true, status: true } }),
  ]);
  const byResource = new Map<string, { agreed: number; paid: number; outstanding: number; count: number }>();
  let agreedTotal = 0, paidThisYear = 0;
  const outstandingList: { id: string; sponsor: string; resource: string; balance: number; status: string }[] = [];
  for (const a of agreements) {
    const paid = a.payments.reduce((s, p) => s + p.amountCents, 0);
    paidThisYear += a.payments.filter((p) => p.paidAt >= yearStart).reduce((s, p) => s + p.amountCents, 0);
    const counts = a.paymentStatus !== "waived" && a.paymentStatus !== "refunded";
    const balance = counts ? Math.max(0, a.priceCents - paid) : 0;
    const r = byResource.get(a.resourceId) ?? { agreed: 0, paid: 0, outstanding: 0, count: 0 };
    r.agreed += counts ? a.priceCents : 0; r.paid += paid; r.outstanding += balance; r.count++;
    byResource.set(a.resourceId, r);
    agreedTotal += counts ? a.priceCents : 0;
    if (balance > 0 && a.status !== "archived") outstandingList.push({ id: a.id, sponsor: a.sponsor.name, resource: a.resource.name, balance, status: a.paymentStatus });
  }
  const available = await Promise.all(resources.filter((r) => r.enabled).map(async (r) => ({ r, levels: await levelAvailability(r.id, now) })));
  return {
    activeAgreements: live.length, activeSponsors: new Set(live.map((l) => l.sponsorId)).size, pendingInquiries: pending, expiring,
    openSpots: available.reduce((s, x) => s + x.levels.reduce((t, l) => t + l.open, 0), 0), available,
    totalPaid: payments._sum.amountCents ?? 0, paidThisYear, agreedTotal,
    outstandingTotal: outstandingList.reduce((s, o) => s + o.balance, 0), outstandingList: outstandingList.sort((a, b) => b.balance - a.balance),
    revenueByResource: resources.map((r) => ({ key: r.key, name: r.name, enabled: r.enabled, ...(byResource.get(r.id) ?? { agreed: 0, paid: 0, outstanding: 0, count: 0 }) })),
    followUps,
  };
}

// ───────────── analytics ─────────────

export type AnalyticsFilter = { from: Date; to: Date; resourceKey?: string | null; sponsorId?: string | null; agreementId?: string | null };

/**
 * Per agreement: impressions (sponsor actually seen on screen), clicks, click-through rate; per resource: page
 * views and unique daily visitors in the same range. Impressions and page views are different numbers.
 */
export async function sponsorAnalytics(f: AnalyticsFilter) {
  const agreementWhere: Prisma.SponsorshipAgreementWhereInput = {
    ...(f.agreementId ? { id: f.agreementId } : {}), ...(f.sponsorId ? { sponsorId: f.sponsorId } : {}), ...(f.resourceKey ? { resource: { key: f.resourceKey } } : {}),
  };
  const agreements = await db.sponsorshipAgreement.findMany({
    where: agreementWhere, include: { sponsor: { select: { id: true, name: true, logoUrl: true } }, resource: { select: { key: true, name: true } }, level: { select: { name: true } } },
    orderBy: [{ startsAt: "desc" }],
  });
  const ids = agreements.map((a) => a.id);
  const resourceKeys = [...new Set(agreements.map((a) => a.resource.key).concat(f.resourceKey ? [f.resourceKey] : []))];
  const dayRange = { gte: f.from, lte: f.to };
  const [sponsorRows, resourceRows, visits, daily] = await Promise.all([
    ids.length ? db.sponsorshipStat.groupBy({ by: ["agreementId"], where: { agreementId: { in: ids }, day: dayRange }, _sum: { impressions: true, clicks: true } }) : [],
    resourceKeys.length ? db.sponsorshipStat.groupBy({ by: ["resourceKey"], where: { resourceKey: { in: resourceKeys }, agreementKey: "", day: dayRange }, _sum: { pageViews: true } }) : [],
    resourceKeys.length ? db.sponsorshipVisit.groupBy({ by: ["resourceKey"], where: { resourceKey: { in: resourceKeys }, day: dayRange }, _count: { _all: true } }) : [],
    db.sponsorshipStat.groupBy({
      by: ["day"], where: { day: dayRange, OR: [{ agreementId: { in: ids.length ? ids : ["-"] } }, ...(f.agreementId || f.sponsorId ? [] : resourceKeys.length ? [{ resourceKey: { in: resourceKeys }, agreementKey: "" }] : [])] },
      _sum: { impressions: true, clicks: true, pageViews: true }, orderBy: { day: "asc" },
    }),
  ]);
  const s = new Map(sponsorRows.map((r) => [r.agreementId, r._sum]));
  const pv = new Map(resourceRows.map((r) => [r.resourceKey, r._sum.pageViews ?? 0]));
  const uv = new Map(visits.map((r) => [r.resourceKey, r._count._all]));
  const rows = agreements.map((a) => {
    const imp = s.get(a.id)?.impressions ?? 0, clk = s.get(a.id)?.clicks ?? 0;
    return { a, impressions: imp, clicks: clk, ctr: imp ? clk / imp : 0, resourcePageViews: pv.get(a.resource.key) ?? 0, resourceUniqueVisitors: uv.get(a.resource.key) ?? 0 };
  });
  return {
    rows, resources: resourceKeys.map((k) => ({ key: k, pageViews: pv.get(k) ?? 0, uniqueVisitors: uv.get(k) ?? 0 })),
    daily: daily.map((d) => ({ day: d.day.toISOString().slice(0, 10), impressions: d._sum.impressions ?? 0, clicks: d._sum.clicks ?? 0, pageViews: d._sum.pageViews ?? 0 })),
    totals: { impressions: rows.reduce((t, r) => t + r.impressions, 0), clicks: rows.reduce((t, r) => t + r.clicks, 0) },
  };
}

export function parseRange(fromS: string | null | undefined, toS: string | null | undefined, fallbackDays = 30) {
  const ok = (s: string | null | undefined) => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s);
  const to = ok(toS) ? new Date(`${toS}T00:00:00Z`) : new Date(`${new Date().toISOString().slice(0, 10)}T00:00:00Z`);
  const from = ok(fromS) ? new Date(`${fromS}T00:00:00Z`) : new Date(to.getTime() - (fallbackDays - 1) * 86400_000);
  return from <= to ? { from, to } : { from: to, to: from };
}

// ───────────── inquiry → sponsorship ─────────────

/**
 * Converts an inquiry into a sponsor profile (reusing an existing one with the same email or name) and a draft
 * agreement for the inquiry's resource and level, without re-entering details. The inquiry is marked won.
 */
export async function convertInquiry(inquiryId: string, userId: string | null) {
  const q = await db.sponsorshipInquiry.findUniqueOrThrow({ where: { id: inquiryId }, include: { resource: { include: { levels: { orderBy: { sortOrder: "asc" } } } } } });
  if (q.agreementId) return { sponsorId: q.sponsorId!, agreementId: q.agreementId, reused: true };
  if (!q.resource) throw new Error("Choose the community resource for this lead first.");
  const level = q.levelId ? q.resource.levels.find((l) => l.id === q.levelId) : q.resource.levels.find((l) => l.displayStyle === "supporting") ?? q.resource.levels[0];
  if (!level) throw new Error("This resource has no sponsorship levels yet.");
  const existing = q.sponsorId ? await db.sponsor.findUnique({ where: { id: q.sponsorId } })
    : await db.sponsor.findFirst({ where: { OR: [{ contactEmail: { equals: q.email, mode: "insensitive" } }, { name: { equals: q.businessName, mode: "insensitive" } }] } });
  const sponsor = existing ?? await db.sponsor.create({
    data: { name: q.businessName, linkUrl: q.website, logoAlt: `${q.businessName} logo`, contactName: q.contactName, contactEmail: q.email, contactPhone: q.phone, internalNotes: q.message ? `From inquiry: ${q.message}` : null },
  });
  const start = new Date();
  const term: TermType = q.resource.periodType === "seasonal" ? "seasonal" : "annual";
  const agreement = await db.sponsorshipAgreement.create({
    data: {
      sponsorId: sponsor.id, resourceId: q.resource.id, levelId: level.id, status: "draft", termType: term, startsAt: start, endsAt: termEnd(term, start, q.resource.seasonEnd),
      seasonYear: q.resource.periodType === "seasonal" ? start.getUTCFullYear() : null, priceCents: level.priceCents ?? 0, paymentStatus: "unpaid",
      notes: `Created from an inquiry (${q.source}).`,
    },
  });
  await db.sponsorshipInquiry.update({
    where: { id: q.id }, data: { status: "won", sponsorId: sponsor.id, agreementId: agreement.id, activities: { create: { kind: "status", body: "Converted into a sponsorship agreement (draft).", createdById: userId } } },
  });
  return { sponsorId: sponsor.id, agreementId: agreement.id, reused: !!existing };
}
