import Link from "next/link";
import { Plus } from "lucide-react";
import { requireStaff } from "@/lib/auth";
import { PageHeader } from "@/components/admin/page-header";
import { ListToolbar } from "@/components/admin/list-toolbar";
import { EmptyState } from "@/components/ui/empty-state";
import { cn } from "@/lib/utils";
import { listPromotions, PROMO_STATE_FILTERS } from "@/lib/dining/admin";
import { PROMO_STATE_LABEL, daysText, timeText } from "@/lib/dining/promos";
import { fmtDay } from "@/lib/dining/server";
import { PROMO_CATEGORIES, promoCategoryLabel } from "@/lib/dining/shared";
import { spGet, type SP } from "../../_lib/list";
import { DiningNav } from "../_components/nav";
import { BulkOffers } from "./bulk";

export const dynamic = "force-dynamic";
export const metadata = { title: "Kids Eat Free & dining deals" };

const BADGE: Record<string, string> = { active: "badge-green", scheduled: "badge-blue", pending: "badge-amber", overdue: "badge-red", unverified: "badge-amber", disputed: "badge-red", expired: "badge-gray", inactive: "badge-gray" };

export default async function DiningPromotions({ searchParams }: { searchParams: Promise<SP> }) {
  await requireStaff();
  const sp = await searchParams;
  const state = spGet(sp, "state") || "pending", category = spGet(sp, "category"), q = spGet(sp, "q");
  const { rows } = await listPromotions({ state, category: PROMO_CATEGORIES.some((c) => c.key === category) ? category : undefined, q });
  const qs = (k: string) => `/admin/dining/promotions/?state=${k}${category ? `&category=${category}` : ""}${q ? `&q=${encodeURIComponent(q)}` : ""}`;
  return (
    <>
      <PageHeader title="Kids Eat Free & dining deals" description="Offers appear publicly only when approved AND verified. Recurring offers need re-verification on schedule; overdue ones drop out automatically."
        actions={<Link href="/admin/dining/promotions/new/" className="btn-primary"><Plus className="h-4 w-4" /> Add an offer</Link>} />
      <DiningNav active="promotions" />
      <div className="mb-4 flex flex-wrap gap-2">
        {Object.entries(PROMO_STATE_FILTERS).map(([k, label]) => (
          <Link key={k} href={qs(k)} className={cn("rounded-full px-3 py-1.5 text-sm font-medium ring-1", state === k ? "bg-navy-900 text-white ring-navy-900" : "bg-white text-slate-700 ring-slate-200 hover:bg-slate-50")}>{label}</Link>
        ))}
      </div>
      <ListToolbar placeholder="Search offers or restaurants…" filters={[{ name: "category", label: "Type", options: PROMO_CATEGORIES.map((c) => ({ value: c.key, label: c.label })) }]} />
      {rows.length === 0 ? <EmptyState title="Nothing here">No offers match this view.</EmptyState> : (
        <BulkOffers>
          <div className="card overflow-x-auto">
            <table className="table-base min-w-[820px]">
              <thead><tr><th className="w-8"><span className="sr-only">Select</span></th><th>Offer</th><th>When</th><th>State</th><th>Last verified</th><th>Source</th></tr></thead>
              <tbody>
                {rows.map((p) => (
                  <tr key={p.id} data-testid="offer-row">
                    <td><input type="checkbox" name="ids" value={p.id} form="bulk-offers" aria-label={`Select ${p.title}`} className="h-4 w-4" /></td>
                    <td>
                      <Link href={`/admin/dining/promotions/${p.id}/`} className="font-semibold text-navy-900 hover:underline">{p.title}</Link>
                      <div className="text-xs text-slate-500">{p.business.name}{p.business.city ? ` · ${p.business.city}` : ""} · {promoCategoryLabel(p.diningCategory)}</div>
                      {p._count.reports > 0 && <span className="badge-red mt-1">{p._count.reports} open report{p._count.reports > 1 ? "s" : ""}</span>}
                    </td>
                    <td className="text-sm">{daysText(p)}<div className="text-xs text-slate-500">{timeText(p)}</div></td>
                    <td><span className={BADGE[p.state] ?? "badge-gray"}>{p.state === "pending" ? "Waiting for approval" : PROMO_STATE_LABEL[p.state]}</span>{p.expiring && <span className="badge-amber ml-1">expiring soon</span>}</td>
                    <td className="text-sm">{fmtDay(p.lastVerifiedAt) ?? "Never"}{p.due && <div className="text-xs text-slate-500">Due {fmtDay(p.due)}</div>}</td>
                    <td className="text-sm">{p.sourceUrl ? <a href={p.sourceUrl} target="_blank" rel="noopener noreferrer" className="text-brand-700 hover:underline">Link</a> : "—"}<div className="text-xs text-slate-500">{p.sourceType ?? ""}</div></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </BulkOffers>
      )}
    </>
  );
}
