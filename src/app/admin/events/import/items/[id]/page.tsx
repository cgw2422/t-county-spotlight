import Link from "next/link";
import { notFound } from "next/navigation";
import { Check, X, ExternalLink, RotateCcw, EyeOff, AlertTriangle, Info, Image as ImageIcon } from "lucide-react";
import { requireStaff } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDateTime } from "@/lib/utils";
import { PageHeader, Card, Notice } from "@/components/admin/page-header";
import { ActionButton } from "@/components/admin/action-button";
import { ActionForm, Submit } from "@/components/admin/action-form";
import { describeRecurrence } from "@/lib/events";
import { outsideAllowed } from "@/lib/outside-county-server";
import type { ImportDraft } from "@/lib/event-import/normalize";
import type { DupResult } from "@/lib/event-import/duplicates";
import { IMPORT_FLAGS, isImportFlag } from "@/lib/event-import/spec";
import { FlagBadge, ReviewStatus } from "../../_components/flag-badge";
import { ItemForm } from "./item-form";
import { applyImportChanges, approveImportItems, rejectImportItems, reopenImportItem } from "../../actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Review imported event" };

export default async function ImportItemPage({ params }: { params: Promise<{ id: string }> }) {
  await requireStaff();
  const { id } = await params;
  const item = await db.eventImportItem.findUnique({
    where: { id },
    include: {
      batch: { include: { apiKey: { select: { name: true, prefix: true } }, createdBy: { select: { name: true, email: true } } } },
      reviewedBy: { select: { name: true, email: true } },
      event: { select: { id: true, slug: true, status: true } },
    },
  });
  if (!item) notFound();
  const d = item.data as unknown as ImportDraft;
  const dup = item.duplicate as unknown as DupResult | null;
  const [categories, business, organization, existing, otherItem, allowOutside] = await Promise.all([
    db.eventCategory.findMany({ orderBy: { sortOrder: "asc" }, select: { id: true, name: true } }),
    d.businessId ? db.business.findUnique({ where: { id: d.businessId }, select: { id: true, name: true, city: true } }) : null,
    d.organizationId ? db.organization.findUnique({ where: { id: d.organizationId }, select: { id: true, name: true, city: true } }) : null,
    dup?.target === "event" ? db.event.findUnique({ where: { id: dup.id }, select: { id: true, title: true, slug: true, status: true, startAt: true, endAt: true, allDay: true, locationName: true, address: true, city: true, isFree: true, price: true, ticketUrl: true, officialUrl: true, sourceUrl: true, recurrence: true, deletedAt: true } }) : null,
    dup?.target === "item" ? db.eventImportItem.findUnique({ where: { id: dup.id }, select: { id: true, title: true, status: true, batchId: true } }) : null,
    outsideAllowed("events"),
  ]);
  const pending = item.status === "PENDING";
  const flag = isImportFlag(item.flag) ? item.flag : "ready";
  const approvable = pending && !item.errors.length && flag !== "canceled";
  const isDupLike = flag === "duplicate" || flag === "update" || flag === "possible_duplicate";
  const info = (item.batch.sourceInfo ?? {}) as { sourceUrl?: string | null; notes?: string | null; fileName?: string | null; client?: string | null };
  const missing = item.warnings.find((w) => w.startsWith("Missing:"));
  const otherWarnings = item.warnings.filter((w) => w !== missing);

  return (
    <>
      <PageHeader
        title={item.title}
        back={{ href: "/admin/events/import/", label: "Import queue" }}
        eyebrow={<div className="flex flex-wrap gap-1.5"><FlagBadge flag={item.flag} /><ReviewStatus status={item.status} /></div>}
        description={<>Row {item.position} of a {item.batch.method} import on {formatDateTime(item.batch.createdAt)}{item.batch.apiKey ? ` (API key “${item.batch.apiKey.name}”)` : item.batch.createdBy ? ` by ${item.batch.createdBy.name || item.batch.createdBy.email}` : ""}.</>}
        actions={
          <>
            {pending && approvable && !isDupLike && (
              <ActionButton action={approveImportItems} fields={{ ids: item.id }} className="btn-primary btn-sm" reloadOnSuccess><Check className="h-4 w-4" /> Approve &amp; publish</ActionButton>
            )}
            {pending && approvable && isDupLike && (
              <ActionButton action={approveImportItems} fields={{ ids: item.id, asNew: "1" }} className="btn-secondary btn-sm" reloadOnSuccess
                confirm={{ title: "Publish as a separate event?", body: "This item looks like an event that's already on the calendar or in the queue. Only continue if it's really a different event.", confirmLabel: "Publish as new event" }}>
                <Check className="h-4 w-4" /> Approve as new event
              </ActionButton>
            )}
            {pending && (
              <ActionButton action={rejectImportItems} fields={{ ids: item.id }} prompt={{ name: "reason", label: "Reason (internal, optional)" }} confirm={{ title: "Reject this imported event?", confirmLabel: "Reject", danger: true }} reloadOnSuccess>
                <X className="h-4 w-4" /> Reject
              </ActionButton>
            )}
            {item.status === "REJECTED" && <ActionButton action={reopenImportItem} fields={{ id: item.id }} reloadOnSuccess><RotateCcw className="h-4 w-4" /> Back to queue</ActionButton>}
            {item.event && <Link href={`/admin/events/${item.event.id}/`} className="btn-secondary btn-sm">Open event</Link>}
          </>
        }
      />

      <div className="mb-4 space-y-3">
        {item.status === "APPROVED" && <Notice tone="success" title="Approved">Published as a new event{item.reviewedBy ? ` by ${item.reviewedBy.name || item.reviewedBy.email}` : ""}{item.reviewedAt ? ` on ${formatDateTime(item.reviewedAt)}` : ""}.</Notice>}
        {item.status === "MERGED" && <Notice tone="success" title="Applied to the existing event">Reviewed{item.reviewedBy ? ` by ${item.reviewedBy.name || item.reviewedBy.email}` : ""}{item.reviewedAt ? ` on ${formatDateTime(item.reviewedAt)}` : ""}.</Notice>}
        {item.status === "REJECTED" && <Notice tone="danger" title="Rejected">{item.rejectionReason || "No reason given."}</Notice>}
        {item.errors.length > 0 && (
          <Notice tone="danger" title="Fix before approving">
            <ul className="list-disc pl-5" data-testid="item-errors">{item.errors.map((e) => <li key={e}>{e}</li>)}</ul>
          </Notice>
        )}
        {missing && <Notice tone="warn" title="Missing information"><span data-testid="item-missing">{missing.replace(/^Missing:\s*/, "")}</span> — it can still be approved, but adding it makes a better listing.</Notice>}
        {otherWarnings.length > 0 && <Notice title="Notes"><ul className="list-disc pl-5">{otherWarnings.map((w) => <li key={w}>{w}</li>)}</ul></Notice>}
        {d.matchNotes.length > 0 && <p className="flex items-start gap-1.5 text-sm text-slate-600"><Info className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />{d.matchNotes.join(" ")}</p>}
      </div>

      {dup && (
        <Card title={`${IMPORT_FLAGS[flag]?.label ?? "Match"}: compare`} className="mb-6" description={IMPORT_FLAGS[flag]?.help}>
          <div className="grid gap-4 md:grid-cols-2" data-testid="dup-compare">
            <div className="rounded-xl border border-slate-200 p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{dup.target === "event" ? "Already on the calendar" : "Already in the import queue"}</p>
              {existing && !existing.deletedAt ? (
                <>
                  <Link href={`/admin/events/${existing.id}/`} className="mt-1 block font-semibold text-brand-700 hover:underline">{existing.title}</Link>
                  <dl className="mt-2 space-y-1 text-sm text-slate-700">
                    <div><dt className="inline text-slate-500">When: </dt><dd className="inline">{formatDateTime(existing.startAt)}{existing.recurrence ? ` · ${describeRecurrence(existing.recurrence)}` : ""}</dd></div>
                    <div><dt className="inline text-slate-500">Where: </dt><dd className="inline">{[existing.locationName, existing.address, existing.city].filter(Boolean).join(", ") || "—"}</dd></div>
                    <div><dt className="inline text-slate-500">Admission: </dt><dd className="inline">{existing.isFree ? "Free" : existing.price || "—"}</dd></div>
                    <div><dt className="inline text-slate-500">Status: </dt><dd className="inline">{existing.status.toLowerCase()}</dd></div>
                    {existing.sourceUrl && <div className="truncate"><dt className="inline text-slate-500">Source: </dt><dd className="inline"><a href={existing.sourceUrl} target="_blank" rel="noopener noreferrer nofollow" className="text-brand-700 hover:underline">{existing.sourceUrl}</a></dd></div>}
                  </dl>
                </>
              ) : otherItem ? (
                <Link href={`/admin/events/import/items/${otherItem.id}/`} className="mt-1 block font-semibold text-brand-700 hover:underline">{otherItem.title}</Link>
              ) : <p className="mt-1 text-sm text-slate-500">{dup.title} (no longer available)</p>}
              <p className="mt-2 text-xs text-slate-500">Why: {dup.reasons.join(", ") || "similar details"}</p>
            </div>
            <div className="rounded-xl border border-slate-200 p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">This import</p>
              {dup.changes.length ? (
                <table className="mt-2 w-full text-sm" data-testid="changes">
                  <thead><tr className="text-left text-xs text-slate-500"><th className="py-1 pr-2 font-medium">Field</th><th className="py-1 pr-2 font-medium">Now</th><th className="py-1 font-medium">Source says</th></tr></thead>
                  <tbody>{dup.changes.map((c) => <tr key={c.field} className="border-t border-slate-100 align-top"><td className="py-1 pr-2 font-medium">{c.label}</td><td className="py-1 pr-2 text-slate-500 line-through decoration-slate-300">{c.from}</td><td className="py-1 font-semibold text-slate-900">{c.to}</td></tr>)}</tbody>
                </table>
              ) : <p className="mt-2 text-sm text-slate-600">{flag === "canceled" ? "The source says this event is canceled." : "No differences in date, time, place, admission or links."}</p>}
            </div>
          </div>
          {pending && existing && !existing.deletedAt && flag === "update" && dup.changes.length > 0 && (
            <ActionForm action={applyImportChanges} className="mt-4 rounded-xl bg-slate-50 p-4">
              <input type="hidden" name="id" value={item.id} />
              <p className="text-sm font-semibold text-slate-800">Update the existing event with:</p>
              <div className="mt-2 flex flex-wrap gap-x-5 gap-y-2">
                {dup.changes.map((c) => <label key={c.field} className="inline-flex items-center gap-2 text-sm"><input type="checkbox" name="fields" value={c.field} defaultChecked className="h-4 w-4 rounded border-slate-300" />{c.label}</label>)}
              </div>
              <p className="mt-2 text-xs text-slate-500">Only the checked fields change. Everything else on the existing event stays as it is.</p>
              <Submit className="btn-primary btn-sm mt-3" pendingText="Updating…">Apply selected changes</Submit>
            </ActionForm>
          )}
          {pending && existing && !existing.deletedAt && flag === "canceled" && existing.status === "PUBLISHED" && (
            <div className="mt-4 flex flex-wrap items-center gap-3 rounded-xl bg-red-50 p-4">
              <p className="text-sm text-red-900">Unpublish the existing event so it leaves the calendar? You can publish it again from the event page.</p>
              <ActionButton action={applyImportChanges} fields={{ id: item.id, mode: "cancel" }} confirm={{ title: "Unpublish the existing event?", body: "It will be hidden from the public calendar.", confirmLabel: "Unpublish", danger: true }} className="btn-danger btn-sm" reloadOnSuccess><EyeOff className="h-4 w-4" /> Unpublish existing event</ActionButton>
            </div>
          )}
        </Card>
      )}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0">
          {pending ? (
            <ItemForm id={item.id} d={d} categories={categories} allowOutside={allowOutside}
              business={business ? { id: business.id, label: business.name, sub: business.city } : null}
              organization={organization ? { id: organization.id, label: organization.name, sub: organization.city } : null} />
          ) : (
            <Card title="Imported details"><pre className="max-h-[32rem] overflow-auto whitespace-pre-wrap break-words text-xs text-slate-700">{JSON.stringify(d, null, 2)}</pre></Card>
          )}
        </div>
        <aside className="min-w-0 space-y-6">
          <Card title="Original source">
            <dl className="space-y-2 text-sm">
              {d.sourceUrl ? <div><dt className="text-slate-500">Source page</dt><dd><a href={d.sourceUrl} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex items-center gap-1 break-all font-medium text-brand-700 hover:underline" data-testid="source-link">{d.sourceUrl} <ExternalLink className="h-3.5 w-3.5 shrink-0" /></a></dd></div> : <p className="text-slate-500">No source URL was sent.</p>}
              {d.officialUrl && <div><dt className="text-slate-500">Official page</dt><dd><a href={d.officialUrl} target="_blank" rel="noopener noreferrer nofollow" className="break-all text-brand-700 hover:underline">{d.officialUrl}</a></dd></div>}
              {d.lastVerified && <div><dt className="text-slate-500">Last verified</dt><dd>{d.lastVerified}</dd></div>}
              {d.externalId && <div><dt className="text-slate-500">External ID</dt><dd className="font-mono text-xs">{d.externalId}</dd></div>}
              <div><dt className="text-slate-500">Import</dt><dd>{item.batch.sourceName ?? info.fileName ?? "—"}{info.sourceUrl ? <> · <a href={info.sourceUrl} target="_blank" rel="noopener noreferrer nofollow" className="text-brand-700 hover:underline">link</a></> : null}{info.notes ? <span className="block text-xs text-slate-500">{info.notes}</span> : null}</dd></div>
            </dl>
            <details className="mt-3">
              <summary className="cursor-pointer text-sm font-semibold text-slate-700">Exactly what was submitted</summary>
              <pre className="mt-2 max-h-80 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-slate-50 p-2 text-xs text-slate-700" data-testid="raw">{JSON.stringify(item.raw, null, 2)}</pre>
            </details>
          </Card>
          {d.imageUrl && (
            <Card title="Image">
              <p className="flex items-start gap-1.5 text-sm text-slate-600"><ImageIcon className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />Event images are often copyrighted. It isn&apos;t downloaded or shown on the site unless you confirm permission in the form.</p>
              <a href={d.imageUrl} target="_blank" rel="noopener noreferrer nofollow" className="mt-2 block break-all text-sm text-brand-700 hover:underline">{d.imageUrl}</a>
            </Card>
          )}
          {flag === "invalid" && <p className="flex items-start gap-1.5 text-sm text-slate-600"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />Correct the fields and save — the event is checked again right away.</p>}
        </aside>
      </div>
    </>
  );
}
