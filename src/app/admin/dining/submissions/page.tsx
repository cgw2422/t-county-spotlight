import Link from "next/link";
import { requireStaff } from "@/lib/auth";
import { db } from "@/lib/db";
import { PageHeader, Card } from "@/components/admin/page-header";
import { ActionButton } from "@/components/admin/action-button";
import { EmptyState } from "@/components/ui/empty-state";
import { formatDateTime } from "@/lib/utils";
import { DiningNav } from "../_components/nav";
import { resolveReport, resolveSubmission } from "../actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Dining suggestions & reports" };

const KIND: Record<string, string> = { restaurant: "Missing restaurant", kids_eat_free: "Kids Eat Free offer", special: "Special or deal", hours: "Hours correction", info: "Information correction" };

export default async function DiningSubmissions() {
  await requireStaff();
  const [subs, reports, pendingPromos] = await Promise.all([
    db.diningSubmission.findMany({ where: { status: "open" }, orderBy: { createdAt: "asc" }, include: { business: { select: { id: true, name: true, dining: { select: { id: true } } } } }, take: 200 }),
    db.diningReport.findMany({ where: { status: "open" }, orderBy: { createdAt: "asc" }, include: { promotion: { select: { id: true, title: true, business: { select: { name: true } } } } }, take: 200 }),
    db.promotion.findMany({ where: { diningCategory: { not: null }, status: "PENDING", deletedAt: null }, orderBy: { createdAt: "asc" }, select: { id: true, title: true, sourceType: true, createdAt: true, business: { select: { name: true } } }, take: 200 }),
  ]);
  return (
    <>
      <PageHeader title="Suggestions & reports" description="From visitors and restaurant owners. Nothing here is published until staff act on it. Contact details are private." />
      <DiningNav active="submissions" counts={{ submissions: subs.length + reports.length }} />
      {subs.length + reports.length + pendingPromos.length === 0 && <EmptyState title="All caught up">No open suggestions, reports or offers waiting.</EmptyState>}
      {pendingPromos.length > 0 && (
        <Card title={`Offers waiting for approval (${pendingPromos.length})`} className="mb-4">
          <ul className="divide-y divide-slate-100 text-sm">{pendingPromos.map((p) => (
            <li key={p.id} className="py-2"><Link href={`/admin/dining/promotions/${p.id}/`} className="font-medium text-brand-700 hover:underline">{p.title}</Link> <span className="text-slate-500">· {p.business.name} · {p.sourceType === "owner" ? "from the owner" : p.sourceType === "research" ? "from research" : p.sourceType ?? "staff"} · {formatDateTime(p.createdAt)}</span></li>
          ))}</ul>
        </Card>
      )}
      {reports.length > 0 && (
        <Card title={`Offers reported as incorrect (${reports.length})`} className="mb-4">
          <ul className="divide-y divide-slate-100">{reports.map((r) => (
            <li key={r.id} className="flex flex-wrap items-start gap-3 py-3 text-sm" data-testid="report-row">
              <div className="min-w-0 flex-1"><Link href={`/admin/dining/promotions/${r.promotion.id}/`} className="font-medium text-brand-700 hover:underline">{r.promotion.title}</Link> <span className="text-slate-500">· {r.promotion.business.name}</span>
                <p className="mt-1 whitespace-pre-line">{r.message}</p><p className="text-xs text-slate-500">{formatDateTime(r.createdAt)}{r.email ? ` · ${r.email}` : ""}</p></div>
              <ActionButton action={resolveReport} fields={{ id: r.id, dispute: "1" }} className="btn-secondary btn-sm">Hide offer until re-verified</ActionButton>
              <ActionButton action={resolveReport} fields={{ id: r.id }} className="btn-ghost btn-sm">Offer is correct</ActionButton>
            </li>
          ))}</ul>
        </Card>
      )}
      {subs.length > 0 && (
        <Card title={`Suggestions (${subs.length})`}>
          <ul className="divide-y divide-slate-100">{subs.map((x) => (
            <li key={x.id} className="flex flex-wrap items-start gap-3 py-3 text-sm" data-testid="submission-row">
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-navy-900">{KIND[x.kind] ?? x.kind}{x.origin === "owner" && <span className="badge-blue ml-2">Owner</span>}</p>
                <p className="text-slate-700">{x.business ? <Link href={x.business.dining ? `/admin/dining/restaurants/${x.business.id}/` : `/admin/businesses/${x.business.id}/`} className="font-medium text-brand-700 hover:underline">{x.business.name}</Link> : x.restaurantName}{x.community ? ` · ${x.community}` : ""}</p>
                <p className="mt-1 whitespace-pre-line">{x.details}</p>
                {x.sourceUrl && <a href={x.sourceUrl} target="_blank" rel="noopener noreferrer nofollow" className="break-all text-xs text-brand-700 hover:underline">{x.sourceUrl}</a>}
                <p className="text-xs text-slate-500">{formatDateTime(x.createdAt)}{x.name || x.email ? ` · ${[x.name, x.email].filter(Boolean).join(" · ")}` : ""}</p>
              </div>
              {(x.kind === "kids_eat_free" || x.kind === "special") && <Link href={`/admin/dining/promotions/new/${x.businessId ? `?businessId=${x.businessId}` : ""}`} className="btn-secondary btn-sm">Create offer</Link>}
              <ActionButton action={resolveSubmission} fields={{ id: x.id, status: "accepted" }} className="btn-secondary btn-sm">Done</ActionButton>
              <ActionButton action={resolveSubmission} fields={{ id: x.id, status: "declined" }} prompt={{ name: "reason", label: "Note (optional)" }} className="btn-ghost btn-sm">Decline</ActionButton>
            </li>
          ))}</ul>
        </Card>
      )}
    </>
  );
}
