import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { PageHeader, Card } from "@/components/admin/page-header";
import { ActionForm, Submit } from "@/components/admin/action-form";
import { ActionButton } from "@/components/admin/action-button";
import { FormGrid, SelectField, TextArea, TextField } from "@/components/admin/form-field";
import { formatDateTime } from "@/lib/utils";
import { ensureSponsorshipSetup } from "@/lib/sponsorships/server";
import { ACTIVITY_KINDS, ACTIVITY_LABEL, INQUIRY_SOURCES, INQUIRY_SOURCE_LABEL, INQUIRY_STATUSES, INQUIRY_STATUS_LABEL, isOneOf } from "@/lib/sponsorships/shared";
import { addActivityAction, convertInquiryAction, createLeadAction, updateInquiryAction } from "../../actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Sponsor inquiry" };
const day = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : "");

export default async function InquiryPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  await ensureSponsorshipSetup();
  const { id } = await params;
  const resources = await db.sponsorshipResource.findMany({ orderBy: { sortOrder: "asc" }, include: { levels: { orderBy: { sortOrder: "asc" } } } });
  const levelOptions = resources.flatMap((r) => r.levels.map((l) => ({ value: l.id, label: `${r.name}: ${l.name}` })));
  if (id === "new") {
    return (
      <>
        <PageHeader title="Add a lead" back={{ href: "/admin/sponsorships/inquiries/", label: "Inquiries" }} description="For a sponsor you talked to by phone, Facebook or in person." />
        <Card className="max-w-2xl">
          <ActionForm action={createLeadAction} className="space-y-3">
            <FormGrid>
              <TextField label="Business name" name="businessName" required />
              <TextField label="Contact name" name="contactName" />
              <TextField label="Email" name="email" type="email" />
              <TextField label="Phone" name="phone" />
              <TextField label="Website or Facebook" name="website" />
              <SelectField label="Where it came from" name="source" defaultValue="phone" options={INQUIRY_SOURCES.filter((s) => s !== "form").map((s) => ({ value: s, label: INQUIRY_SOURCE_LABEL[s] }))} />
              <SelectField label="Community resource" name="resourceId" placeholder="Not decided" options={resources.map((r) => ({ value: r.id, label: r.name }))} />
              <SelectField label="Level of interest" name="levelId" placeholder="Not sure" options={levelOptions} />
              <TextField label="Follow up on" name="followUpAt" type="date" />
            </FormGrid>
            <TextArea label="Notes" name="message" rows={3} />
            <Submit>Add lead</Submit>
          </ActionForm>
        </Card>
      </>
    );
  }
  const q = await db.sponsorshipInquiry.findUnique({ where: { id }, include: { resource: true, level: true, sponsor: { select: { id: true, name: true } }, activities: { orderBy: { createdAt: "desc" } } } });
  if (!q) notFound();
  return (
    <>
      <PageHeader title={q.businessName} back={{ href: "/admin/sponsorships/inquiries/", label: "Inquiries" }} eyebrow={`${isOneOf(INQUIRY_STATUSES, q.status) ? INQUIRY_STATUS_LABEL[q.status] : q.status} · ${q.resource?.name ?? "No resource yet"}`}
        actions={q.agreementId ? <Link href={`/admin/sponsorships/agreements/${q.agreementId}/`} className="btn-primary btn-sm">Open the agreement</Link>
          : <ActionButton action={convertInquiryAction} fields={{ id: q.id }} className="btn-primary btn-sm" confirm={{ title: "Convert into a sponsorship?", body: "Creates (or reuses) the sponsor profile from these details and a draft agreement for this resource and level. The inquiry is marked Won.", confirmLabel: "Convert" }}>Convert to sponsorship</ActionButton>} />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="space-y-6">
          <Card title="Contact (private)">
            <dl className="space-y-1 text-sm" data-testid="inquiry-contact">
              <div><dt className="inline text-slate-500">Contact: </dt><dd className="inline">{q.contactName}</dd></div>
              {q.email && <div><dt className="inline text-slate-500">Email: </dt><dd className="inline"><a className="text-brand-700 underline" href={`mailto:${q.email}`}>{q.email}</a></dd></div>}
              {q.phone && <div><dt className="inline text-slate-500">Phone: </dt><dd className="inline"><a className="text-brand-700 underline" href={`tel:${q.phone}`}>{q.phone}</a></dd></div>}
              {q.website && <div className="break-all"><dt className="inline text-slate-500">Web: </dt><dd className="inline"><a className="text-brand-700 underline" href={q.website} target="_blank" rel="noopener noreferrer">{q.website}</a></dd></div>}
              <div><dt className="inline text-slate-500">Level of interest: </dt><dd className="inline">{q.level?.name ?? "Not sure yet"}</dd></div>
              <div><dt className="inline text-slate-500">Source: </dt><dd className="inline">{isOneOf(INQUIRY_SOURCES, q.source) ? INQUIRY_SOURCE_LABEL[q.source] : q.source} · {formatDateTime(q.createdAt)}</dd></div>
              {q.sponsor && <div><dt className="inline text-slate-500">Sponsor profile: </dt><dd className="inline"><Link className="text-brand-700 underline" href={`/admin/sponsorships/sponsors/${q.sponsor.id}/`}>{q.sponsor.name}</Link></dd></div>}
            </dl>
            {q.message && <p className="mt-3 whitespace-pre-line rounded-xl bg-slate-50 p-3 text-sm">{q.message}</p>}
          </Card>
          <Card title="Pipeline">
            <ActionForm action={updateInquiryAction} className="space-y-3">
              <input type="hidden" name="id" value={q.id} />
              <FormGrid>
                <SelectField label="Status" name="status" defaultValue={q.status} options={INQUIRY_STATUSES.map((s) => ({ value: s, label: INQUIRY_STATUS_LABEL[s] }))} />
                <TextField label="Follow up on" name="followUpAt" type="date" defaultValue={day(q.followUpAt)} />
                <SelectField label="Community resource" name="resourceId" defaultValue={q.resourceId ?? ""} placeholder="Not decided" options={resources.map((r) => ({ value: r.id, label: r.name }))} />
                <SelectField label="Level of interest" name="levelId" defaultValue={q.levelId ?? ""} placeholder="Not sure" options={levelOptions} />
              </FormGrid>
              <TextArea label="Private notes" name="notes" rows={3} defaultValue={q.notes ?? ""} />
              <Submit>Save</Submit>
            </ActionForm>
          </Card>
        </div>
        <Card title="Communication history">
          <ActionForm action={addActivityAction} className="mb-4 space-y-2" resetOnSuccess>
            <input type="hidden" name="inquiryId" value={q.id} />
            <FormGrid><SelectField label="Type" name="kind" defaultValue="call" options={ACTIVITY_KINDS.map((k) => ({ value: k, label: ACTIVITY_LABEL[k] }))} /><TextField label="Next follow-up (optional)" name="followUpAt" type="date" /></FormGrid>
            <TextArea label="What happened" name="body" rows={2} required />
            <Submit className="btn-secondary btn-sm">Add to history</Submit>
          </ActionForm>
          <ol className="space-y-3" data-testid="activity">{q.activities.map((a) => (
            <li key={a.id} className="border-l-2 border-slate-200 pl-3 text-sm"><span className="text-xs font-semibold uppercase text-slate-500">{ACTIVITY_LABEL[a.kind as keyof typeof ACTIVITY_LABEL] ?? a.kind} · {formatDateTime(a.createdAt)}</span><p className="whitespace-pre-line text-slate-800">{a.body}</p></li>
          ))}</ol>
        </Card>
      </div>
    </>
  );
}
