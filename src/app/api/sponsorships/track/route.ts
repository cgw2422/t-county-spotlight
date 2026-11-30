import { shouldRecordAnalytics } from "@/lib/analytics-exclusion";
import { NextResponse } from "next/server";
import { z } from "zod";
import { rateLimit } from "@/lib/rate-limit";
import { recordPageView, recordSponsorEvents, utcDay, visitorHash } from "@/lib/sponsorships/server";

export const dynamic = "force-dynamic";
const BOT_RE = /bot|crawl|spider|slurp|preview|facebookexternalhit|headless|lighthouse|pingdom|monitor/i;
const body = z.object({
  kind: z.enum(["view", "impression"]),
  resource: z.string().regex(/^[a-z0-9-]{2,60}$/),
  ids: z.array(z.string().regex(/^[a-z0-9]{8,40}$/i)).max(30).optional(),
  unique: z.boolean().optional(),
});

/**
 * Sponsorship analytics beacon: resource page views and sponsor impressions (aggregate daily counts). The only
 * per-visitor data is a daily hash for unique visitor counts, skipped under Global Privacy Control / Do Not Track.
 */
export async function POST(req: Request) {
  const origin = req.headers.get("origin");
  const host = req.headers.get("host");
  if (origin && host) { try { if (new URL(origin).host !== host) return new NextResponse(null, { status: 403 }); } catch { return new NextResponse(null, { status: 403 }); } }
  const ua = req.headers.get("user-agent") || "";
  if (!ua || BOT_RE.test(ua)) return new NextResponse(null, { status: 204 });
  if (!(await shouldRecordAnalytics(req))) return new NextResponse(null, { status: 204 }); // administrators / admin pages
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "unknown";
  if (!rateLimit(`sp-track:${ip}`, 120, 60_000).ok) return new NextResponse(null, { status: 429 });
  let p: z.infer<typeof body>;
  try { const raw = await req.text(); if (raw.length > 4000) return new NextResponse(null, { status: 413 }); p = body.parse(JSON.parse(raw)); } catch { return new NextResponse(null, { status: 400 }); }
  const dnt = req.headers.get("sec-gpc") === "1" || req.headers.get("dnt") === "1" || p.unique === false;
  try {
    if (p.kind === "view") await recordPageView(p.resource, dnt ? `anon-${Math.random().toString(36).slice(2)}` : visitorHash(ip, ua, utcDay()), new Date(), !dnt);
    else await recordSponsorEvents(p.resource, "impression", p.ids ?? []);
  } catch (e) { console.error("[sponsorships] track failed", (e as Error).message); }
  return new NextResponse(null, { status: 204 });
}
