import { requireStaff } from "@/lib/auth";
import { parseRange } from "@/lib/sponsorships/admin";
import { analyticsCsv, diningAnalytics } from "@/lib/dining/analytics";

export async function GET(req: Request) {
  await requireStaff();
  const u = new URL(req.url);
  const { from, to } = parseRange(u.searchParams.get("from"), u.searchParams.get("to"), 30);
  const f = from.toISOString().slice(0, 10), t = to.toISOString().slice(0, 10);
  const csv = analyticsCsv(await diningAnalytics(from, to), f, t);
  return new Response(csv, { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename=dining-analytics-${f}-to-${t}.csv` } });
}
