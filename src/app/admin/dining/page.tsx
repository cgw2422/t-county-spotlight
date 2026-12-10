import Link from "next/link";
import { AlarmClock, BadgePercent, Baby, Clock, ClipboardCheck, FileInput, Inbox, Store, UtensilsCrossed, ExternalLink } from "lucide-react";
import { requireStaff } from "@/lib/auth";
import { PageHeader, Card, Notice } from "@/components/admin/page-header";
import { StatCard } from "@/components/admin/stat-card";
import { overviewStats } from "@/lib/dining/admin";
import { apifyConfigured } from "@/lib/dining/import-server";
import { GUIDE_PATH } from "@/lib/dining/shared";
import { DiningNav } from "./_components/nav";

export const dynamic = "force-dynamic";
export const metadata = { title: "Dining Guide" };

export default async function DiningOverview() {
  await requireStaff();
  const s = await overviewStats();
  const pendingTotal = s.pendingCandidates + s.openSubmissions + s.openReports + s.pendingPromos;
  return (
    <>
      <PageHeader
        title="Dining Guide"
        description="The T County Dining Guide: restaurants (from the business directory), verified hours, Kids Eat Free and dining deals."
        actions={<Link href={GUIDE_PATH} target="_blank" className="btn-secondary"><ExternalLink className="h-4 w-4" /> View guide</Link>}
      />
      <DiningNav active="overview" counts={{ import: s.pendingCandidates, submissions: s.openSubmissions + s.openReports, promotions: s.pendingPromos }} />
      {s.total === 0 && (
        <Notice tone="info" title="Getting started">
          No restaurants are in the guide yet. Import restaurants (Import → CSV/JSON, or an Apify discovery run after you approve its cost estimate), or add a dining profile to an existing listing from Restaurants &amp; hours.
        </Notice>
      )}
      <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Restaurants in the guide" value={s.total} icon={Store} href="/admin/dining/restaurants/" />
        <StatCard label="Active (verified hours, in the picker)" value={s.active} icon={UtensilsCrossed} tone="green" href="/admin/dining/restaurants/?filter=active" />
        <StatCard label="Missing hours" value={s.missingHours} icon={Clock} tone="amber" href="/admin/dining/restaurants/?filter=missing_hours" />
        <StatCard label="Need verification" value={s.needsVerification} icon={ClipboardCheck} tone="amber" href="/admin/dining/restaurants/?filter=needs_review" hint={s.staleHours ? `${s.staleHours} with outdated hours` : undefined} />
        <StatCard label="Active Kids Eat Free offers" value={s.activeKef} icon={Baby} tone="orange" href="/admin/dining/promotions/?state=active&category=kids_eat_free" />
        <StatCard label="Active specials & deals" value={s.activeSpecials} icon={BadgePercent} tone="blue" href="/admin/dining/promotions/?state=active" />
        <StatCard label="Waiting for review" value={pendingTotal} icon={Inbox} tone="navy" href="/admin/dining/submissions/" hint={`${s.pendingPromos} offers · ${s.pendingCandidates} imports · ${s.openSubmissions + s.openReports} suggestions/reports`} />
        <StatCard label="Expiring or due for re-verification" value={s.expiring + s.overdue} icon={AlarmClock} tone="amber" href="/admin/dining/promotions/?state=expiring" hint={s.overdue ? `${s.overdue} overdue now` : undefined} />
      </div>

      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        <Card title="How the guide stays accurate">
          <ul className="list-disc space-y-1.5 pl-5 text-sm text-slate-700">
            <li>The picker and time filters use <strong>verified hours only</strong>. Hours older than {s.settings.hoursMaxAgeDays} days drop out until someone re-verifies them.</li>
            <li>Offers show publicly only when <strong>approved and verified</strong>. Recurring offers must be re-verified every {s.settings.reverifyDays} days (each offer can override this).</li>
            <li>Offers found by research or imports always arrive as <strong>waiting for approval</strong>; nothing is published automatically.</li>
            <li>Picks are random among eligible restaurants. Memberships and sponsorships never change the odds.</li>
          </ul>
          <p className="mt-3 text-sm"><Link href="/admin/dining/settings/" className="font-semibold text-brand-700 hover:underline">Change these settings →</Link></p>
        </Card>
        <Card title="Restaurant data">
          <p className="text-sm text-slate-700">
            Apify discovery is {apifyConfigured() ? <strong className="text-emerald-700">connected</strong> : <strong className="text-amber-700">not connected</strong>} (server variable <code>APIFY_TOKEN</code>). Every paid run shows its cost estimate and waits for an administrator&apos;s approval; the public guide never calls Apify.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Link href="/admin/dining/import/" className="btn-secondary btn-sm"><FileInput className="h-4 w-4" /> Import restaurants</Link>
            <Link href="/admin/dining/promotions/new/" className="btn-secondary btn-sm"><Baby className="h-4 w-4" /> Add a Kids Eat Free offer</Link>
            <Link href="/admin/sponsorships/resources/" className="btn-ghost btn-sm">Guide sponsorships</Link>
          </div>
        </Card>
      </div>
    </>
  );
}
