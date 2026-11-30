import "server-only";
import crypto from "node:crypto";
import { cache } from "react";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "./db";

/**
 * Administrator exclusion for public website analytics — the one place that decides it.
 *
 * Public analytics = EngagementEvent rows (page/listing/article/event/resource/light views, clicks, searches,
 * visits, saves, recommendations, signups) and the sponsorship counters (resource page views, unique visitors,
 * sponsor impressions and clicks). Audit logs, security logs, error logs and other operational records are
 * NOT analytics and are never filtered here.
 *
 * How it works:
 * 1. The root layout marks the page `<html data-analytics="off">` for a signed-in administrator or editor
 *    (staff) while the setting is on, and the browser-side trackers send nothing (no beacon at all).
 * 2. Every analytics write on the server asks `shouldRecordAnalytics()`, which refuses staff sessions (so direct
 *    API requests can't add them either) and anything sent from an /admin page.
 * Signed-in staff are recognized by their session, not their IP address, so it works on any device or network,
 * and stops the moment they sign out. Regular members and anonymous visitors are unaffected.
 */
export const EXCLUDE_ADMINS_KEY = "analyticsExcludeAdmins";

let cached: { v: boolean; at: number } | null = null;
/** "Exclude Administrator Activity From Analytics" (on unless an admin turned it off). */
export async function excludeAdminsEnabled(): Promise<boolean> {
  if (cached && Date.now() - cached.at < 15_000) return cached.v;
  let v = true;
  try {
    const row = await db.setting.findUnique({ where: { key: EXCLUDE_ADMINS_KEY } });
    const val = row?.value as { enabled?: unknown } | null | undefined;
    v = val?.enabled !== false;
  } catch { v = true; }
  cached = { v, at: Date.now() };
  return v;
}

export async function setExcludeAdmins(enabled: boolean) {
  const value = { enabled } as Prisma.InputJsonValue;
  await db.setting.upsert({ where: { key: EXCLUDE_ADMINS_KEY }, create: { key: EXCLUDE_ADMINS_KEY, value }, update: { value } });
  cached = { v: enabled, at: Date.now() };
}

/** True when this request's visitor is signed in as staff (admin/editor) and the exclusion setting is on. */
export const isExcludedFromAnalytics = cache(async (): Promise<boolean> => {
  try {
    const { getSessionUser, isStaff } = await import("./auth"); // loaded lazily: keeps this module usable in scripts
    const user = await getSessionUser();
    if (!isStaff(user)) return false;
    return await excludeAdminsEnabled();
  } catch {
    return false;
  }
});

/** Admin dashboard paths never count as public traffic (whatever the setting). */
export function isAdminPath(pathOrUrl: string | null | undefined): boolean {
  if (!pathOrUrl) return false;
  let path = pathOrUrl;
  try { if (/^https?:\/\//i.test(pathOrUrl)) path = new URL(pathOrUrl).pathname; } catch { return false; }
  return /^\/admin(\/|$)/.test(path);
}

/**
 * Should this request's analytics be recorded? False for staff sessions (setting on) and for signals sent from
 * an admin page. Pass the request in route handlers so the sending page (Referer) can be checked.
 */
export async function shouldRecordAnalytics(req?: Request): Promise<boolean> {
  if (req && isAdminPath(req.headers.get("referer"))) return false;
  return !(await isExcludedFromAnalytics());
}

// ───────────── Historical records ─────────────

/**
 * Historical analytics rows carry no account: only a daily visitor hash of network address + browser + day.
 * The only records that can be tied to an administrator are those whose hash equals the hash of an
 * administrator's (or editor's) saved sign-in (its network address and exact browser) on a day that sign-in was
 * active. Signed-out sessions are deleted, so their activity can't be identified; aggregate counters
 * (sponsorship page views, impressions, clicks) have no per-visitor data and can't be corrected.
 */
const dayKey = (d: Date) => d.toISOString().slice(0, 10);
const trackHash = (ip: string, ua: string, day: string) => crypto.createHash("sha256").update(`${ip}|${ua}|${day}`).digest("hex");
const sponsorHash = (ip: string, ua: string, day: string) => crypto.createHash("sha256").update(`${ip}|${ua}|${day}|sponsor`).digest("hex").slice(0, 40);

async function adminFingerprints(now = new Date()) {
  const sessions = await db.session.findMany({
    where: { user: { role: { in: ["ADMIN", "EDITOR"] } }, ip: { not: null }, userAgent: { not: null } },
    select: { ip: true, userAgent: true, createdAt: true, expiresAt: true },
  });
  const track = new Set<string>(), sponsor = new Set<string>();
  for (const s of sessions) {
    if (!s.ip || !s.userAgent || s.ip === "unknown") continue;
    const end = Math.min(now.getTime(), s.expiresAt.getTime());
    for (let t = Date.UTC(s.createdAt.getUTCFullYear(), s.createdAt.getUTCMonth(), s.createdAt.getUTCDate()); t <= end; t += 86400_000) {
      const day = dayKey(new Date(t));
      track.add(trackHash(s.ip, s.userAgent, day));
      sponsor.add(sponsorHash(s.ip, s.userAgent, day));
    }
  }
  return { sessions: sessions.length, track: [...track], sponsor: [...sponsor] };
}

export type HistoricalAdminScan = { sessions: number; engagementEvents: number; sponsorVisits: number; byType: { type: string; count: number }[] };

export async function scanHistoricalAdminAnalytics(): Promise<HistoricalAdminScan> {
  const f = await adminFingerprints();
  if (!f.track.length) return { sessions: f.sessions, engagementEvents: 0, sponsorVisits: 0, byType: [] };
  const [byType, sponsorVisits] = await Promise.all([
    db.engagementEvent.groupBy({ by: ["type"], where: { visitorHash: { in: f.track } }, _count: { _all: true } }),
    db.sponsorshipVisit.count({ where: { visitorHash: { in: f.sponsor } } }),
  ]);
  const rows = byType.map((r) => ({ type: r.type, count: r._count._all })).sort((a, b) => b.count - a.count);
  return { sessions: f.sessions, engagementEvents: rows.reduce((a, r) => a + r.count, 0), sponsorVisits, byType: rows };
}

/** Permanently deletes the identified rows (same match as the scan). Reports are computed from rows, so totals update. */
export async function deleteHistoricalAdminAnalytics() {
  const f = await adminFingerprints();
  if (!f.track.length) return { engagementEvents: 0, sponsorVisits: 0 };
  const [a, b] = await db.$transaction([
    db.engagementEvent.deleteMany({ where: { visitorHash: { in: f.track } } }),
    db.sponsorshipVisit.deleteMany({ where: { visitorHash: { in: f.sponsor } } }),
  ]);
  return { engagementEvents: a.count, sponsorVisits: b.count };
}
