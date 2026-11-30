import Link from "next/link";
import { Eye, Flag, Heart, Inbox, Map as MapIcon, Navigation, Route, Share2, Sparkles } from "lucide-react";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { PageHeader, Card } from "@/components/admin/page-header";
import { StatCard } from "@/components/admin/stat-card";
import { ActionForm, Submit } from "@/components/admin/action-form";
import { ActionButton } from "@/components/admin/action-button";
import { Checkbox, TextArea, TextField } from "@/components/admin/form-field";
import { getLightsSettings } from "@/lib/lights/server";
import { archivePastSeasonsAction, reconcileLovesAction, saveLightsSettingsAction } from "./actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Christmas Lights" };

const since = (days: number) => new Date(Date.now() - days * 86400_000);

async function stats(season: number) {
  const from = since(30);
  const ev = (type: string) => db.engagementEvent.count({ where: { type, createdAt: { gte: from } } });
  const [published, pending, needsPermission, openReports, loves, saves, tours, guideViews, displayViews, directions, tourOpens, shares, pastCount, topViewed, topDirections, topLoved, byDay] = await Promise.all([
    db.lightDisplay.count({ where: { status: "published", season } }),
    db.lightDisplay.count({ where: { status: "pending" } }),
    db.lightDisplay.count({ where: { status: "pending", category: "residential", relationship: "nominating", permissionStatus: { notIn: ["confirmed", "publicly_advertised"] } } }),
    db.lightReport.count({ where: { status: "open" } }),
    db.lightLove.count({ where: { display: { season } } }),
    db.savedItem.count({ where: { type: "LIGHT_DISPLAY" } }),
    db.lightTour.count({ where: { season } }),
    ev("view_lights"), ev("view_light_display"), ev("click_light_directions"), ev("light_tour_open"),
    db.engagementEvent.count({ where: { type: { in: ["share_lights", "share_light_display"] }, createdAt: { gte: from } } }),
    db.lightDisplay.count({ where: { season: { lt: season }, status: { in: ["published", "pending"] } } }),
    db.engagementEvent.groupBy({ by: ["targetId"], where: { type: "view_light_display", createdAt: { gte: from } }, _count: { _all: true }, orderBy: { _count: { targetId: "desc" } }, take: 8 }),
    db.engagementEvent.groupBy({ by: ["targetId"], where: { type: "click_light_directions", createdAt: { gte: from } }, _count: { _all: true }, orderBy: { _count: { targetId: "desc" } }, take: 8 }),
    db.lightDisplay.findMany({ where: { status: "published", season }, orderBy: { loveCount: "desc" }, take: 8, select: { id: true, name: true, loveCount: true, community: true } }),
    db.$queryRaw<{ day: string; n: bigint }[]>`SELECT to_char("createdAt" AT TIME ZONE 'America/New_York', 'YYYY-MM-DD') AS day, count(*)::bigint AS n FROM "EngagementEvent" WHERE type = 'view_lights' AND "createdAt" >= ${since(14)} GROUP BY 1 ORDER BY 1`,
  ]);
  const ids = [...new Set([...topViewed, ...topDirections].map((t) => t.targetId).filter((x): x is string => !!x))];
  const names = new Map((ids.length ? await db.lightDisplay.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } }) : []).map((d) => [d.id, d.name]));
  return { published, pending, needsPermission, openReports, loves, saves, tours, guideViews, displayViews, directions, tourOpens, shares, pastCount, topViewed, topDirections, topLoved, byDay, names };
}

