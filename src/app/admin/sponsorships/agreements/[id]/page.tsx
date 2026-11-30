import Link from "next/link";
import { notFound } from "next/navigation";
import { BarChart3, RefreshCw } from "lucide-react";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { PageHeader, Card, Notice } from "@/components/admin/page-header";
import { ActionForm, Submit } from "@/components/admin/action-form";
import { ActionButton } from "@/components/admin/action-button";
import { FormGrid, SelectField, TextArea, TextField } from "@/components/admin/form-field";
import { ensureSponsorshipSetup } from "@/lib/sponsorships/server";
import { sponsorAnalytics } from "@/lib/sponsorships/admin";
import {
  AGREEMENT_STATUSES, AGREEMENT_STATUS_LABEL, BENEFIT_KINDS, BENEFIT_LABEL, PAYMENT_METHODS, PAYMENT_METHOD_LABEL, PAYMENT_STATUS_LABEL, TERM_LABEL, TERM_TYPES,
  formatMoney, isLive, isOneOf, PAYMENT_STATUSES,
} from "@/lib/sponsorships/shared";
import { addPaymentAction, deleteBenefitAction, deletePaymentAction, renewAgreementAction, saveAgreementAction, saveBenefitAction, setAgreementStatusAction, stepBenefitAction } from "../../actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Sponsorship agreement" };
const day = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : "");

