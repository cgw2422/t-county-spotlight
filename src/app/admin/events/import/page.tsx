import Link from "next/link";
import { Upload, Inbox, CopyX, CircleAlert, Sparkles, ClipboardList } from "lucide-react";
import type { Prisma } from "@/generated/prisma/client";
import { requireStaff } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDateTime } from "@/lib/utils";
import { fromDateInput } from "@/lib/utils";
import { PageHeader, Notice } from "@/components/admin/page-header";
import { ListToolbar } from "@/components/admin/list-toolbar";
import { Pagination } from "@/components/admin/data-table";
import { ActionButton } from "@/components/admin/action-button";
import { EmptyState } from "@/components/ui/empty-state";
import { COMMUNITIES } from "@/lib/my-t-county-shared";
import { OUTSIDE_COUNTY, OUTSIDE_COUNTY_LABEL } from "@/lib/outside-county";
import { FLAG_ORDER, IMPORT_FLAGS, isImportFlag } from "@/lib/event-import/spec";
import { queueSummary } from "@/lib/event-import/service";
import type { DupResult } from "@/lib/event-import/duplicates";
import type { ImportDraft } from "@/lib/event-import/normalize";
import { pageParams, spGet, type SP } from "../../_lib/list";
import { ImportNav } from "./_components/nav";
import { QueueTable, type QueueRow } from "./_components/queue-table";
import { rejectAllDuplicates } from "./actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Event import queue" };

const METHOD = { CSV: "CSV", JSON: "JSON", API: "API" } as const;

function when(d: ImportDraft, startAt: Date | null) {
  if (!startAt) return d.startDate ? d.startDate : "No date";
  const day = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", weekday: "short", month: "short", day: "numeric", year: "numeric" }).format(startAt);
  return d.allDay ? `${day} · All day` : formatDateTime(startAt);
}

