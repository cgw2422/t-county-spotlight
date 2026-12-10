import { requireStaff } from "@/lib/auth";
import { PageHeader, Card } from "@/components/admin/page-header";
import { parseRange } from "@/lib/sponsorships/admin";
import { diningAnalytics, type Row } from "@/lib/dining/analytics";
import { spGet, type SP } from "../../_lib/list";
import { DiningNav } from "../_components/nav";

export const dynamic = "force-dynamic";
export const metadata = { title: "Dining Guide analytics" };

function Table({ title, rows, empty = "No data yet." }: { title: string; rows: Row[]; empty?: string }) {
  const max = Math.max(1, ...rows.map((r) => r.count));
  return (
    <Card title={title}>
      {rows.length === 0 ? <p className="text-sm text-slate-500">{empty}</p> : (
        <ul className="space-y-2">{rows.map((r) => (
          <li key={r.label} className="text-sm">
            <div className="flex justify-between gap-2"><span className="truncate">{r.label}</span><span className="font-semibold tabular-nums">{r.count.toLocaleString()}</span></div>
            <div className="mt-1 h-1.5 rounded-full bg-slate-100"><div className="h-1.5 rounded-full bg-[#387D14]" style={{ width: `${(r.count / max) * 100}%` }} /></div>
          </li>
        ))}</ul>
      )}
    </Card>
  );
}

export default async function DiningAnalyticsPage({ searchParams }: { searchParams: Promise<SP> }) {
  await requireStaff();
  const sp = await searchParams;
  const { from, to } = parseRange(spGet(sp, "from"), spGet(sp, "to"), 30);
  const f = from.toISOString().slice(0, 10), t = to.toISOString().slice(0, 10);
  const a = await diningAnalytics(from, to);
  return (
    <>
      <PageHeader title="Dining Guide analytics" description="Aggregate counts only. Signed-in staff, Do Not Track / Global Privacy Control browsers and bots are never counted, and no locations are stored." />
      <DiningNav active="analytics" />
      <form className="mb-4 flex flex-wrap items-end gap-2" method="get">
        <label className="text-sm"><span className="label">From</span><input type="date" name="from" defaultValue={f} className="input" /></label>
        <label className="text-sm"><span className="label">To</span><input type="date" name="to" defaultValue={t} className="input" /></label>
        <button className="btn-secondary">Apply</button>
        <a href={`/admin/dining/analytics/export.csv?from=${f}&to=${t}`} className="btn-ghost">Export CSV</a>
      </form>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        <Table title="Page views (unique per day)" rows={a.views} />
        <Table title="Picker" rows={a.picks} />
        <Table title="Restaurant clicks" rows={a.clicks} />
        <Table title="Popular cuisines (picks)" rows={a.cuisines} />
        <Table title="Popular communities (picks)" rows={a.communities} />
        <Table title="Offer categories (engagement)" rows={a.offers} />
        <Table title="Most-clicked restaurants" rows={a.topRestaurants} />
        <Card title="Newsletter"><p className="text-3xl font-bold tabular-nums text-navy-900">{a.signups}</p><p className="text-sm text-slate-500">signups from Dining Guide pages (built-in newsletter; beehiiv signups are tagged “dining” in beehiiv)</p></Card>
        <Card title="Sponsors">
          {a.sponsorRows.length === 0 ? <p className="text-sm text-slate-500">No sponsor activity in this range.</p> : (
            <table className="table-base"><thead><tr><th>Placement</th><th>Impressions</th><th>Clicks</th></tr></thead>
              <tbody>{a.sponsorRows.map((r) => <tr key={r.label}><td>{r.label}</td><td className="tabular-nums">{r.impressions}</td><td className="tabular-nums">{r.clicks}</td></tr>)}</tbody></table>
          )}
        </Card>
      </div>
    </>
  );
}
