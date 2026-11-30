import { shouldRecordAnalytics } from "@/lib/analytics-exclusion";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { rateLimit } from "@/lib/rate-limit";
import { liveWhere, recordSponsorEvents } from "@/lib/sponsorships/server";
import { absoluteUrl } from "@/lib/utils";

export const dynamic = "force-dynamic";
const BOT_RE = /bot|crawl|spider|slurp|preview|facebookexternalhit|headless|lighthouse|pingdom|monitor/i;

/** Sponsor link: counts the click (people only, rate-limited) and sends the visitor on to the sponsor's site. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const a = /^[a-z0-9]{8,40}$/i.test(id)
    ? await db.sponsorshipAgreement.findFirst({ where: { id, ...liveWhere() }, select: { linkOverride: true, sponsor: { select: { linkUrl: true } }, resource: { select: { key: true, path: true } } } })
    : null;
  const target = a?.linkOverride || a?.sponsor.linkUrl;
  let url: URL | null = null;
  try { url = target ? new URL(target) : null; } catch { url = null; }
  if (!a || !url || !/^https?:$/.test(url.protocol)) return NextResponse.redirect(absoluteUrl(a?.resource.path || "/"), 302);
  const ua = req.headers.get("user-agent") || "";
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  // Administrators still go to the sponsor's site; their click just isn't counted.
  if (ua && !BOT_RE.test(ua) && (await shouldRecordAnalytics(req)) && rateLimit(`sp-click:${ip}:${id}`, 5, 10 * 60_000).ok) {
    await recordSponsorEvents(a.resource.key, "click", [id]).catch(() => {});
  }
  return NextResponse.redirect(url.toString(), { status: 302, headers: { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" } });
}
