import Link from "next/link";
import { notFound } from "next/navigation";
import { Plus } from "lucide-react";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { PageHeader, Card, Notice } from "@/components/admin/page-header";
import { ActionForm, Submit } from "@/components/admin/action-form";
import { Checkbox, FormGrid, TextArea, TextField } from "@/components/admin/form-field";
import { MediaField } from "@/components/admin/media-picker";
import { SearchSelect } from "@/components/admin/search-select";
import { DataTable } from "@/components/admin/data-table";
import { AGREEMENT_STATUS_LABEL, PAYMENT_STATUS_LABEL, formatMoney, isLive, isOneOf, AGREEMENT_STATUSES, PAYMENT_STATUSES } from "@/lib/sponsorships/shared";
import { saveSponsorAction } from "../../actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Sponsor" };
const day = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : "");

export default async function SponsorPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  await requireAdmin();
  const { id } = await params;
  const sp = await searchParams;
  const s = id === "new" ? null : await db.sponsor.findUnique({
    where: { id }, include: { business: { select: { id: true, name: true, city: true } }, agreements: { orderBy: { startsAt: "desc" }, include: { resource: { select: { name: true } }, level: { select: { name: true } }, payments: { select: { amountCents: true } } } } },
  });
  if (id !== "new" && !s) notFound();
  return (
    <>
      <PageHeader title={s?.name ?? "New sponsor"} back={{ href: "/admin/sponsorships/sponsors/", label: "Sponsors" }}
        actions={s ? <Link href={`/admin/sponsorships/agreements/new/?sponsor=${s.id}`} className="btn-primary btn-sm"><Plus className="h-4 w-4" /> Add sponsorship</Link> : undefined} />
      {sp.created && <div className="mb-4"><Notice tone="success" title="Sponsor created">Next, add a sponsorship for one of the community resources.</Notice></div>}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Card title="Profile">
          <ActionForm action={saveSponsorAction} className="space-y-3">
            {s && <input type="hidden" name="id" value={s.id} />}
            <TextField label="Business name" name="name" required defaultValue={s?.name ?? ""} />
            <SearchSelect name="business" type="business" multiple={false} label="Directory listing (optional)" initial={s?.business ? [{ id: s.business.id, label: s.business.name, sub: s.business.city }] : []} placeholder="Search businesses…" help="Sponsors don’t need a listing or membership." />
            <MediaField name="logoUrl" label="Logo" defaultValue={s?.logoUrl ?? ""} aspect="aspect-[3/1]" help="Shown at its own proportions. PNG with a transparent background works best." />
            <TextField label="Logo alt text" name="logoAlt" defaultValue={s?.logoAlt ?? ""} placeholder={`${s?.name ?? "Business"} logo`} />
            <TextArea label="Short description (shown for presenting sponsors)" name="description" rows={2} maxLength={300} defaultValue={s?.description ?? ""} />
            <TextField label="Website or Facebook link" name="linkUrl" defaultValue={s?.linkUrl ?? ""} placeholder="https://" />
            <div className="rounded-xl bg-slate-50 p-3">
              <p className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">Private contact (admins only)</p>
              <FormGrid><TextField label="Contact name" name="contactName" defaultValue={s?.contactName ?? ""} /><TextField label="Phone" name="contactPhone" defaultValue={s?.contactPhone ?? ""} /></FormGrid>
              <TextField label="Email" name="contactEmail" type="email" defaultValue={s?.contactEmail ?? ""} />
              <TextArea label="Internal notes" name="internalNotes" rows={3} defaultValue={s?.internalNotes ?? ""} />
            </div>
            {s && <Checkbox name="archived" label="Archived (keeps history; hides from lists and the site)" defaultChecked={s.archived} />}
            <Submit>{s ? "Save sponsor" : "Create sponsor"}</Submit>
          </ActionForm>
        </Card>
        {s && (
          <Card title="Sponsorship agreements">
            <DataTable rows={s.agreements} rowKey={(a) => a.id} empty={<p className="text-sm text-slate-500">None yet.</p>}
              columns={[
                { header: "Resource", primary: true, cell: (a) => <Link className="font-semibold text-brand-700 hover:underline" href={`/admin/sponsorships/agreements/${a.id}/`}>{a.resource.name}</Link> },
                { header: "Level", cell: (a) => <span className="text-sm">{a.level.name}</span> },
                { header: "Status", cell: (a) => <span className={isLive(a) ? "badge-green" : "badge-gray"}>{isLive(a) ? "Live" : isOneOf(AGREEMENT_STATUSES, a.status) ? AGREEMENT_STATUS_LABEL[a.status] : a.status}</span> },
                { header: "Period", cell: (a) => <span className="text-xs">{day(a.startsAt)} – {day(a.endsAt) || "no end"}</span> },
                { header: "Paid", align: "right", cell: (a) => <span className="text-sm">{formatMoney(a.payments.reduce((t, p) => t + p.amountCents, 0))} / {formatMoney(a.priceCents)}<span className="block text-xs text-slate-500">{isOneOf(PAYMENT_STATUSES, a.paymentStatus) ? PAYMENT_STATUS_LABEL[a.paymentStatus] : ""}</span></span> },
              ]} />
          </Card>
        )}
      </div>
    </>
  );
}
