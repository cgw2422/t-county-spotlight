import Link from "next/link";
import { notFound } from "next/navigation";
import { ExternalLink } from "lucide-react";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { PageHeader, Card, Notice } from "@/components/admin/page-header";
import { ActionButton } from "@/components/admin/action-button";
import { formatDateTime } from "@/lib/utils";
import { getLightsSettings } from "@/lib/lights/server";
import { PERMISSION_LABEL, RELATIONSHIP_LABEL, STATUS_LABEL, isOneOf, PERMISSION_STATUSES, STATUSES, publishBlocker, lightHref } from "@/lib/lights/shared";
import { parseSchedule } from "@/lib/lights/schedule";
import { deleteDisplayAction, setDisplayStatusAction, toggleFeaturedAction } from "../../actions";
import { DisplayForm } from "./display-form";

export const dynamic = "force-dynamic";
export const metadata = { title: "Christmas light display" };
const day = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : "");

export default async function DisplayEditPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  await requireAdmin();
  const { id } = await params;
  const sp = await searchParams;
  const settings = await getLightsSettings();
  const d = id === "new" ? null : await db.lightDisplay.findUnique({ where: { id }, include: { reports: { orderBy: { createdAt: "desc" }, take: 10 } } });
  if (id !== "new" && !d) notFound();
  const [views, directions] = d ? await Promise.all([
    db.engagementEvent.count({ where: { type: "view_light_display", targetId: d.id } }),
    db.engagementEvent.count({ where: { type: "click_light_directions", targetId: d.id } }),
  ]) : [0, 0];
  const saves = d ? await db.savedItem.count({ where: { type: "LIGHT_DISPLAY", targetId: d.id } }) : 0;
  const blocker = d ? publishBlocker(d) : null;
  const statusLabel = d && isOneOf(STATUSES, d.status) ? STATUS_LABEL[d.status] : d?.status;
  return (
    <>
      <PageHeader title={d?.name ?? "Add a Christmas light display"} back={{ href: "/admin/lights/displays/", label: "Displays" }}
        eyebrow={d ? `${statusLabel} · ${d.season} season` : undefined}
        actions={d ? (
          <div className="flex flex-wrap gap-2">
            {d.status === "published" && <Link href={lightHref(d)} target="_blank" className="btn-ghost btn-sm"><ExternalLink className="h-4 w-4" /> View</Link>}
            {d.status !== "published" && <ActionButton action={setDisplayStatusAction} fields={{ ids: d.id, status: "published" }} className="btn-primary btn-sm" reloadOnSuccess>Approve & publish</ActionButton>}
            {d.status === "pending" && <ActionButton action={setDisplayStatusAction} fields={{ ids: d.id, status: "rejected" }} className="btn-secondary btn-sm" prompt={{ name: "reason", label: "Reason (private, optional)" }} reloadOnSuccess>Reject</ActionButton>}
            {d.status === "published" && <ActionButton action={toggleFeaturedAction} fields={{ id: d.id }} className="btn-secondary btn-sm" reloadOnSuccess>{d.featured ? "Unfeature" : "Feature"}</ActionButton>}
            {d.status === "published" && <ActionButton action={setDisplayStatusAction} fields={{ ids: d.id, status: "hidden" }} className="btn-secondary btn-sm" reloadOnSuccess>Hide</ActionButton>}
            <ActionButton action={deleteDisplayAction} fields={{ id: d.id }} className="btn-ghost btn-sm text-red-600" confirm={{ title: "Delete this display?", body: "It's removed for good, with its loves. To keep it for next year, archive or hide it instead.", confirmLabel: "Delete", danger: true }}>Delete</ActionButton>
          </div>
        ) : undefined} />
      {sp.saved && <div className="mb-4"><Notice tone="success" title="Saved">{sp.nopin ? "The address couldn't be found on the map: place the pin by hand before publishing." : "The display was created and is awaiting review. Publish it when it's ready."}</Notice></div>}
      {d && d.status !== "published" && blocker && <div className="mb-4"><Notice tone="warn" title="Can't be published yet">{blocker}</Notice></div>}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <Card title="Display details">
          <DisplayForm v={{
            id: d?.id ?? null, name: d?.name ?? "", category: d?.category ?? "residential", community: d?.community ?? "", outsideCounty: d?.outsideCounty ?? false, state: d?.state ?? null, address: d?.address ?? "", description: d?.description ?? "",
            hours: d?.hours ?? "", schedule: parseSchedule(d?.schedule ?? null), startDate: day(d?.startDate ?? null), endDate: day(d?.endDate ?? null), admission: d?.admission ?? "free", admissionDetails: d?.admissionDetails ?? "",
            radioFrequency: d?.radioFrequency ?? "", website: d?.website ?? "", permissionStatus: d?.permissionStatus ?? "confirmed", adminNotes: d?.adminNotes ?? "",
            season: d?.season ?? settings.season, photos: d?.photos ?? [], latitude: d?.latitude ?? null, longitude: d?.longitude ?? null, featured: d?.featured ?? false, status: d?.status ?? "pending",
          }} />
        </Card>
        {d && (
          <aside className="space-y-4">
            <Card title="Submission (private)">
              <dl className="space-y-1.5 text-sm">
                <div><dt className="inline text-slate-500">Source: </dt><dd className="inline">{d.origin === "submission" ? "Public submission" : "Added by an admin"}</dd></div>
                <div><dt className="inline text-slate-500">Relationship: </dt><dd className="inline" data-testid="relationship">{RELATIONSHIP_LABEL[d.relationship as keyof typeof RELATIONSHIP_LABEL] ?? d.relationship}</dd></div>
                <div><dt className="inline text-slate-500">Permission: </dt><dd className="inline">{isOneOf(PERMISSION_STATUSES, d.permissionStatus) ? PERMISSION_LABEL[d.permissionStatus] : d.permissionStatus}{d.verifiedAt ? ` (${formatDateTime(d.verifiedAt)})` : ""}</dd></div>
                {d.verifiedSeason && <div><dt className="inline text-slate-500">Last verified season: </dt><dd className="inline">{d.verifiedSeason}</dd></div>}
                {d.submitterEmail && <div className="break-all"><dt className="inline text-slate-500">Submitter email: </dt><dd className="inline"><a className="text-brand-700 underline" href={`mailto:${d.submitterEmail}`}>{d.submitterEmail}</a></dd></div>}
                <div><dt className="inline text-slate-500">Received: </dt><dd className="inline">{formatDateTime(d.createdAt)}</dd></div>
                {d.rejectionReason && <div><dt className="inline text-slate-500">Rejection reason: </dt><dd className="inline">{d.rejectionReason}</dd></div>}
              </dl>
              <p className="mt-2 text-xs text-slate-500">Never shown publicly.</p>
            </Card>
            <Card title="Popularity (all time)">
              <ul className="grid grid-cols-2 gap-2 text-sm">
                <li><strong className="block text-xl text-navy-900">{d.loveCount}</strong>loves</li>
                <li><strong className="block text-xl text-navy-900">{saves}</strong>account saves</li>
                <li><strong className="block text-xl text-navy-900">{views}</strong>page views</li>
                <li><strong className="block text-xl text-navy-900">{directions}</strong>directions</li>
              </ul>
            </Card>
            {d.reports.length > 0 && (
              <Card title="Change requests">
                <ul className="space-y-2 text-sm">{d.reports.map((r) => <li key={r.id}><span className={r.kind === "removal" ? "badge-red" : "badge-amber"}>{r.kind}</span> {r.status === "open" ? <strong>Open</strong> : "Resolved"} · {formatDateTime(r.createdAt)}<span className="block text-slate-600">{r.message}</span></li>)}</ul>
                <Link href="/admin/lights/reports/" className="mt-2 inline-block text-sm text-brand-700 underline">All requests</Link>
              </Card>
            )}
          </aside>
        )}
      </div>
    </>
  );
}
