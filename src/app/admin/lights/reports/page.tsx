import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { PageHeader } from "@/components/admin/page-header";
import { DataTable } from "@/components/admin/data-table";
import { LinkTabs } from "@/components/admin/tabs";
import { ActionButton } from "@/components/admin/action-button";
import { EmptyState } from "@/components/ui/empty-state";
import { formatDateTime } from "@/lib/utils";
import { spGet, type SP } from "../../_lib/list";
import { resolveReportAction } from "../actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Christmas Lights change requests" };

export default async function LightsReportsPage({ searchParams }: { searchParams: Promise<SP> }) {
  await requireAdmin();
  const resolved = spGet(await searchParams, "status") === "resolved";
  const rows = await db.lightReport.findMany({ where: { status: resolved ? "resolved" : "open" }, orderBy: [{ createdAt: "desc" }], take: 200, include: { display: { select: { id: true, name: true, status: true } } } });
  const open = await db.lightReport.count({ where: { status: "open" } });
  return (
    <>
      <PageHeader title="Correction & removal requests" back={{ href: "/admin/lights/", label: "Christmas Lights" }} description="From the “Request a correction or removal” form. Handle homeowner removal requests first." />
      <LinkTabs className="mb-3" items={[{ label: "Open", href: "/admin/lights/reports/", active: !resolved, count: open }, { label: "Resolved", href: "/admin/lights/reports/?status=resolved", active: resolved }]} />
      <DataTable rows={rows} rowKey={(r) => r.id} empty={<EmptyState title={resolved ? "Nothing resolved yet" : "No open requests"} />}
        columns={[
          { header: "Request", primary: true, cell: (r) => <div><span className={r.kind === "removal" ? "badge-red" : "badge-amber"}>{r.kind === "removal" ? "Removal" : r.kind === "correction" ? "Correction" : "Other"}</span> {r.display ? <Link className="font-semibold text-brand-700 hover:underline" href={`/admin/lights/displays/${r.display.id}/`}>{r.display.name}</Link> : <span className="text-sm text-slate-500">No display named</span>}<p className="mt-1 whitespace-pre-line text-sm text-slate-700">{r.message}</p></div> },
          { header: "Contact (private)", hideOnMobile: true, cell: (r) => <span className="break-all text-xs">{r.email ? <a className="text-brand-700 underline" href={`mailto:${r.email}`}>{r.email}</a> : "—"}</span> },
          { header: "Received", hideOnMobile: true, cell: (r) => <span className="text-xs text-slate-500">{formatDateTime(r.createdAt)}</span> },
        ]}
        actions={(r) => r.status === "open" ? (
          <div className="flex flex-wrap justify-end gap-1">
            {r.display && r.display.status !== "hidden" && <ActionButton action={resolveReportAction} fields={{ id: r.id, hide: "1" }} className="btn-primary btn-sm" reloadOnSuccess confirm={{ title: `Hide ${r.display.name}?`, body: "It's taken off the map right away and the request is marked resolved.", confirmLabel: "Hide display" }}>Hide display</ActionButton>}
            <ActionButton action={resolveReportAction} fields={{ id: r.id }} className="btn-secondary btn-sm" reloadOnSuccess>Mark resolved</ActionButton>
          </div>
        ) : null} />
    </>
  );
}
