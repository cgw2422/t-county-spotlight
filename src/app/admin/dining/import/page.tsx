import Link from "next/link";
import { requireStaff } from "@/lib/auth";
import { db } from "@/lib/db";
import { PageHeader, Card } from "@/components/admin/page-header";
import { ActionButton } from "@/components/admin/action-button";
import { EmptyState } from "@/components/ui/empty-state";
import { cn, formatDateTime } from "@/lib/utils";
import type { NormalizedRestaurant } from "@/lib/dining/import-normalize";
import { cuisineLabel } from "@/lib/dining/shared";
import { spGet, type SP } from "../../_lib/list";
import { DiningNav } from "../_components/nav";
import { candidateAction } from "../actions";
import { BulkCandidates } from "./bulk";
import { FLAG_LABEL, MATCH_LABEL, money } from "./labels";

export const dynamic = "force-dynamic";
export const metadata = { title: "Restaurant import" };

export default async function ImportQueue({ searchParams }: { searchParams: Promise<SP> }) {
  await requireStaff();
  const sp = await searchParams;
  const match = spGet(sp, "match"), flag = spGet(sp, "flag");
  const [cands, runs, counts] = await Promise.all([
    db.diningImportCandidate.findMany({
      where: { status: "pending", ...(match ? { matchType: match } : {}), ...(flag ? { flags: { has: flag } } : {}) },
      orderBy: [{ matchType: "asc" }, { name: "asc" }], take: 200,
      include: { business: { select: { id: true, name: true, slug: true, city: true } }, run: { select: { method: true, label: true, fileName: true } } },
    }),
    db.diningImportRun.findMany({ orderBy: { createdAt: "desc" }, take: 30 }),
    db.diningImportCandidate.groupBy({ by: ["matchType"], where: { status: "pending" }, _count: { _all: true } }),
  ]);
  const cnt = Object.fromEntries(counts.map((c) => [c.matchType, c._count._all]));
  const total = counts.reduce((n, c) => n + c._count._all, 0);
  const pill = (k: string, label: string, n?: number) => (
    <Link key={k} href={k ? `/admin/dining/import/?match=${k}` : "/admin/dining/import/"} className={cn("rounded-full px-3 py-1.5 text-sm font-medium ring-1", match === k ? "bg-navy-900 text-white ring-navy-900" : "bg-white text-slate-700 ring-slate-200")}>{label}{n != null ? ` (${n})` : ""}</Link>
  );
  return (
    <>
      <PageHeader title="Restaurant import" description="Discover restaurants (Apify, after you approve a cost estimate) or upload CSV/JSON. Everything lands here for review; nothing is published until approved."
        actions={<div className="flex flex-wrap gap-2"><Link href="/admin/dining/import/new/" className="btn-primary">New import</Link></div>} />
      <DiningNav active="import" counts={{ import: total }} />
      <div className="mb-3 flex flex-wrap gap-2">{pill("", "All waiting", total)}{pill("new", "New", cnt.new ?? 0)}{pill("match", "Matches", cnt.match ?? 0)}{pill("possible_match", "Possible matches", cnt.possible_match ?? 0)}</div>
      {cands.length === 0 ? <EmptyState title="Nothing waiting for review">Start a new import to discover or upload restaurants.</EmptyState> : (
        <BulkCandidates>
          <ul className="space-y-3">
            {cands.map((c) => {
              const d = c.data as unknown as NormalizedRestaurant;
              return (
                <li key={c.id} className="card p-4" data-testid="candidate">
                  <div className="flex flex-wrap items-start gap-3">
                    <input type="checkbox" name="ids" value={c.id} form="bulk-candidates" className="mt-1 h-4 w-4" aria-label={`Select ${c.name}`} />
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold text-navy-900">{c.name} <span className={c.matchType === "new" ? "badge-blue ml-1" : c.matchType === "match" ? "badge-green ml-1" : "badge-amber ml-1"}>{MATCH_LABEL[c.matchType]}</span></p>
                      <p className="text-sm text-slate-600">{[d.address, d.city, d.zip].filter(Boolean).join(", ") || "No address"}{d.phone ? ` · ${d.phone}` : ""}</p>
                      <p className="text-sm text-slate-600">{d.cuisines.map(cuisineLabel).join(", ") || "No cuisine"}{d.website ? <> · <a href={d.website} target="_blank" rel="noopener noreferrer" className="text-brand-700 hover:underline">website</a></> : null}{d.googleMapsUrl ? <> · <a href={d.googleMapsUrl} target="_blank" rel="noopener noreferrer" className="text-brand-700 hover:underline">map</a></> : null}{d.schedule ? " · hours found" : ""}</p>
                      {c.business && <p className="text-sm">{c.matchReason}: <Link href={`/admin/dining/restaurants/${c.business.id}/`} className="font-medium text-brand-700 hover:underline">{c.business.name}</Link></p>}
                      <div className="mt-1 flex flex-wrap gap-1">
                        {c.flags.map((f) => <span key={f} className={f === "conflicts" || f.includes("closed") || f === "outside_county" || f === "not_restaurant" ? "badge-amber" : "badge-gray"}>{FLAG_LABEL[f] ?? f}</span>)}
                        {c.rating != null && <span className="badge-gray" title="Admin only; never shown publicly">Rated {c.rating.toFixed(1)} ({c.reviewCount ?? 0})</span>}
                      </div>
                      <p className="mt-1 text-xs text-slate-500">From {d.source.label} · {d.source.at}</p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {c.matchType === "new" && <ActionButton action={candidateAction} fields={{ id: c.id, act: "approve" }} className="btn-primary btn-sm">Add to the guide</ActionButton>}
                      {c.matchType !== "new" && <ActionButton action={candidateAction} fields={{ id: c.id, act: "merge" }} className="btn-primary btn-sm">Merge into {c.business?.name ?? "listing"}</ActionButton>}
                      {c.matchType === "possible_match" && <ActionButton action={candidateAction} fields={{ id: c.id, act: "new" }} className="btn-secondary btn-sm" confirm={{ title: "Create a separate listing?", body: "Only if this is a different restaurant from the possible match.", confirmLabel: "Create" }}>Different restaurant</ActionButton>}
                      <ActionButton action={candidateAction} fields={{ id: c.id, act: "reject" }} prompt={{ name: "reason", label: "Reason (optional)" }} className="btn-ghost btn-sm">Reject</ActionButton>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        </BulkCandidates>
      )}

      <Card title="Import history" className="mt-6">
        {runs.length === 0 ? <p className="text-sm text-slate-500">No imports yet.</p> : (
          <div className="overflow-x-auto">
            <table className="table-base min-w-[700px]">
              <thead><tr><th>Import</th><th>Status</th><th>Found</th><th>Staged</th><th>Skipped</th><th>Estimated</th><th>Actual</th></tr></thead>
              <tbody>{runs.map((r) => (
                <tr key={r.id}>
                  <td><Link href={`/admin/dining/import/runs/${r.id}/`} className="font-medium text-brand-700 hover:underline">{r.label || r.fileName || (r.method === "apify" ? "Apify discovery" : r.method === "refresh" ? "Apify refresh" : r.method.toUpperCase())}</Link><div className="text-xs text-slate-500">{formatDateTime(r.createdAt)}</div></td>
                  <td><span className={r.status === "staged" ? "badge-green" : r.status === "failed" ? "badge-red" : r.status === "awaiting_approval" ? "badge-amber" : "badge-gray"}>{r.status.replace(/_/g, " ")}</span>{r.error && <div className="mt-1 max-w-xs text-xs text-red-700">{r.error}</div>}</td>
                  <td className="tabular-nums">{r.totalFound}</td><td className="tabular-nums">{r.staged}</td><td className="tabular-nums">{r.skipped}</td>
                  <td className="tabular-nums">{money(r.estimatedCostCents)}</td><td className="tabular-nums">{money(r.actualCostCents)}{r.actualCostCents != null && r.estimatedCostCents && r.actualCostCents > 2 * r.estimatedCostCents ? <span className="badge-red ml-1">over 2× estimate</span> : null}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}
