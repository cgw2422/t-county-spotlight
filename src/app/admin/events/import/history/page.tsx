import Link from "next/link";
import { History } from "lucide-react";
import { requireStaff } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDateTime } from "@/lib/utils";
import { PageHeader } from "@/components/admin/page-header";
import { DataTable, Pagination } from "@/components/admin/data-table";
import { EmptyState } from "@/components/ui/empty-state";
import { pageParams, type SP } from "../../../_lib/list";
import { ImportNav } from "../_components/nav";

export const dynamic = "force-dynamic";
export const metadata = { title: "Event import history" };

export default async function ImportHistoryPage({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireStaff();
  const sp = await searchParams;
  const { page, take, skip, perPage } = pageParams(sp, 30);
  const [batches, total] = await Promise.all([
    db.eventImportBatch.findMany({ orderBy: { createdAt: "desc" }, skip, take, include: { apiKey: { select: { name: true, prefix: true } }, createdBy: { select: { name: true, email: true } } } }),
    db.eventImportBatch.count(),
  ]);
  const ids = batches.map((b) => b.id);
  const reviewed = ids.length ? await db.eventImportItem.groupBy({ by: ["batchId", "status"], where: { batchId: { in: ids } }, _count: { _all: true } }) : [];
  const count = (id: string, s: string) => reviewed.find((r) => r.batchId === id && r.status === s)?._count._all ?? 0;
  return (
    <>
      <PageHeader title="Import history" back={{ href: "/admin/events/", label: "Events" }} description="Every CSV, JSON and API import, with what was submitted, what came of it and where it came from." />
      <ImportNav active="history" isAdmin={user.role === "ADMIN"} />
      <div className="card overflow-hidden">
        <DataTable
          rows={batches}
          rowKey={(b) => b.id}
          empty={<EmptyState icon={History} title="No imports yet"><Link href="/admin/events/import/new/" className="font-semibold text-brand-700">Import events</Link></EmptyState>}
          columns={[
            {
              header: "Import", primary: true, className: "min-w-[220px]",
              cell: (b) => {
                const info = (b.sourceInfo ?? {}) as { sourceUrl?: string | null; notes?: string | null; fileName?: string | null; client?: string | null };
                return (
                  <div data-testid="history-row">
                    <Link href={`/admin/events/import/?batch=${b.id}&status=all`} className="font-semibold text-slate-900 hover:text-brand-700">{formatDateTime(b.createdAt)}</Link>
                    <span className="badge-gray ml-2">{b.method}</span>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {b.apiKey ? `API key “${b.apiKey.name}” (${b.apiKey.prefix})` : b.createdBy ? b.createdBy.name || b.createdBy.email : "—"}
                      {b.sourceName ? ` · ${b.sourceName}` : ""}{info.fileName && info.fileName !== b.sourceName ? ` · ${info.fileName}` : ""}
                    </p>
                    {info.sourceUrl && /^https?:\/\//.test(info.sourceUrl) && <a href={info.sourceUrl} target="_blank" rel="noopener noreferrer nofollow" className="block truncate text-xs text-brand-700 hover:underline">{info.sourceUrl}</a>}
                    {info.notes && <p className="text-xs text-slate-500">{info.notes}</p>}
                    {b.errors.length > 0 && <p className="mt-1 text-xs text-red-700">{b.errors.join(" ")}</p>}
                  </div>
                );
              },
            },
            { header: "Submitted", align: "right", cell: (b) => b.submitted },
            { header: "Imported", align: "right", cell: (b) => <span title="New events queued (ready or missing info)">{b.imported}</span> },
            { header: "Duplicates", align: "right", cell: (b) => b.duplicates },
            { header: "Validation errors", align: "right", cell: (b) => <span className={b.invalid ? "font-semibold text-red-700" : ""}>{b.invalid}</span> },
            { header: "Approved", align: "right", cell: (b) => count(b.id, "APPROVED") + count(b.id, "MERGED") },
            { header: "Rejected", align: "right", cell: (b) => count(b.id, "REJECTED") },
            { header: "Waiting", align: "right", cell: (b) => count(b.id, "PENDING") },
          ]}
        />
        <Pagination total={total} page={page} perPage={perPage} basePath="/admin/events/import/history/" params={sp} />
      </div>
    </>
  );
}
