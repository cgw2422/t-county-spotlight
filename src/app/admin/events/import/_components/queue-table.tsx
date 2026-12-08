"use client";
import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, X, Loader2, ExternalLink, Copy, AlertTriangle, CalendarDays, MapPin } from "lucide-react";
import { toast } from "@/components/admin/toast";
import { FlagBadge, ReviewStatus } from "./flag-badge";
import { approveImportItems, rejectImportItems } from "../actions";

export type QueueRow = {
  id: string;
  title: string;
  when: string;
  community: string | null;
  category: string | null;
  flag: string;
  status: string;
  /** First validation error, or the missing-information list. */
  issue: string | null;
  issueKind: "error" | "missing" | null;
  dup: { title: string; when: string; href: string; kind: string; reasons: string[] } | null;
  sourceUrl: string | null;
  batch: string;
  approvable: boolean;
  eventHref: string | null;
};

/** Review queue with row selection, "select all valid" and bulk approve / reject. */
export function QueueTable({ rows }: { rows: QueueRow[] }) {
  const router = useRouter();
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [pending, start] = useTransition();
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");
  const pendingRows = useMemo(() => rows.filter((r) => r.status === "PENDING"), [rows]);
  const validIds = useMemo(() => pendingRows.filter((r) => r.approvable).map((r) => r.id), [pendingRows]);
  const selected = [...sel].filter((id) => pendingRows.some((r) => r.id === id));
  const toggle = (id: string) => setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const allChecked = pendingRows.length > 0 && pendingRows.every((r) => sel.has(r.id));

  const run = (kind: "approve" | "reject", ids: string[]) => start(async () => {
    const fd = new FormData();
    ids.forEach((id) => fd.append("ids", id));
    if (kind === "reject") fd.set("reason", reason);
    const r = await (kind === "approve" ? approveImportItems : rejectImportItems)(null, fd);
    if (r?.error) toast(r.error, "error"); else if (r?.message) toast(r.message);
    if (!r?.error) { setSel(new Set()); setRejecting(false); setReason(""); }
    router.refresh();
  });

  if (!rows.length) return null;
  return (
    <div>
      {pendingRows.length > 0 && (
        <div className="sticky top-14 z-10 flex flex-wrap items-center gap-2 border-b border-slate-200 bg-white/95 px-4 py-3 backdrop-blur" data-testid="bulk-bar">
          <label className="inline-flex min-h-9 items-center gap-2 text-sm font-medium text-slate-700">
            <input type="checkbox" className="h-4 w-4 rounded border-slate-300" checked={allChecked} onChange={() => setSel(allChecked ? new Set() : new Set(pendingRows.map((r) => r.id)))} aria-label="Select all on this page" />
            {selected.length ? `${selected.length} selected` : "Select"}
          </label>
          <button type="button" className="btn-secondary btn-sm" onClick={() => setSel(new Set(validIds))} disabled={!validIds.length} data-testid="select-valid">
            Select all valid ({validIds.length})
          </button>
          <div className="ml-auto flex flex-wrap gap-2">
            <button type="button" className="btn-primary btn-sm" disabled={pending || !selected.length} onClick={() => run("approve", selected)} data-testid="bulk-approve">
              {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />} Approve selected
            </button>
            <button type="button" className="btn-secondary btn-sm" disabled={pending || !selected.length} onClick={() => setRejecting((v) => !v)} data-testid="bulk-reject">
              <X className="h-4 w-4" /> Reject selected
            </button>
          </div>
          {rejecting && selected.length > 0 && (
            <div className="flex w-full flex-col gap-2 rounded-lg bg-slate-50 p-3 sm:flex-row sm:items-center">
              <label htmlFor="bulk-reason" className="text-sm font-medium text-slate-700">Reason (optional, internal)</label>
              <input id="bulk-reason" className="input min-w-0 flex-1" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} placeholder="e.g. Not in our area" />
              <button type="button" className="btn-danger btn-sm" disabled={pending} onClick={() => run("reject", selected)} data-testid="bulk-reject-confirm">Reject {selected.length}</button>
            </div>
          )}
          <p className="w-full text-xs text-slate-500">Approving publishes the event on the calendar. Items with errors, duplicates or changes can&apos;t be bulk-approved — open them to review.</p>
        </div>
      )}
      <ul className="divide-y divide-slate-100" data-testid="queue-list">
        {rows.map((r) => (
          <li key={r.id} className="flex gap-3 px-4 py-3.5 hover:bg-slate-50/70" data-testid="queue-row" data-flag={r.flag} data-status={r.status}>
            <div className="pt-1">
              {r.status === "PENDING"
                ? <input type="checkbox" className="h-4 w-4 rounded border-slate-300" checked={sel.has(r.id)} onChange={() => toggle(r.id)} aria-label={`Select ${r.title}`} />
                : <span className="block h-4 w-4" />}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <Link href={`/admin/events/import/items/${r.id}/`} className="font-semibold text-slate-900 hover:text-brand-700">{r.title}</Link>
                <FlagBadge flag={r.flag} short />
                {r.status !== "PENDING" && <ReviewStatus status={r.status} />}
              </div>
              <p className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-sm text-slate-600">
                <span className="inline-flex items-center gap-1"><CalendarDays className="h-3.5 w-3.5 text-slate-400" aria-hidden />{r.when}</span>
                {r.community && <span className="inline-flex items-center gap-1"><MapPin className="h-3.5 w-3.5 text-slate-400" aria-hidden />{r.community}</span>}
                {r.category && <span>{r.category}</span>}
                <span className="text-slate-400">{r.batch}</span>
              </p>
              {r.issue && (
                <p className={`mt-1 flex items-start gap-1 text-sm ${r.issueKind === "error" ? "text-red-700" : "text-slate-600"}`}>
                  <AlertTriangle className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${r.issueKind === "error" ? "text-red-500" : "text-amber-500"}`} aria-hidden />{r.issue}
                </p>
              )}
              {r.dup && (
                <p className="mt-1 flex items-start gap-1 text-sm text-slate-700" data-testid="dup-preview">
                  <Copy className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500" aria-hidden />
                  <span>Matches <Link href={r.dup.href} className="font-medium text-brand-700 hover:underline">{r.dup.title}</Link> · {r.dup.when}{r.dup.reasons.length ? <span className="text-slate-500"> ({r.dup.reasons.join(", ")})</span> : null}</span>
                </p>
              )}
            </div>
            <div className="flex shrink-0 flex-col items-end gap-1.5 sm:flex-row sm:items-start">
              {r.sourceUrl && <a href={r.sourceUrl} target="_blank" rel="noopener noreferrer nofollow" className="btn-ghost btn-sm" title="Open the original source"><ExternalLink className="h-4 w-4" /><span className="sr-only">Source</span></a>}
              {r.status === "PENDING" && r.approvable && (
                <button type="button" className="btn-primary btn-sm" disabled={pending} onClick={() => run("approve", [r.id])}><Check className="h-4 w-4" /> Approve</button>
              )}
              {r.eventHref && <Link href={r.eventHref} className="btn-secondary btn-sm">Event</Link>}
              <Link href={`/admin/events/import/items/${r.id}/`} className="btn-secondary btn-sm">{r.status === "PENDING" ? "Review" : "View"}</Link>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
