import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { parseRange, sponsorAnalytics } from "@/lib/sponsorships/admin";

export const dynamic = "force-dynamic";
const csv = (v: unknown) => { const s = String(v ?? ""); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };

/** CSV of sponsor performance for the chosen filters (admins only; no prices or contacts). */
export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user || user.role !== "ADMIN") return new NextResponse("Forbidden", { status: 403 });
  const sp = new URL(req.url).searchParams;
  const { from, to } = parseRange(sp.get("from"), sp.get("to"));
  const data = await sponsorAnalytics({ from, to, resourceKey: sp.get("resource") || null, sponsorId: sp.get("sponsor") || null });
  const lines = [["sponsor", "resource", "level", "from", "to", "impressions", "clicks", "ctr_percent", "resource_page_views", "resource_unique_daily_visitors"].join(",")];
  for (const r of data.rows) lines.push([r.a.sponsor.name, r.a.resource.name, r.a.level.name, from.toISOString().slice(0, 10), to.toISOString().slice(0, 10), r.impressions, r.clicks, (r.ctr * 100).toFixed(2), r.resourcePageViews, r.resourceUniqueVisitors].map(csv).join(","));
  return new NextResponse(lines.join("\n") + "\n", { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="sponsor-analytics-${from.toISOString().slice(0, 10)}-to-${to.toISOString().slice(0, 10)}.csv"`, "Cache-Control": "no-store" } });
}