export default async function ImportQueuePage({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireStaff();
  const sp = await searchParams;
  const q = spGet(sp, "q"), flag = spGet(sp, "flag"), community = spGet(sp, "community"), category = spGet(sp, "category");
  const from = spGet(sp, "from"), to = spGet(sp, "to"), batchId = spGet(sp, "batch");
  const status = spGet(sp, "status") || "pending";
  const { page, take, skip, perPage } = pageParams(sp, 50);
  const fromAt = /^\d{4}-\d{2}-\d{2}$/.test(from) ? fromDateInput(`${from}T00:00`) : null;
  const toAt = /^\d{4}-\d{2}-\d{2}$/.test(to) ? fromDateInput(`${to}T23:59`) : null;

  const where: Prisma.EventImportItemWhereInput = {
    ...(status === "all" ? {} : { status: ({ pending: "PENDING", approved: "APPROVED", rejected: "REJECTED", merged: "MERGED" } as const)[status] ?? "PENDING" }),
    ...(isImportFlag(flag) ? { flag } : {}),
    ...(community === OUTSIDE_COUNTY ? { outsideCounty: true } : community ? { city: community, outsideCounty: false } : {}),
    ...(category === "none" ? { categoryId: null } : category ? { categoryId: category } : {}),
    ...(fromAt || toAt ? { startAt: { ...(fromAt ? { gte: fromAt } : {}), ...(toAt ? { lte: toAt } : {}) } } : {}),
    ...(batchId ? { batchId } : {}),
    ...(q ? { OR: [{ title: { contains: q, mode: "insensitive" } }, { city: { contains: q, mode: "insensitive" } }, { externalId: { contains: q, mode: "insensitive" } }] } : {}),
  };
  const [items, total, summary, categories, batch] = await Promise.all([
    db.eventImportItem.findMany({
      where, skip, take,
      orderBy: status === "pending" ? [{ startAt: "asc" }, { position: "asc" }] : [{ updatedAt: "desc" }],
      include: { batch: { select: { method: true, createdAt: true, sourceName: true } }, event: { select: { id: true } } },
    }),
    db.eventImportItem.count({ where }),
    queueSummary(batchId ? { batchId } : {}),
    db.eventCategory.findMany({ orderBy: { sortOrder: "asc" }, select: { id: true, name: true } }),
    batchId ? db.eventImportBatch.findUnique({ where: { id: batchId }, include: { apiKey: { select: { name: true } }, createdBy: { select: { name: true, email: true } } } }) : null,
  ]);
  const catName = new Map(categories.map((c) => [c.id, c.name]));
  const rows: QueueRow[] = items.map((i) => {
    const d = i.data as unknown as ImportDraft;
    const dup = i.duplicate as unknown as DupResult | null;
    const missing = i.warnings.find((w) => w.startsWith("Missing:"));
    return {
      id: i.id, title: i.title, when: when(d, i.startAt),
      community: i.city ? (i.outsideCounty && d.state ? `${i.city}, ${d.state}` : i.city) : null,
      category: i.categoryId ? catName.get(i.categoryId) ?? null : null,
      flag: i.flag, status: i.status,
      issue: i.errors[0] ?? missing ?? null, issueKind: i.errors.length ? "error" : missing ? "missing" : null,
      dup: dup ? {
        title: dup.title,
        when: formatDateTime(new Date(dup.startAt)),
        href: dup.target === "event" ? `/admin/events/${dup.id}/` : `/admin/events/import/items/${dup.id}/`,
        kind: dup.kind, reasons: dup.reasons.slice(0, 3),
      } : null,
      sourceUrl: d.sourceUrl ?? d.officialUrl ?? null,
      batch: `${METHOD[i.batch.method]} · ${formatDateTime(i.batch.createdAt)}${i.batch.sourceName ? ` · ${i.batch.sourceName}` : ""}`,
      approvable: i.status === "PENDING" && (i.flag === "ready" || i.flag === "needs_info"),
      eventHref: i.event ? `/admin/events/${i.event.id}/` : null,
    };
  });
  const by = summary.by;
  const n = (k: keyof typeof IMPORT_FLAGS) => by[k] ?? 0;
  const link = (params: Record<string, string>) => `/admin/events/import/?${new URLSearchParams({ ...(batchId ? { batch: batchId } : {}), ...params }).toString()}`;
  const stats = [
    { label: "New events", value: n("ready") + n("needs_info"), hint: `${n("ready")} ready · ${n("needs_info")} missing info`, icon: Sparkles, href: link({ flag: "ready" }), tone: "text-emerald-700 bg-emerald-50" },
    { label: "Duplicates", value: n("duplicate") + n("possible_duplicate"), hint: `${n("duplicate")} exact · ${n("possible_duplicate")} possible`, icon: CopyX, href: link({ flag: "duplicate" }), tone: "text-amber-700 bg-amber-50" },
    { label: "Validation errors", value: n("invalid"), hint: "Fix or reject", icon: CircleAlert, href: link({ flag: "invalid" }), tone: "text-red-700 bg-red-50" },
    { label: "Needs review", value: n("update") + n("canceled") + n("needs_info"), hint: `${n("update")} changed · ${n("canceled")} canceled · ${n("needs_info")} missing info`, icon: ClipboardList, href: link({ flag: "update" }), tone: "text-brand-700 bg-brand-50" },
  ];
  const imported = spGet(sp, "imported") === "1";
  const REVIEW_STATUSES = [{ key: "pending", label: "Waiting for review" }, { key: "approved", label: "Approved" }, { key: "merged", label: "Applied to existing" }, { key: "rejected", label: "Rejected" }, { key: "all", label: "All" }];
  const statusLink = (k: string) => {
    const p = new URLSearchParams();
    for (const [key, v] of Object.entries({ q, flag, community, category, from, to, batch: batchId })) if (v) p.set(key, v);
    if (k !== "pending") p.set("status", k);
    const qs = p.toString();
    return `/admin/events/import/${qs ? `?${qs}` : ""}`;
  };

  return (
    <>
      <PageHeader
        title="Event import"
        back={{ href: "/admin/events/", label: "Events" }}
        description="Events from CSV and JSON files and the import API wait here. Nothing is published until you approve it."
        actions={<Link href="/admin/events/import/new/" className="btn-primary"><Upload className="h-4 w-4" /> Import events</Link>}
      />
      <ImportNav active="queue" isAdmin={user.role === "ADMIN"} pending={summary.total} />

      {imported && batch && (
        <div className="mb-4"><Notice tone={batch.submitted ? "success" : "danger"} title="Import received">
          {batch.submitted} event{batch.submitted === 1 ? "" : "s"} read: {batch.imported} new, {batch.duplicates} duplicate or similar, {batch.invalid} with validation errors, {batch.needsReview} needing review. Nothing has been published.
          {batch.errors.length > 0 && <span className="mt-1 block">{batch.errors.join(" ")}</span>}
        </Notice></div>
      )}
      {batch && !imported && (
        <div className="mb-4"><Notice title={`Showing one import: ${METHOD[batch.method]} · ${formatDateTime(batch.createdAt)}`}>
          {batch.sourceName ?? "No source name"}{batch.apiKey ? ` · API key “${batch.apiKey.name}”` : batch.createdBy ? ` · by ${batch.createdBy.name || batch.createdBy.email}` : ""}. <Link href="/admin/events/import/" className="font-semibold text-brand-700 hover:underline">Show the whole queue</Link>
        </Notice></div>
      )}

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4" data-testid="import-summary">
        {stats.map((s) => (
          <Link key={s.label} href={s.href} className="card flex items-start gap-3 p-4 hover:border-brand-200">
            <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-lg ${s.tone}`}><s.icon className="h-5 w-5" aria-hidden /></span>
            <span className="min-w-0">
              <span className="block text-xs font-medium text-slate-500">{s.label}</span>
              <span className="block text-2xl font-bold text-navy-950" data-testid={`stat-${s.label.toLowerCase().replace(/\s+/g, "-")}`}>{s.value}</span>
              <span className="block truncate text-xs text-slate-500">{s.hint}</span>
            </span>
          </Link>
        ))}
      </div>

      <div className="card overflow-hidden">
        <nav aria-label="Review status" className="flex gap-1 overflow-x-auto border-b border-slate-100 px-3 pt-3 sm:px-4" data-testid="status-pills">
          {REVIEW_STATUSES.map((t) => (
            <Link key={t.key} href={statusLink(t.key)} aria-current={status === t.key ? "page" : undefined}
              className={`whitespace-nowrap rounded-t-lg px-3 py-2 text-sm font-semibold ${status === t.key ? "bg-navy-900 text-white" : "text-slate-600 hover:bg-slate-100"}`}>{t.label}</Link>
          ))}
        </nav>
        <ListToolbar
          placeholder="Search name, community or external ID…"
          filters={[
            { name: "flag", label: "Import status", options: FLAG_ORDER.map((f) => ({ value: f, label: IMPORT_FLAGS[f].label })) },
            { name: "community", label: "Community", options: [...COMMUNITIES.map((c) => ({ value: c.name, label: c.name })), { value: OUTSIDE_COUNTY, label: OUTSIDE_COUNTY_LABEL }] },
            { name: "category", label: "Category", options: [{ value: "none", label: "No category" }, ...categories.map((c) => ({ value: c.id, label: c.name }))] },
          ]}
        />
        <form className="flex flex-wrap items-end gap-2 border-b border-slate-100 px-3 pb-3 sm:px-4" method="get" aria-label="Date range">
          {Object.entries({ q, flag, community, category, batch: batchId, status: spGet(sp, "status") }).filter(([, v]) => v).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
          <label className="text-sm"><span className="label">From</span><input type="date" name="from" defaultValue={from} className="input" /></label>
          <label className="text-sm"><span className="label">To</span><input type="date" name="to" defaultValue={to} className="input" /></label>
          <button className="btn-secondary">Apply dates</button>
          {(from || to) && <Link href={link({ ...(flag ? { flag } : {}), ...(status !== "pending" ? { status } : {}) })} className="btn-ghost">Clear dates</Link>}
          {n("duplicate") > 0 && status === "pending" && (
            <div className="ml-auto">
              <ActionButton action={rejectAllDuplicates} fields={batchId ? { batch: batchId } : {}} confirm={{ title: `Reject ${n("duplicate")} exact duplicate${n("duplicate") === 1 ? "" : "s"}?`, body: "Only items flagged as exact duplicates are rejected. Possible duplicates stay for review.", confirmLabel: "Reject duplicates", danger: true }} className="btn-secondary">
                <CopyX className="h-4 w-4" /> Reject all exact duplicates
              </ActionButton>
            </div>
          )}
        </form>
        {rows.length ? <QueueTable rows={rows} /> : (
          <div className="p-4 sm:p-6">
            <EmptyState icon={Inbox} title={status === "pending" ? "Nothing waiting for review" : "No imported events match"}>
              <Link href="/admin/events/import/new/" className="font-semibold text-brand-700">Import a CSV or JSON file</Link>
            </EmptyState>
          </div>
        )}
        <Pagination total={total} page={page} perPage={perPage} basePath="/admin/events/import/" params={sp} />
      </div>
    </>
  );
}
