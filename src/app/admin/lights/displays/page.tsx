import Link from "next/link";
import { Plus } from "lucide-react";
import type { Prisma } from "@/generated/prisma/client";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { PageHeader, Notice } from "@/components/admin/page-header";
import { DataTable } from "@/components/admin/data-table";
import { LinkTabs } from "@/components/admin/tabs";
import { ActionButton } from "@/components/admin/action-button";
import { EmptyState } from "@/components/ui/empty-state";
import { formatDateTime } from "@/lib/utils";
import { getLightsSettings } from "@/lib/lights/server";
import { CATEGORIES, CATEGORY_SHORT, PERMISSION_LABEL, PERMISSION_STATUSES, STATUS_LABEL, STATUSES, isOneOf, publishBlocker } from "@/lib/lights/shared";
import { spGet, type SP } from "../../_lib/list";
import { OUTSIDE_COUNTY, OUTSIDE_COUNTY_LABEL, placeLabel } from "@/lib/outside-county";
import { reactivateAction, setDisplayStatusAction, toggleFeaturedAction } from "../actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Christmas light displays" };

export default async function LightDisplaysPage({ searchParams }: { searchParams: Promise<SP> }) {
  await requireAdmin();
  const sp = await searchParams;
  const settings = await getLightsSettings();
  const tab = spGet(sp, "status") || "pending";
  const q = spGet(sp, "q").slice(0, 100);
  const category = spGet(sp, "category");
  const area = spGet(sp, "area"); // "" | "county" | "outside"
  const permission = tab === "permission";
  const where: Prisma.LightDisplayWhereInput = {
    ...(permission ? { status: "pending", category: "residential", relationship: "nominating", permissionStatus: { notIn: ["confirmed", "publicly_advertised"] } }
      : tab === "all" ? {} : isOneOf(STATUSES, tab) ? { status: tab } : {}),
    ...(isOneOf(CATEGORIES, category) ? { category } : {}),
    ...(area === "outside" ? { outsideCounty: true } : area === "county" ? { outsideCounty: false } : {}),
    ...(q ? { OR: [{ name: { contains: q, mode: "insensitive" } }, { community: { contains: q, mode: "insensitive" } }, { address: { contains: q, mode: "insensitive" } }] } : {}),
  };
  const [rows, counts, needsPermission] = await Promise.all([
    db.lightDisplay.findMany({ where, orderBy: [{ featured: "desc" }, { updatedAt: "desc" }], take: 300 }),
    db.lightDisplay.groupBy({ by: ["status"], _count: { _all: true } }),
    db.lightDisplay.count({ where: { status: "pending", category: "residential", relationship: "nominating", permissionStatus: { notIn: ["confirmed", "publicly_advertised"] } } }),
  ]);
  const count = (s: string) => counts.find((c) => c.status === s)?._count._all ?? 0;
  const href = (s: string) => `/admin/lights/displays/?status=${s}`;
  const archivedSeasons = tab === "archived" ? [...new Set(rows.map((r) => r.season))].sort((a, b) => b - a) : [];
  return (
    <>
      <PageHeader title="Christmas light displays" back={{ href: "/admin/lights/", label: "Christmas Lights" }}
        description={`Showing the ${settings.season} season on /lights/. Public submissions arrive here awaiting review; nothing is published without approval.`}
        actions={<Link href="/admin/lights/displays/new/" className="btn-primary btn-sm"><Plus className="h-4 w-4" /> Add display</Link>} />
      {spGet(sp, "deleted") && <div className="mb-4"><Notice tone="success" title="Deleted">The display was deleted.</Notice></div>}
      <LinkTabs className="mb-3" items={[
        { label: "Awaiting review", href: href("pending"), active: tab === "pending", count: count("pending") },
        { label: "Needs permission", href: href("permission"), active: permission, count: needsPermission },
        { label: "Published", href: href("published"), active: tab === "published", count: count("published") },
        { label: "Archived", href: href("archived"), active: tab === "archived", count: count("archived") },
        { label: "Hidden", href: href("hidden"), active: tab === "hidden", count: count("hidden") },
        { label: "Rejected", href: href("rejected"), active: tab === "rejected", count: count("rejected") },
        { label: "All", href: href("all"), active: tab === "all" },
      ]} />
      <form method="get" className="mb-4 flex flex-wrap items-end gap-2">
        <input type="hidden" name="status" value={tab} />
        <label className="block"><span className="mb-1 block text-xs font-medium text-slate-600">Search</span><input name="q" defaultValue={q} className="input" placeholder="Name, town or address" /></label>
        <label className="block"><span className="mb-1 block text-xs font-medium text-slate-600">Type</span><select name="category" defaultValue={category} className="input"><option value="">All</option>{CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY_SHORT[c]}</option>)}</select></label>
        <label className="block"><span className="mb-1 block text-xs font-medium text-slate-600">Area</span><select name="area" defaultValue={area} className="input" data-testid="admin-area"><option value="">All areas</option><option value="county">Tuscarawas County</option><option value={OUTSIDE_COUNTY}>{OUTSIDE_COUNTY_LABEL}</option></select></label>
        <button className="btn-secondary btn-sm">Filter</button>
      </form>
      {archivedSeasons.length > 0 && (
        <div className="mb-4 flex flex-wrap gap-2">
          {archivedSeasons.map((y) => <ActionButton key={y} action={reactivateAction} fields={{ fromSeason: String(y) }} className="btn-secondary btn-sm" reloadOnSuccess
            confirm={{ title: `Bring back all archived ${y} displays?`, body: `They return to “Awaiting review” for the ${settings.season} season so you can verify each is running again before publishing. Loves restart for the new season.`, confirmLabel: "Reactivate" }}>Reactivate all from {y}</ActionButton>)}
        </div>
      )}
      <DataTable rows={rows} rowKey={(r) => r.id}
        empty={<EmptyState title="Nothing here">{tab === "pending" ? "No submissions are waiting." : "No displays match."}</EmptyState>}
        columns={[
          { header: "Display", primary: true, cell: (r) => <div><Link href={`/admin/lights/displays/${r.id}/`} className="font-semibold text-brand-700 hover:underline">{r.name}</Link>{r.featured && <span className="badge-amber ml-1">Featured</span>}<span className="block text-xs text-slate-500">{isOneOf(CATEGORIES, r.category) ? CATEGORY_SHORT[r.category] : r.category} · {placeLabel(r)}{r.outsideCounty && <span className="badge-blue ml-1" data-testid="outside-badge">{OUTSIDE_COUNTY_LABEL}</span>} · {r.season}</span></div> },
          { header: "Status", cell: (r) => <div className="space-y-1"><span className={r.status === "published" ? "badge-green" : r.status === "pending" ? "badge-amber" : r.status === "rejected" ? "badge-red" : "badge-gray"}>{isOneOf(STATUSES, r.status) ? STATUS_LABEL[r.status] : r.status}</span>
            <span className="block text-xs text-slate-500">{isOneOf(PERMISSION_STATUSES, r.permissionStatus) ? PERMISSION_LABEL[r.permissionStatus] : r.permissionStatus}{r.latitude == null ? " · no pin" : ""}</span></div> },
          { header: "Source", hideOnMobile: true, cell: (r) => <span className="text-xs text-slate-600">{r.origin === "submission" ? `Submission${r.relationship === "nominating" ? " (nominated)" : ""}` : "Admin"}<span className="block text-slate-500">{formatDateTime(r.createdAt)}</span></span> },
          { header: "Loves", align: "right", cell: (r) => <span className="text-sm">{r.loveCount}</span> },
        ]}
        actions={(r) => (
          <div className="flex flex-wrap justify-end gap-1">
            {r.status !== "published" && r.status !== "archived" && !publishBlocker(r) && <ActionButton action={setDisplayStatusAction} fields={{ ids: r.id, status: "published" }} className="btn-primary btn-sm" reloadOnSuccess>Publish</ActionButton>}
            {r.status === "archived" && <ActionButton action={reactivateAction} fields={{ ids: r.id }} className="btn-secondary btn-sm" reloadOnSuccess>Reactivate</ActionButton>}
            {r.status === "published" && <ActionButton action={toggleFeaturedAction} fields={{ id: r.id }} className="btn-ghost btn-sm" reloadOnSuccess>{r.featured ? "Unfeature" : "Feature"}</ActionButton>}
            <Link href={`/admin/lights/displays/${r.id}/`} className="btn-ghost btn-sm">Edit</Link>
          </div>
        )} />
    </>
  );
}