export default async function AgreementPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  await requireAdmin();
  await ensureSponsorshipSetup();
  const { id } = await params;
  const sp = await searchParams;
  const a = id === "new" ? null : await db.sponsorshipAgreement.findUnique({
    where: { id }, include: { sponsor: true, resource: true, level: true, payments: { orderBy: { paidAt: "desc" } }, benefits: { orderBy: { createdAt: "asc" } }, renewedFrom: { select: { id: true, startsAt: true } }, renewals: { select: { id: true, startsAt: true } } },
  });
  if (id !== "new" && !a) notFound();
  const [sponsors, resources] = await Promise.all([
    db.sponsor.findMany({ where: { archived: false }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    db.sponsorshipResource.findMany({ orderBy: [{ sortOrder: "asc" }], include: { levels: { orderBy: { sortOrder: "asc" } } } }),
  ]);
  const presetResource = resources.find((r) => r.key === sp.resource);
  const defaultLevel = a?.levelId ?? presetResource?.levels.find((l) => l.displayStyle === "supporting")?.id ?? "";
  const paid = a?.payments.reduce((s, p) => s + p.amountCents, 0) ?? 0;
  const balance = a && a.paymentStatus !== "waived" && a.paymentStatus !== "refunded" ? Math.max(0, a.priceCents - paid) : 0;
  const stats = a ? await sponsorAnalytics({ agreementId: a.id, from: a.startsAt, to: a.endsAt && a.endsAt < new Date() ? a.endsAt : new Date() }) : null;
  const row = stats?.rows[0];
  return (
    <>
      <PageHeader title={a ? `${a.sponsor.name} · ${a.resource.name}` : "New sponsorship agreement"} back={{ href: a ? `/admin/sponsorships/sponsors/${a.sponsorId}/` : "/admin/sponsorships/", label: a ? a.sponsor.name : "Sponsorships" }}
        eyebrow={a ? `${a.level.name} · ${isLive(a) ? "Live" : isOneOf(AGREEMENT_STATUSES, a.status) ? AGREEMENT_STATUS_LABEL[a.status] : a.status}` : undefined}
        actions={a ? (
          <div className="flex flex-wrap gap-2">
            <Link href={`/admin/sponsorships/analytics/report/?agreement=${a.id}`} className="btn-ghost btn-sm"><BarChart3 className="h-4 w-4" /> Sponsor report</Link>
            <ActionButton action={renewAgreementAction} fields={{ id: a.id }} className="btn-secondary btn-sm" confirm={{ title: "Renew this sponsorship?", body: "Creates the next period's agreement with the same sponsor, level, price and benefits (payments start fresh). This one is kept for history.", confirmLabel: "Renew" }}><RefreshCw className="h-4 w-4" /> Renew</ActionButton>
            {a.status === "active" ? <ActionButton action={setAgreementStatusAction} fields={{ id: a.id, status: "inactive" }} className="btn-secondary btn-sm" reloadOnSuccess>Pause</ActionButton>
              : a.status !== "archived" ? <ActionButton action={setAgreementStatusAction} fields={{ id: a.id, status: "active" }} className="btn-primary btn-sm" reloadOnSuccess>Activate</ActionButton> : null}
            {a.status !== "archived" && <ActionButton action={setAgreementStatusAction} fields={{ id: a.id, status: "archived" }} className="btn-ghost btn-sm" reloadOnSuccess>Archive</ActionButton>}
          </div>
        ) : undefined} />
      {(sp.created || sp.converted || sp.renewed) && <div className="mb-4"><Notice tone="success" title={sp.renewed ? "Renewed" : sp.converted ? "Converted from the inquiry" : "Created"}>{sp.converted ? "The sponsor profile and a draft agreement were created from the inquiry. Set the dates and price, add the logo on the sponsor profile, then mark it Active." : sp.renewed ? "This is the new period. Record payments here as they come in." : "Saved."}</Notice></div>}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Card title="Agreement">
          <ActionForm action={saveAgreementAction} className="space-y-3">
            {a && <input type="hidden" name="id" value={a.id} />}
            <FormGrid>
              <SelectField label="Sponsor" name="sponsorId" required defaultValue={a?.sponsorId ?? sp.sponsor ?? ""} placeholder="Choose…" options={sponsors.map((s) => ({ value: s.id, label: s.name }))} />
              <label className="block"><span className="label">Resource & level</span>
                <select name="levelId" required defaultValue={defaultLevel} className="input" data-testid="agreement-level">
                  <option value="">Choose…</option>
                  {resources.map((r) => <optgroup key={r.id} label={r.name}>{r.levels.map((l) => <option key={l.id} value={l.id}>{r.name}: {l.name}{l.active ? "" : " (off)"}</option>)}</optgroup>)}
                </select></label>
              <SelectField label="Status" name="status" defaultValue={a?.status ?? "active"} options={AGREEMENT_STATUSES.map((s) => ({ value: s, label: AGREEMENT_STATUS_LABEL[s] }))} />
              <SelectField label="Term" name="termType" defaultValue={a?.termType ?? (presetResource?.periodType === "seasonal" ? "seasonal" : "annual")} options={TERM_TYPES.map((t) => ({ value: t, label: TERM_LABEL[t] }))} />
              <TextField label="Starts" name="startsAt" type="date" defaultValue={day(a?.startsAt) || day(new Date())} />
              <TextField label="Ends" name="endsAt" type="date" defaultValue={day(a?.endsAt)} help="Empty = worked out from the term (seasonal uses the resource's season end)." />
              <TextField label="Season (year)" name="seasonYear" type="number" defaultValue={a?.seasonYear ? String(a.seasonYear) : ""} />
              <TextField label="Display order" name="displayOrder" type="number" defaultValue={String(a?.displayOrder ?? 0)} help="Lower shows first." />
              <TextField label="Agreed price (private)" name="price" defaultValue={a ? (a.priceCents / 100).toFixed(2) : ""} placeholder="500" />
              <SelectField label="Payment method" name="paymentMethod" defaultValue={a?.paymentMethod ?? ""} placeholder="—" options={PAYMENT_METHODS.map((m) => ({ value: m, label: PAYMENT_METHOD_LABEL[m] }))} />
              <SelectField label="Payment status" name="paymentStatus" defaultValue={a?.paymentStatus ?? "unpaid"} options={PAYMENT_STATUSES.map((p) => ({ value: p, label: PAYMENT_STATUS_LABEL[p] }))} help="Follows the payments below; choose No charge or Refunded to set it by hand." />
            </FormGrid>
            <TextArea label="Description for this placement (optional)" name="descriptionOverride" rows={2} defaultValue={a?.descriptionOverride ?? ""} help="Leave empty to use the sponsor profile's description." />
            <TextField label="Link for this placement (optional)" name="linkOverride" defaultValue={a?.linkOverride ?? ""} placeholder="https://" />
            <TextArea label="Internal notes" name="notes" rows={3} defaultValue={a?.notes ?? ""} />
            <Submit>{a ? "Save agreement" : "Create agreement"}</Submit>
          </ActionForm>
        </Card>
        {a && (
          <div className="space-y-6">
            <Card title="Payments" description="Recorded by hand for now; the same records can come from Stripe later.">
              <dl className="mb-3 grid grid-cols-3 gap-2 text-sm" data-testid="payment-summary">
                <div><dt className="text-slate-500">Agreed</dt><dd className="font-semibold">{formatMoney(a.priceCents)}</dd></div>
                <div><dt className="text-slate-500">Paid</dt><dd className="font-semibold">{formatMoney(paid)}</dd></div>
                <div><dt className="text-slate-500">Balance</dt><dd className="font-semibold">{formatMoney(balance)}</dd></div>
              </dl>
              <p className="mb-3 text-sm">Status: <span className={a.paymentStatus === "paid" ? "badge-green" : a.paymentStatus === "partial" ? "badge-amber" : "badge-gray"} data-testid="payment-status">{isOneOf(PAYMENT_STATUSES, a.paymentStatus) ? PAYMENT_STATUS_LABEL[a.paymentStatus] : a.paymentStatus}</span></p>
              {a.payments.length > 0 && <ul className="mb-3 space-y-1 text-sm">{a.payments.map((p) => <li key={p.id} className="flex items-center justify-between gap-2"><span>{day(p.paidAt)} · {formatMoney(p.amountCents)} · {PAYMENT_METHOD_LABEL[p.method as keyof typeof PAYMENT_METHOD_LABEL] ?? p.method}{p.reference ? ` · ${p.reference}` : ""}</span><ActionButton action={deletePaymentAction} fields={{ id: p.id }} className="btn-ghost btn-sm text-red-600" reloadOnSuccess confirm={{ title: "Remove this payment?", confirmLabel: "Remove", danger: true }}>Remove</ActionButton></li>)}</ul>}
              <ActionForm action={addPaymentAction} className="space-y-2" resetOnSuccess>
                <input type="hidden" name="agreementId" value={a.id} />
                <FormGrid><TextField label="Amount" name="amount" required placeholder={balance ? (balance / 100).toFixed(2) : "0.00"} /><SelectField label="Method" name="method" defaultValue="check" options={PAYMENT_METHODS.map((m) => ({ value: m, label: PAYMENT_METHOD_LABEL[m] }))} /><TextField label="Date" name="paidAt" type="date" defaultValue={day(new Date())} /><TextField label="Reference (check #, etc.)" name="reference" /></FormGrid>
                <Submit className="btn-secondary btn-sm">Record payment</Submit>
              </ActionForm>
            </Card>
            <Card title="Promotional benefits" description="Newsletter ads, mentions, Facebook posts and features promised with this sponsorship. Tracking only: nothing is published automatically.">
              {a.benefits.length > 0 && <ul className="mb-3 space-y-2" data-testid="benefits">{a.benefits.map((b) => (
                <li key={b.id} className="rounded-xl bg-slate-50 p-3 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2"><span><strong>{b.label}</strong> <span className={b.completed >= b.promised ? "badge-green" : "badge-amber"}>{b.completed} of {b.promised} done</span>{b.dueDate && <span className="ml-1 text-xs text-slate-500">due {day(b.dueDate)}</span>}</span>
                    <span className="flex gap-1">{b.completed < b.promised && <ActionButton action={stepBenefitAction} fields={{ id: b.id, delta: "1" }} className="btn-secondary btn-sm" reloadOnSuccess>Mark one done</ActionButton>}{b.completed > 0 && <ActionButton action={stepBenefitAction} fields={{ id: b.id, delta: "-1" }} className="btn-ghost btn-sm" reloadOnSuccess>Undo</ActionButton>}<ActionButton action={deleteBenefitAction} fields={{ id: b.id }} className="btn-ghost btn-sm text-red-600" reloadOnSuccess confirm={{ title: "Remove this benefit?", confirmLabel: "Remove", danger: true }}>Remove</ActionButton></span></div>
                  {b.notes && <p className="mt-1 text-slate-600">{b.notes}</p>}
                  <p className="mt-1 text-xs text-slate-500">{Math.max(0, b.promised - b.completed)} remaining</p>
                </li>))}</ul>}
              <ActionForm action={saveBenefitAction} className="space-y-2" resetOnSuccess>
                <input type="hidden" name="agreementId" value={a.id} />
                <FormGrid><SelectField label="Type" name="kind" defaultValue="newsletter_mention" options={BENEFIT_KINDS.map((k) => ({ value: k, label: BENEFIT_LABEL[k] }))} /><TextField label="Label (optional)" name="label" /><TextField label="Promised" name="promised" type="number" min={0} defaultValue="1" /><TextField label="Already done" name="completed" type="number" min={0} defaultValue="0" /><TextField label="Due (optional)" name="dueDate" type="date" /></FormGrid>
                <TextField label="Notes" name="notes" />
                <Submit className="btn-secondary btn-sm">Add benefit</Submit>
              </ActionForm>
            </Card>
            <Card title="Performance this period">
              {row ? <dl className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
                <div><dt className="text-slate-500">Sponsor impressions</dt><dd className="text-lg font-semibold">{row.impressions.toLocaleString()}</dd></div>
                <div><dt className="text-slate-500">Clicks</dt><dd className="text-lg font-semibold">{row.clicks.toLocaleString()}</dd></div>
                <div><dt className="text-slate-500">Click-through</dt><dd className="text-lg font-semibold">{(row.ctr * 100).toFixed(1)}%</dd></div>
                <div><dt className="text-slate-500">Resource page views</dt><dd className="text-lg font-semibold">{row.resourcePageViews.toLocaleString()}</dd></div>
              </dl> : null}
              <p className="mt-2 text-xs text-slate-500">Impressions count only when the sponsor was actually on screen; page views count every visit to the resource.</p>
            </Card>
            {(a.renewedFrom || a.renewals.length > 0) && <Card title="History">
              <ul className="space-y-1 text-sm">{a.renewedFrom && <li>Renewed from <Link className="text-brand-700 underline" href={`/admin/sponsorships/agreements/${a.renewedFrom.id}/`}>the {day(a.renewedFrom.startsAt)} agreement</Link></li>}{a.renewals.map((r) => <li key={r.id}>Renewed as <Link className="text-brand-700 underline" href={`/admin/sponsorships/agreements/${r.id}/`}>the {day(r.startsAt)} agreement</Link></li>)}</ul>
            </Card>}
          </div>
        )}
      </div>
    </>
  );
}
