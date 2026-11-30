import Link from "next/link";
import { Download, FileText } from "lucide-react";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { PageHeader, Card } from "@/components/admin/page-header";
import { AdminExclusionNotice } from "@/components/admin/analytics-notice";
import { DataTable } from "@/components/admin/data-table";
import { parseRange, sponsorAnalytics } from "@/lib/sponsorships/admin";
import { ensureSponsorshipSetup } from "@/lib/sponsorships/server";
import { spGet, type SP } from "../../_lib/list";

export const dynamic = "force-dynamic";
export const metadata = { title: "Sponsor analytics" };
const day = (d: Date) => d.toISOString().slice(0, 10);

export default async function AnalyticsPage({ searchParams }: { searchParams: Promise<SP> }) {
  await requireAdmin();
  await ensureSponsorshipSetup();
  const sp = await searchParams;
  const { from, to } = parseRange(spGet(sp, "from"), spGet(sp, "to"));
  const resource = spGet(sp, "resource") || null;
  const sponsor = spGet(sp, "sponsor") || null;
  const [data, resources, sponsors] = await Promise.all([
    sponsorAnalytics({ from, to, resourceKey: resource, sponsorId: sponsor }),
    db.sponsorshipResource.findMany({ orderBy: { sortOrder: "asc" }, select: { key: true, name: true } }),
    db.sponsor.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);
  const qs = new URLSearchParams({ from: day(from), to: day(to), ...(resource ? { resource } : {}), ...(sponsor ? { sponsor } : {}) }).toString();
  const max = Math.max(1, ...data.daily.map((d) => Math.max(d.impressions, d.pageViews)));
  return (
    <>
      <PageHeader title="Sponsor analytics" back={{ href: "/admin/sponsorships/", label: "Sponsorships" }}
        description="Resource page views count every visit to the page. Sponsor impressions count only when a sponsor's logo was actually on screen (at least half visible for a second). Clicks go through a counted link."
        actions={<a href={`/admin/sponsorships/analytics/export/?${qs}`} className="btn-secondary btn-sm"><Download className="h-4 w-4" /> Export CSV</a>} />
      <AdminExclusionNotice />
      <form method="get" className="card mb-4 grid grid-cols-2 gap-3 p-3 sm:grid-cols-5" data-testid="sp-filters">
        <label className="block"><span className="mb-1 block text-xs font-medium text-slate-600">From</span><input type="date" name="from" defaultValue={day(from)} className="input" /></label>
        <label className="block"><span className="mb-1 block text-xs font-medium text-slate-600">To</span><input type="date" name="to" defaultValue={day(to)} className="input" /></label>
        <label className="block"><span className="mb-1 block text-xs font-medium text-slate-600">Resource</span><select name="resource" defaultValue={resource ?? ""} className="input"><option value="">All</option>{resources.map((r) => <option key={r.key} value={r.key}>{r.name}</option>)}</select></label>
        <label className="block"><span className="mb-1 block text-xs font-medium text-slate-600">Sponsor</span><select name="sponsor" defaultValue={sponsor ?? ""} className="input"><option value="">All</option>{sponsors.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
        <div className="flex items-end"><button className="btn-primary btn-sm">Apply</button></div>
      </form>
      <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {data.resources.map((r) => <Card key={r.key}><p className="text-xs text-slate-500">{resources.find((x) => x.key === r.key)?.name}</p><p className="text-lg font-semibold">{r.pageViews.toLocaleString()} page views</p><p className="text-sm text-slate-600">{r.uniqueVisitors.toLocaleString()} unique daily visitors</p></Card>)}
        <Card><p className="text-xs text-slate-500">Sponsor impressions (all shown)</p><p className="text-lg font-semibold">{data.totals.impressions.toLocaleString()}</p></Card>
        <Card><p className="text-xs text-slate-500">Sponsor clicks</p><p className="text-lg font-semibold">{data.totals.clicks.toLocaleString()}</p></Card>
      </div>
      {data.daily.length > 0 && (
        <Card title="By day" className="mb-6">
          <div className="flex h-36 items-end gap-1" role="img" aria-label="Daily page views and sponsor impressions">
            {data.daily.map((d) => <div key={d.day} className="flex flex-1 items-end gap-px" title={`${d.day}: ${d.pageViews} page views, ${d.impressions} impressions, ${d.clicks} clicks`}><div className="flex-1 rounded-t bg-slate-300" style={{ height: `${(d.pageViews / max) * 100}%` }} /><div className="flex-1 rounded-t bg-[#387D14]" style={{ height: `${(d.impressions / max) * 100}%` }} /></div>)}
          </div>
          <p className="mt-2 text-xs text-slate-500"><span className="inline-block h-2 w-3 bg-slate-300" /> Page views <span className="ml-3 inline-block h-2 w-3 bg-[#387D14]" /> Sponsor impressions</p>
        </Card>
      )}
      <DataTable rows={data.rows} rowKey={(r) => r.a.id} empty={<p className="text-sm text-slate-500">No sponsorships match.</p>}
        columns={[
          { header: "Sponsor", primary: true, cell: (r) => <Link className="font-semibold text-brand-700 hover:underline" href={`/admin/sponsorships/agreements/${r.a.id}/`}>{r.a.sponsor.name}</Link> },
          { header: "Resource · level", cell: (r) => <span className="text-sm">{r.a.resource.name} · {r.a.level.name}</span> },
          { header: "Impressions", align: "right", cell: (r) => r.impressions.toLocaleString() },
          { header: "Clicks", align: "right", cell: (r) => r.clicks.toLocaleString() },
          { header: "CTR", align: "right", cell: (r) => `${(r.ctr * 100).toFixed(1)}%` },
        ]}
        actions={(r) => <Link href={`/admin/sponsorships/analytics/report/?agreement=${r.a.id}&from=${day(from)}&to=${day(to)}`} className="btn-ghost btn-sm"><FileText className="h-4 w-4" /> Report</Link>} />
    </>
  );
}