export default async function LightsAdminPage() {
  await requireAdmin();
  const s = await getLightsSettings();
  const st = await stats(s.season);
  const maxDay = Math.max(1, ...st.byDay.map((d) => Number(d.n)));
  const rank = (rows: { targetId: string | null; _count: { _all: number } }[], unit: string) => rows.length
    ? <ol className="space-y-1.5 text-sm">{rows.map((r, i) => <li key={r.targetId ?? i} className="flex justify-between gap-3"><Link className="truncate text-brand-700 hover:underline" href={`/admin/lights/displays/${r.targetId}/`}>{i + 1}. {st.names.get(r.targetId ?? "") ?? "Removed display"}</Link><span className="shrink-0 text-slate-500">{r._count._all} {unit}</span></li>)}</ol>
    : <p className="text-sm text-slate-500">No data yet.</p>;
  return (
    <>
      <PageHeader title="T County Christmas Lights" description={`Seasonal guide at /lights/ — currently the ${s.season} season. Analytics cover the last 30 days and never identify visitors.`}
        actions={<div className="flex flex-wrap gap-2"><Link href="/lights/" target="_blank" className="btn-ghost btn-sm"><MapIcon className="h-4 w-4" /> View guide</Link><Link href="/admin/lights/displays/new/" className="btn-primary btn-sm">Add display</Link></div>} />
      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4" data-testid="lights-stats">
        <StatCard label={`Published (${s.season})`} value={st.published} icon={Sparkles} href="/admin/lights/displays/?status=published" tone="green" />
        <StatCard label="Awaiting review" value={st.pending} hint={st.needsPermission ? `${st.needsPermission} need owner permission` : undefined} icon={Inbox} href="/admin/lights/displays/?status=pending" tone="amber" />
        <StatCard label="Correction / removal requests" value={st.openReports} icon={Flag} href="/admin/lights/reports/" tone={st.openReports ? "orange" : "navy"} />
        <StatCard label="Loves this season" value={st.loves} icon={Heart} tone="orange" />
        <StatCard label="Guide views (30 days)" value={st.guideViews} icon={Eye} />
        <StatCard label="Display page views" value={st.displayViews} icon={Eye} />
        <StatCard label="Directions & tour opens" value={`${st.directions} / ${st.tourOpens}`} icon={Navigation} />
        <StatCard label="Shares · saves · account tours" value={`${st.shares} · ${st.saves} · ${st.tours}`} icon={Share2} />
      </div>
      <div className="grid gap-6 lg:grid-cols-3">
        <Card title="Most loved (community favorites)">
          {st.topLoved.length ? <ol className="space-y-1.5 text-sm">{st.topLoved.map((d, i) => <li key={d.id} className="flex justify-between gap-3"><Link className="truncate text-brand-700 hover:underline" href={`/admin/lights/displays/${d.id}/`}>{i + 1}. {d.name}</Link><span className="shrink-0 text-slate-500">{d.loveCount} ♥</span></li>)}</ol> : <p className="text-sm text-slate-500">No loves yet.</p>}
          <ActionButton action={reconcileLovesAction} className="btn-ghost btn-sm mt-3">Recount loves</ActionButton>
        </Card>
        <Card title="Most viewed displays">{rank(st.topViewed, "views")}</Card>
        <Card title="Most directions requested">{rank(st.topDirections, "clicks")}</Card>
      </div>
      <Card title="Guide views, last 14 days" className="mt-6">
        {st.byDay.length ? (
          <div className="flex h-32 items-end gap-1" role="img" aria-label="Daily guide views">
            {st.byDay.map((d) => <div key={d.day} className="flex flex-1 flex-col items-center gap-1"><div className="w-full rounded-t bg-red-500" style={{ height: `${(Number(d.n) / maxDay) * 100}%` }} title={`${d.day}: ${d.n}`} /><span className="text-[10px] text-slate-500">{d.day.slice(5)}</span></div>)}
          </div>
        ) : <p className="text-sm text-slate-500">No views yet.</p>}
      </Card>
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card title="Guide settings">
          <ActionForm action={saveLightsSettingsAction} className="space-y-3">
            <TextField label="Season (year shown on /lights/)" name="season" type="number" defaultValue={String(s.season)} help="Change this each fall to start a new season. Earlier seasons' displays stay in the archive." />
            <TextField label="Page title" name="title" defaultValue={s.title} />
            <TextArea label="Introduction" name="intro" rows={3} defaultValue={s.intro} />
            <Checkbox name="submissionsOpen" label="Accept public submissions" defaultChecked={s.submissionsOpen} />
            <Submit>Save settings</Submit>
          </ActionForm>
        </Card>
        <Card title="Seasons">
          <ol className="list-decimal space-y-2 pl-5 text-sm text-slate-700">
            <li>After the holidays, <strong>archive past seasons</strong> to take last year’s displays off the map (they’re kept).</li>
            <li>Next fall, set the new season year in Guide settings.</li>
            <li>Open <Link className="text-brand-700 underline" href="/admin/lights/displays/?status=archived">Archived</Link> and <strong>reactivate</strong> returning displays. They come back as “Awaiting review” so you can verify each one before publishing.</li>
          </ol>
          <div className="mt-4"><ActionButton action={archivePastSeasonsAction} className="btn-secondary btn-sm" reloadOnSuccess confirm={{ title: `Archive displays from before ${s.season}?`, body: `${st.pastCount} display(s) from earlier seasons will be archived (kept, not shown on the map).`, confirmLabel: "Archive" }}>Archive past seasons ({st.pastCount})</ActionButton></div>
          <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-100 pt-4 text-sm">
            <Link href="/admin/sponsorships/resources/christmas-lights/" className="btn-ghost btn-sm">Sponsors</Link>
            <Link href="/admin/lights/reports/" className="btn-ghost btn-sm">Correction & removal requests</Link>
            <Link href="/admin/lights/displays/?status=permission" className="btn-ghost btn-sm"><Route className="h-4 w-4" /> Needs permission</Link>
          </div>
        </Card>
      </div>
    </>
  );
}
