import Link from "next/link";
import { notFound } from "next/navigation";
import { requireStaff } from "@/lib/auth";
import { db } from "@/lib/db";
import { PageHeader, Card, Notice } from "@/components/admin/page-header";
import { ActionButton } from "@/components/admin/action-button";
import { ActionForm, Submit } from "@/components/admin/action-form";
import { formatDateTime } from "@/lib/utils";
import { apifyConfigured, estimateCost, type DiscoveryParams } from "@/lib/dining/import-server";
import { getDiningSettings } from "@/lib/dining/settings";
import { DiningNav } from "../../../_components/nav";
import { runAction } from "../../../actions";
import { money } from "../../labels";

export const dynamic = "force-dynamic";
export const metadata = { title: "Import run" };

export default async function RunPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireStaff();
  const { id } = await params;
  const run = await db.diningImportRun.findUnique({ where: { id }, include: { _count: { select: { candidates: true } } } });
  if (!run) notFound();
  const s = await getDiningSettings();
  const p = run.params as unknown as DiscoveryParams | null;
  const est = p ? estimateCost(p, s) : null;
  const log = (Array.isArray(run.log) ? run.log : []) as { name: string; reason: string }[];
  const isAdmin = user.role === "ADMIN";
  return (
    <>
      <PageHeader title={run.label || run.fileName || (run.method === "refresh" ? "Scheduled refresh" : run.method === "apify" ? "Apify discovery" : `${run.method.toUpperCase()} import`)}
        back={{ href: "/admin/dining/import/", label: "Import" }} description={`Created ${formatDateTime(run.createdAt)} · ${run.status.replace(/_/g, " ")}`} />
      <DiningNav active="import" />
      {run.error && <Notice tone="danger">{run.error}</Notice>}
      {p && (
        <Card title="What this run searches" className="mb-4">
          <dl className="grid gap-2 text-sm sm:grid-cols-2">
            <div><dt className="text-slate-500">Area</dt><dd className="font-medium">{p.mode === "county" ? "Whole Tuscarawas County map area" : p.communities.join(", ")}</dd></div>
            <div><dt className="text-slate-500">Search terms</dt><dd className="font-medium">{p.searchTerms.join(", ")}</dd></div>
            <div><dt className="text-slate-500">Most places per search</dt><dd className="font-medium">{p.maxPerSearch}</dd></div>
            <div><dt className="text-slate-500">Estimated cost (upper bound)</dt><dd className="font-medium" data-testid="run-estimate">{money(est?.cents)} for up to {est?.places.toLocaleString()} places</dd></div>
            <div><dt className="text-slate-500">Actual cost</dt><dd className="font-medium">{money(run.actualCostCents)}</dd></div>
            {run.apifyRunId && <div><dt className="text-slate-500">Apify run(s)</dt><dd className="break-all font-mono text-xs">{run.apifyRunId}</dd></div>}
          </dl>
          {run.status === "awaiting_approval" && (
            isAdmin ? (
              <ActionForm action={runAction} className="mt-4 space-y-3 rounded-xl bg-amber-50 p-3 ring-1 ring-amber-200">
                <input type="hidden" name="id" value={run.id} /><input type="hidden" name="act" value="approve" />
                <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="confirmCost" value="1" className="mt-0.5 h-4 w-4" required data-testid="confirm-cost" />
                  <span>I approve spending up to <strong>{money(est?.cents)}</strong> on Apify for this run. Apify&apos;s own spending cap is set to this amount.</span></label>
                {!apifyConfigured() && <p className="text-sm font-medium text-red-700">APIFY_TOKEN isn&apos;t set on the server, so this can&apos;t start yet.</p>}
                <div className="flex flex-wrap gap-2"><Submit className="btn-primary">Approve and start</Submit></div>
              </ActionForm>
            ) : <p className="mt-3 text-sm text-slate-600">Waiting for an administrator to approve the cost.</p>
          )}
          <div className="mt-3 flex flex-wrap gap-2">
            {run.status === "running" && <ActionButton action={runAction} fields={{ id: run.id, act: "check" }} className="btn-secondary btn-sm">Check status</ActionButton>}
            {(run.status === "awaiting_approval" || run.status === "running") && isAdmin && <ActionButton action={runAction} fields={{ id: run.id, act: "cancel" }} className="btn-ghost btn-sm" confirm={{ title: "Cancel this run?", confirmLabel: "Cancel run" }}>Cancel</ActionButton>}
          </div>
        </Card>
      )}
      <Card title="Results">
        <p className="text-sm text-slate-700">Found {run.totalFound} · staged for review {run.staged} · skipped {run.skipped}. {run._count.candidates > 0 && <Link href="/admin/dining/import/" className="font-semibold text-brand-700 hover:underline">Review the queue →</Link>}</p>
        {log.length > 0 && (
          <div className="mt-3 overflow-x-auto"><table className="table-base"><thead><tr><th>Skipped</th><th>Why</th></tr></thead>
            <tbody>{log.slice(0, 300).map((l, i) => <tr key={i}><td>{l.name}</td><td className="text-sm text-slate-600">{l.reason}</td></tr>)}</tbody></table></div>
        )}
      </Card>
    </>
  );
}
