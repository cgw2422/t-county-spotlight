import Link from "next/link";
import { Plus } from "lucide-react";
import type { Prisma } from "@/generated/prisma/client";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { PageHeader } from "@/components/admin/page-header";
import { DataTable } from "@/components/admin/data-table";
import { LinkTabs } from "@/components/admin/tabs";
import { EmptyState } from "@/components/ui/empty-state";
import { formatDateTime } from "@/lib/utils";
import { INQUIRY_SOURCE_LABEL, INQUIRY_STATUSES, INQUIRY_STATUS_BADGE, INQUIRY_STATUS_LABEL, isOneOf, INQUIRY_SOURCES } from "@/lib/sponsorships/shared";
import { ensureSponsorshipSetup } from "@/lib/sponsorships/server";
import { spGet, type SP } from "../../_lib/list";

export const dynamic = "force-dynamic";
export const metadata = { title: "Sponsor inquiries" };
const tomorrow = () => new Date(Date.now() + 86400_000);

export default async function InquiriesPage({ searchParams }: { searchParams: Promise<SP> }) {
  await requireAdmin();
  await ensureSponsorshipSetup();
  const sp = await searchParams;
  const status = spGet(sp, "status");
  const resource = spGet(sp, "resource");
  const due = spGet(sp, "due") === "1";
  const where: Prisma.SponsorshipInquiryWhereInput = {
    ...(isOneOf(INQUIRY_STATUSES, status) ? { status } : status === "open" || !status ? { status: { notIn: ["won", "declined"] } } : {}),
    ...(resource ? { resource: { key: resource } } : {}),
    ...(due ? { followUpAt: { lte: tomorrow() } } : {}),
  };
  const [rows, counts, resources] = await Promise.all([
    db.sponsorshipInquiry.findMany({ where, orderBy: [{ followUpAt: { sort: "asc", nulls: "last" } }, { createdAt: "desc" }], take: 300, include: { resource: { select: { name: true } }, level: { select: { name: true } } } }),
    db.sponsorshipInquiry.groupBy({ by: ["status"], where: resource ? { resource: { key: resource } } : {}, _count: { _all: true } }),
    db.sponsorshipResource.findMany({ orderBy: { sortOrder: "asc" }, select: { key: true, name: true } }),
  ]);
  const now = tomorrow();
  const c = (s: string) => counts.find((x) => x.status === s)?._count._all ?? 0;
  const href = (s: string) => `/admin/sponsorships/inquiries/?status=${s}${resource ? `&resource=${resource}` : ""}`;
  return (
    <>
      <PageHeader title="Sponsor inquiries" back={{ href: "/admin/sponsorships/", label: "Sponsorships" }} description="Your sales pipeline: website inquiries and leads you add from calls, Facebook messages or conversations."
        actions={<Link href="/admin/sponsorships/inquiries/new/" className="btn-primary btn-sm"><Plus className="h-4 w-4" /> Add a lead</Link>} />
      <LinkTabs className="mb-3" items={[
        { label: "Open", href: href("open"), active: !status || status === "open", count: INQUIRY_STATUSES.filter((s) => s !== "won" && s !== "declined").reduce((t, s) => t + c(s), 0) },
        ...INQUIRY_STATUSES.map((s) => ({ label: INQUIRY_STATUS_LABEL[s], href: href(s), active: status === s, count: c(s) })),
        { label: "All", href: href("all"), active: status === "all" },
      ]} />
      <form method="get" className="mb-4 flex flex-wrap items-end gap-2">
        {status && <input type="hidden" name="status" value={status} />}
        <label className="block"><span className="mb-1 block text-xs font-medium text-slate-600">Community resource</span><select name="resource" defaultValue={resource} className="input"><option value="">All</option>{resources.map((r) => <option key={r.key} value={r.key}>{r.name}</option>)}</select></label>
        <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" name="due" value="1" defaultChecked={due} className="h-4 w-4" /> Follow-up due</label>
        <button className="btn-secondary btn-sm">Filter</button>
      </form>
      <DataTable rows={rows} rowKey={(r) => r.id} empty={<EmptyState title="No inquiries here" />}
        columns={[
          { header: "Business", primary: true, cell: (r) => <div><Link className="font-semibold text-brand-700 hover:underline" href={`/admin/sponsorships/inquiries/${r.id}/`}>{r.businessName}</Link><span className="block text-xs text-slate-500">{r.contactName} · {isOneOf(INQUIRY_SOURCES, r.source) ? INQUIRY_SOURCE_LABEL[r.source] : r.source}</span></div> },
          { header: "Resource", cell: (r) => <span className="text-sm">{r.resource?.name ?? "—"}{r.level && <span className="block text-xs text-slate-500">{r.level.name}</span>}</span> },
          { header: "Status", cell: (r) => <span className={isOneOf(INQUIRY_STATUSES, r.status) ? INQUIRY_STATUS_BADGE[r.status] : "badge-gray"}>{isOneOf(INQUIRY_STATUSES, r.status) ? INQUIRY_STATUS_LABEL[r.status] : r.status}</span> },
          { header: "Follow up", cell: (r) => <span className={`text-sm ${r.followUpAt && r.followUpAt < now ? "font-semibold text-red-700" : ""}`}>{r.followUpAt ? r.followUpAt.toISOString().slice(0, 10) : "—"}</span> },
          { header: "Received", hideOnMobile: true, cell: (r) => <span className="text-xs text-slate-500">{formatDateTime(r.createdAt)}</span> },
        ]} />
    </>
  );
}
