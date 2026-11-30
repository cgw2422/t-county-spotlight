import Link from "next/link";
import { AlertTriangle, CalendarClock, DollarSign, Gift, Inbox, LayoutGrid, Plus, Users } from "lucide-react";
import { requireAdmin } from "@/lib/auth";
import { PageHeader, Card } from "@/components/admin/page-header";
import { StatCard } from "@/components/admin/stat-card";
import { formatMoney, PAYMENT_STATUS_LABEL, isOneOf, PAYMENT_STATUSES } from "@/lib/sponsorships/shared";
import { overviewStats } from "@/lib/sponsorships/admin";

export const dynamic = "force-dynamic";
export const metadata = { title: "Sponsorships" };
const d = (x: Date | null) => (x ? x.toISOString().slice(0, 10) : "—");

export default async function SponsorshipsOverview() {
  await requireAdmin();
  const s = await overviewStats();
  return (
    <>
      <PageHeader title="Sponsorships" description="Local business sponsorships for T County Connect’s community resources. Prices, payments and contact details are visible to admins only. Separate from directory memberships."
        actions={<div className="flex flex-wrap gap-2"><Link href="/admin/sponsorships/inquiries/new/" className="btn-secondary btn-sm"><Plus className="h-4 w-4" /> Add a lead</Link><Link href="/admin/sponsorships/sponsors/new/" className="btn-primary btn-sm"><Plus className="h-4 w-4" /> New sponsor</Link></div>} />
      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4" data-testid="sp-stats">
        <StatCard label="Active sponsors" value={s.activeSponsors} hint={`${s.activeAgreements} live placement${s.activeAgreements === 1 ? "" : "s"}`} icon={Users} href="/admin/sponsorships/sponsors/" tone="green" />
        <StatCard label="Open inquiries" value={s.pendingInquiries} icon={Inbox} href="/admin/sponsorships/inquiries/" tone="amber" />
        <StatCard label="Open sponsorship spots" value={s.openSpots} hint="On enabled resources" icon={LayoutGrid} href="/admin/sponsorships/resources/" tone="navy" />
        <StatCard label="Ending in 30 days" value={s.expiring.length} icon={CalendarClock} tone={s.expiring.length ? "orange" : "blue"} />
        <StatCard label="Revenue received (all time)" value={formatMoney(s.totalPaid)} hint={`${formatMoney(s.paidThisYear)} this year`} icon={DollarSign} tone="green" />
        <StatCard label="Total agreed" value={formatMoney(s.agreedTotal)} icon={Gift} />
        <StatCard label="Outstanding payments" value={formatMoney(s.outstandingTotal)} hint={`${s.outstandingList.length} agreement${s.outstandingList.length === 1 ? "" : "s"}`} icon={AlertTriangle} tone={s.outstandingTotal ? "orange" : "green"} />
        <StatCard label="Follow-ups due" value={s.followUps.length} icon={CalendarClock} href="/admin/sponsorships/inquiries/?due=1" tone={s.followUps.length ? "amber" : "blue"} />
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Revenue by community resource">
          <table className="table-base" data-testid="revenue-by-resource">
            <thead><tr><th>Resource</th><th className="text-right">Agreed</th><th className="text-right">Paid</th><th className="text-right">Outstanding</th></tr></thead>
            <tbody>{s.revenueByResource.filter((r) => r.count || r.enabled).map((r) => (
              <tr key={r.key}><td><Link className="text-brand-700 hover:underline" href={`/admin/sponsorships/resources/${r.key}/`}>{r.name}</Link>{!r.enabled && <span className="badge-gray ml-1">Off</span>}</td><td className="text-right">{formatMoney(r.agreed)}</td><td className="text-right">{formatMoney(r.paid)}</td><td className="text-right">{formatMoney(r.outstanding)}</td></tr>
            ))}</tbody>
          </table>
        </Card>
        <Card title="Available opportunities">
          {s.available.length ? <ul className="space-y-2 text-sm">{s.available.map(({ r, levels }) => (
            <li key={r.key}><Link className="font-semibold text-brand-700 hover:underline" href={`/admin/sponsorships/resources/${r.key}/`}>{r.name}</Link>
              <span className="block text-slate-600">{levels.filter((l) => l.active).map((l) => `${l.name}: ${l.open} of ${l.maxSponsors} open`).join(" · ") || "No active levels"}</span></li>
          ))}</ul> : <p className="text-sm text-slate-500">No resources have sponsorships turned on yet.</p>}
        </Card>
        <Card title="Ending soon">
          {s.expiring.length ? <ul className="space-y-2 text-sm">{s.expiring.map((a) => <li key={a.id}><Link className="text-brand-700 hover:underline" href={`/admin/sponsorships/agreements/${a.id}/`}>{a.sponsor.name}</Link> · {a.resource.name} ({a.level.name}) <span className="text-slate-500">ends {d(a.endsAt)}</span></li>)}</ul> : <p className="text-sm text-slate-500">Nothing ends in the next 30 days.</p>}
          <p className="mt-2 text-xs text-slate-500">You’ll get an email two weeks before a sponsorship ends. Expired sponsors stop appearing automatically.</p>
        </Card>
        <Card title="Outstanding payments">
          {s.outstandingList.length ? <ul className="space-y-2 text-sm">{s.outstandingList.slice(0, 10).map((o) => <li key={o.id} className="flex justify-between gap-2"><Link className="text-brand-700 hover:underline" href={`/admin/sponsorships/agreements/${o.id}/`}>{o.sponsor} · {o.resource}</Link><span>{formatMoney(o.balance)} <span className="text-xs text-slate-500">{isOneOf(PAYMENT_STATUSES, o.status) ? PAYMENT_STATUS_LABEL[o.status] : o.status}</span></span></li>)}</ul> : <p className="text-sm text-slate-500">Everything is paid up.</p>}
        </Card>
        {s.followUps.length > 0 && (
          <Card title="Follow-ups due">
            <ul className="space-y-2 text-sm">{s.followUps.map((f) => <li key={f.id}><Link className="text-brand-700 hover:underline" href={`/admin/sponsorships/inquiries/${f.id}/`}>{f.businessName}</Link> <span className="text-slate-500">{d(f.followUpAt)}</span></li>)}</ul>
          </Card>
        )}
      </div>
    </>
  );
}
