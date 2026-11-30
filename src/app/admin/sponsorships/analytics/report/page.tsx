import { excludeAdminsEnabled } from "@/lib/analytics-exclusion";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { parseRange, sponsorAnalytics } from "@/lib/sponsorships/admin";
import { spGet, type SP } from "../../../_lib/list";
import { PrintButton } from "./print-button";

export const dynamic = "force-dynamic";
export const metadata = { title: "Sponsor performance report" };
const long = (d: Date) => new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" }).format(d);

/**
 * Printable sponsor performance report to share with the business (print or save as PDF). Shows reach and
 * results only: no prices, payments or internal notes.
 */
export default async function SponsorReport({ searchParams }: { searchParams: Promise<SP> }) {
  const staffExcluded = await excludeAdminsEnabled();
  await requireAdmin();
  const sp = await searchParams;
  const a = await db.sponsorshipAgreement.findUnique({ where: { id: spGet(sp, "agreement") }, include: { sponsor: true, resource: true, level: true } });
  if (!a) notFound();
  const defaultTo = a.endsAt && a.endsAt < new Date() ? a.endsAt : new Date();
  const { from, to } = spGet(sp, "from") || spGet(sp, "to") ? parseRange(spGet(sp, "from"), spGet(sp, "to")) : { from: new Date(`${a.startsAt.toISOString().slice(0, 10)}T00:00:00Z`), to: new Date(`${defaultTo.toISOString().slice(0, 10)}T00:00:00Z`) };
  const data = await sponsorAnalytics({ agreementId: a.id, from, to });
  const r = data.rows[0];
  const res = data.resources.find((x) => x.key === a.resource.key);
  const stat = (label: string, value: string, note?: string) => (
    <div className="rounded-2xl border border-slate-200 p-4"><p className="text-sm text-slate-500">{label}</p><p className="mt-1 font-display text-3xl font-bold text-[#0B2340]">{value}</p>{note && <p className="mt-1 text-xs text-slate-500">{note}</p>}</div>
  );
  return (
    <div className="mx-auto max-w-3xl bg-white p-6 print:p-0" data-testid="sponsor-report">
      {/* Print only the report (not the admin menus). */}
      <style>{`@media print { body * { visibility: hidden !important; } [data-testid="sponsor-report"], [data-testid="sponsor-report"] * { visibility: visible !important; } [data-testid="sponsor-report"] { position: absolute; left: 0; top: 0; width: 100%; } @page { margin: 16mm; } }`}</style>
      <div className="mb-6 flex items-center justify-between print:hidden"><p className="text-sm text-slate-500">Print or save as PDF to share with the sponsor.</p><PrintButton /></div>
      <header className="border-b-4 border-[#FF8508] pb-4">
        <p className="text-sm font-bold uppercase tracking-wide text-[#387D14]">T County Connect · Sponsor Report</p>
        <h1 className="mt-1 font-display text-3xl font-bold text-[#0B2340]">{a.sponsor.name}</h1>
        <p className="mt-1 text-slate-600">{a.level.name}, {a.resource.name} · {long(from)} – {long(to)}</p>
      </header>
      <section className="mt-6 grid gap-3 sm:grid-cols-2">
        {stat("Times your sponsorship was seen", (r?.impressions ?? 0).toLocaleString(), "Sponsor impressions: counted only when your logo was actually on screen.")}
        {stat("Clicks to your website", (r?.clicks ?? 0).toLocaleString(), r?.impressions ? `${((r.ctr) * 100).toFixed(1)}% of people who saw it clicked` : undefined)}
        {stat(`${a.resource.name} page views`, (res?.pageViews ?? 0).toLocaleString(), "All visits to the resource during this period.")}
        {stat("Unique daily visitors", (res?.uniqueVisitors ?? 0).toLocaleString(), "Counted per day; the same person on two days counts twice.")}
      </section>
      {data.daily.length > 0 && (
        <section className="mt-8">
          <h2 className="font-display text-lg font-bold text-[#0B2340]">Day by day</h2>
          <table className="mt-2 w-full text-sm"><thead><tr className="border-b text-left text-slate-500"><th className="py-1">Date</th><th className="py-1 text-right">Impressions</th><th className="py-1 text-right">Clicks</th></tr></thead>
            <tbody>{data.daily.map((d) => <tr key={d.day} className="border-b border-slate-100"><td className="py-1">{d.day}</td><td className="py-1 text-right">{d.impressions}</td><td className="py-1 text-right">{d.clicks}</td></tr>)}</tbody></table>
        </section>
      )}
      {staffExcluded && <p className="mt-8 text-xs text-slate-500" data-testid="report-exclusion">Counts reflect genuine visitor activity. Activity by T County Connect administrators is excluded.</p>}
      <p className="mt-10 text-sm text-slate-600">Thank you for supporting {a.resource.name} and helping keep T County Connect’s community resources free for every resident of Tuscarawas County.</p>
    </div>
  );
}
