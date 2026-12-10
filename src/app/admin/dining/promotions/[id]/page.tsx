import Link from "next/link";
import { notFound } from "next/navigation";
import { ExternalLink } from "lucide-react";
import { requireStaff } from "@/lib/auth";
import { db } from "@/lib/db";
import { PageHeader, Card, Notice } from "@/components/admin/page-header";
import { ActionButton } from "@/components/admin/action-button";
import { Submit } from "@/components/admin/action-form";
import { SearchSelect } from "@/components/admin/search-select";
import { OfferForm } from "@/components/dining/offer-form";
import { toDateInput } from "@/lib/utils";
import { missingKidsDetails, promoState, PROMO_STATE_LABEL, reverifyDue } from "@/lib/dining/promos";
import { fmtDay } from "@/lib/dining/server";
import { getDiningSettings } from "@/lib/dining/settings";
import { KEF_PATH, DEALS_PATH, VERIFICATION_METHODS } from "@/lib/dining/shared";
import { DiningNav } from "../../_components/nav";
import { promotionAction, resolveReport, saveDiningPromotion } from "../../actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Edit dining offer" };

export default async function EditOffer({ params }: { params: Promise<{ id: string }> }) {
  await requireStaff();
  const { id } = await params;
  const p = await db.promotion.findFirst({
    where: { id, diningCategory: { not: null }, deletedAt: null },
    include: { business: { select: { id: true, name: true, city: true } }, reports: { orderBy: { createdAt: "desc" }, take: 20 } },
  });
  if (!p) notFound();
  const s = await getDiningSettings();
  const state = p.status === "PENDING" ? null : promoState(p, s.reverifyDays);
  const due = reverifyDue(p, s.reverifyDays);
  const missing = missingKidsDetails(p);
  const kids = p.diningCategory === "kids_eat_free" || p.diningCategory === "kids_discount";
  const openReports = p.reports.filter((r) => r.status === "open");
  return (
    <>
      <PageHeader title={p.title} back={{ href: "/admin/dining/promotions/", label: "Offers" }}
        description={`${p.business.name}${p.business.city ? ` · ${p.business.city}` : ""}`}
        eyebrow={<span className={state === "active" ? "badge-green" : "badge-amber"}>{state ? PROMO_STATE_LABEL[state] : "Waiting for approval"}</span>}
        actions={<Link href={kids ? KEF_PATH : DEALS_PATH} target="_blank" className="btn-secondary btn-sm"><ExternalLink className="h-4 w-4" /> Public page</Link>} />
      <DiningNav active="promotions" />
      {p.status === "PENDING" && <Notice tone="info" title="Waiting for approval">{p.sourceType === "research" ? "Found by research: confirm it with an official source (website, Facebook page, menu or the restaurant) before approving." : p.sourceType === "owner" ? "Submitted by the restaurant's owner." : "Check the details, then approve."}</Notice>}
      {missing.length > 0 && <Notice tone="warn" title="Details families need">Missing: {missing.join(", ")}. The public card says “Ask the restaurant” for anything not filled in.</Notice>}
      {openReports.length > 0 && (
        <Card title="Reported as incorrect" className="mb-4">
          <ul className="divide-y divide-slate-100">{openReports.map((r) => (
            <li key={r.id} className="flex flex-wrap items-start gap-3 py-3 text-sm">
              <div className="min-w-0 flex-1"><p className="whitespace-pre-line">{r.message}</p><p className="text-xs text-slate-500">{fmtDay(r.createdAt)}{r.email ? ` · ${r.email}` : ""}</p></div>
              <ActionButton action={resolveReport} fields={{ id: r.id, dispute: "1" }} className="btn-secondary btn-sm">Hide offer until re-verified</ActionButton>
              <ActionButton action={resolveReport} fields={{ id: r.id }} className="btn-ghost btn-sm">Offer is correct</ActionButton>
            </li>
          ))}</ul>
        </Card>
      )}
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
        <Card>
          <OfferForm action={saveDiningPromotion} mode="admin" submitLabel="Save"
            d={{ ...p, startDate: toDateInput(p.startsAt).slice(0, 10), endDate: p.endsAt ? toDateInput(p.endsAt).slice(0, 10) : "" }}
            businessField={<SearchSelect name="businessId" type="business" multiple={false} label="Restaurant" initial={[{ id: p.business.id, label: p.business.name, sub: p.business.city }]} />}
            extraButtons={p.status !== "APPROVED" ? <Submit name="intent" value="approve" className="btn-secondary">Save and approve</Submit> : undefined} />
        </Card>
        <div className="space-y-4">
          <Card title="Verification">
            <dl className="space-y-2 text-sm">
              <div><dt className="text-slate-500">Status</dt><dd className="font-medium">{p.verificationStatus.replace(/_/g, " ")}</dd></div>
              <div><dt className="text-slate-500">Last verified</dt><dd className="font-medium">{fmtDay(p.lastVerifiedAt) ?? "Never"}{p.verificationMethod ? ` · ${VERIFICATION_METHODS[p.verificationMethod] ?? p.verificationMethod}` : ""}</dd></div>
              {due && <div><dt className="text-slate-500">Re-verify by</dt><dd className="font-medium">{fmtDay(due)}</dd></div>}
              {p.sourceUrl && <div><dt className="text-slate-500">Source</dt><dd><a href={p.sourceUrl} target="_blank" rel="noopener noreferrer" className="break-all text-brand-700 hover:underline">{p.sourceUrl}</a></dd></div>}
            </dl>
            <div className="mt-3 flex flex-wrap gap-2">
              {p.status !== "APPROVED" && <ActionButton action={promotionAction} fields={{ id: p.id, act: "approve" }} className="btn-primary btn-sm">Approve</ActionButton>}
              {p.status === "APPROVED" && <ActionButton action={promotionAction} fields={{ id: p.id, act: "verify" }} className="btn-secondary btn-sm">Verified today</ActionButton>}
              {p.status === "APPROVED" && <ActionButton action={promotionAction} fields={{ id: p.id, act: "unpublish" }} className="btn-ghost btn-sm">Unpublish</ActionButton>}
              {p.status === "UNPUBLISHED" && <ActionButton action={promotionAction} fields={{ id: p.id, act: "republish" }} className="btn-ghost btn-sm">Publish again</ActionButton>}
              {p.status === "PENDING" && <ActionButton action={promotionAction} fields={{ id: p.id, act: "reject" }} prompt={{ name: "reason", label: "Reason (optional)" }} className="btn-ghost btn-sm">Reject</ActionButton>}
              <ActionButton action={promotionAction} fields={{ id: p.id, act: "delete" }} className="btn-ghost btn-sm text-red-700" confirm={{ title: "Delete this offer?", danger: true, confirmLabel: "Delete" }}>Delete</ActionButton>
            </div>
          </Card>
        </div>
      </div>
    </>
  );
}
