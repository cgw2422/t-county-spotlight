import Link from "next/link";
import { notFound } from "next/navigation";
import { ExternalLink, Plus } from "lucide-react";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { PageHeader, Card, Notice } from "@/components/admin/page-header";
import { ActionForm, Submit } from "@/components/admin/action-form";
import { ActionButton } from "@/components/admin/action-button";
import { Checkbox, FormGrid, SelectField, TextArea, TextField } from "@/components/admin/form-field";
import { DataTable } from "@/components/admin/data-table";
import { SponsorBandView, SponsorsSectionView } from "@/components/sponsorships/sponsor-blocks";
import { ensureSponsorshipSetup, getPublicSponsorship, levelAvailability } from "@/lib/sponsorships/server";
import { CTA_PLACEMENTS, PLACEMENT_LABEL, PRESENTING_PLACEMENTS, SUPPORTING_PLACEMENTS, AGREEMENT_STATUS_LABEL, DISPLAY_STYLES, DISPLAY_STYLE_LABEL, PAYMENT_STATUS_LABEL, formatMoney, isLive, isOneOf, AGREEMENT_STATUSES, PAYMENT_STATUSES } from "@/lib/sponsorships/shared";
import { deleteLevelAction, saveLevelAction, saveResourceAction } from "../../actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Sponsorship resource" };
const day = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : "");

type Level = { id: string; name: string; displayStyle: string; publicLabel: string | null; maxSponsors: number; priceCents: number | null; pricingNote: string | null; showDescription: boolean; active: boolean; sortOrder: number };

function LevelForm({ resourceId, l }: { resourceId: string; l?: Level }) {
  return (
    <ActionForm action={saveLevelAction} className="space-y-3">
      {l ? <input type="hidden" name="id" value={l.id} /> : <input type="hidden" name="resourceId" value={resourceId} />}
      <FormGrid>
        <TextField label="Level name" name="name" required defaultValue={l?.name ?? ""} placeholder="Gold Sponsor" />
        <SelectField label="Display" name="displayStyle" defaultValue={l?.displayStyle ?? "supporting"} options={DISPLAY_STYLES.map((s) => ({ value: s, label: DISPLAY_STYLE_LABEL[s] }))} />
        <TextField label="Public heading" name="publicLabel" defaultValue={l?.publicLabel ?? ""} placeholder={l?.displayStyle === "presenting" ? "Proudly Presented By" : "Community Sponsors"} />
        <TextField label="Maximum sponsors" name="maxSponsors" type="number" min={0} max={100} defaultValue={String(l?.maxSponsors ?? 1)} />
        <TextField label="Price (private)" name="price" defaultValue={l?.priceCents != null ? (l.priceCents / 100).toFixed(2) : ""} placeholder="500" help="Only admins see this. Never shown publicly." />
        <TextField label="Order" name="sortOrder" type="number" defaultValue={String(l?.sortOrder ?? 0)} />
      </FormGrid>
      <TextField label="Pricing note (private)" name="pricingNote" defaultValue={l?.pricingNote ?? ""} placeholder="Includes 2 newsletter mentions" />
      <div className="flex flex-wrap gap-4"><Checkbox name="showDescription" label="Show the sponsor’s short description" defaultChecked={l?.showDescription ?? false} /><Checkbox name="active" label="Active" defaultChecked={l?.active ?? true} /></div>
      <Submit className="btn-secondary btn-sm">{l ? "Save level" : "Add level"}</Submit>
    </ActionForm>
  );
}

export default async function ResourceDetail({ params }: { params: Promise<{ key: string }> }) {
  await requireAdmin();
  await ensureSponsorshipSetup();
  const { key } = await params;
  const r = await db.sponsorshipResource.findUnique({ where: { key } });
  if (!r) notFound();
  const [levels, agreements, preview] = await Promise.all([
    levelAvailability(r.id),
    db.sponsorshipAgreement.findMany({ where: { resourceId: r.id }, orderBy: [{ status: "asc" }, { displayOrder: "asc" }, { startsAt: "desc" }], include: { sponsor: { select: { name: true } }, level: { select: { name: true } }, payments: { select: { amountCents: true } } } }),
    getPublicSponsorship(r.key, new Date(), { preview: true }),
  ]);
  const live = agreements.filter((a) => isLive(a));
  return (
    <>
      <PageHeader title={r.name} back={{ href: "/admin/sponsorships/resources/", label: "Community resources" }} eyebrow={r.enabled ? "Sponsorships on" : "Sponsorships off"}
        actions={<div className="flex gap-2">{r.path && <Link href={r.path} target="_blank" className="btn-ghost btn-sm"><ExternalLink className="h-4 w-4" /> View page</Link>}<Link href={`/admin/sponsorships/agreements/new/?resource=${r.key}`} className="btn-primary btn-sm"><Plus className="h-4 w-4" /> Add sponsorship</Link></div>} />
      {!r.path && <div className="mb-4"><Notice tone="info" title="No public page yet">This resource is ready for sponsorships; sponsors appear once its page is built and enabled.</Notice></div>}
      <div className="grid gap-6 xl:grid-cols-2">
        <Card title="Settings & public messaging">
          <ActionForm action={saveResourceAction} className="space-y-3">
            <input type="hidden" name="key" value={r.key} />
            <div className="flex flex-wrap gap-4"><Checkbox name="enabled" label="Show sponsors on this resource" defaultChecked={r.enabled} /><Checkbox name="inquiriesEnabled" label="Show “Become a Sponsor” (hidden automatically when full)" defaultChecked={r.inquiriesEnabled} /></div>
            <TextField label="Name" name="name" defaultValue={r.name} />
            <TextField label="Invitation headline" name="ctaHeadline" defaultValue={r.ctaHeadline ?? ""} />
            <TextArea label="Invitation description" name="ctaDescription" rows={2} defaultValue={r.ctaDescription ?? ""} />
            <FormGrid>
              <TextField label="Button text" name="ctaButton" defaultValue={r.ctaButton ?? "Become a Sponsor"} />
              <TextField label="Public page" name="path" defaultValue={r.path ?? ""} placeholder="/lights/" />
              <SelectField label="Sponsorship period" name="periodType" defaultValue={r.periodType} options={[{ value: "seasonal", label: "Seasonal" }, { value: "year_round", label: "Year-round" }]} />
              <SelectField label="Style" name="theme" defaultValue={r.theme} options={[{ value: "light", label: "Standard" }, { value: "dark", label: "Seasonal (dark header)" }]} />
              <TextField label="Season starts (MM-DD)" name="seasonStart" defaultValue={r.seasonStart ?? ""} placeholder="11-01" />
              <TextField label="Season ends (MM-DD)" name="seasonEnd" defaultValue={r.seasonEnd ?? ""} placeholder="01-10" help="Seasonal agreements end on this date automatically." />
              <TextField label="Order in lists" name="sortOrder" type="number" defaultValue={String(r.sortOrder)} />
              <SelectField label="Presenting sponsor" name="presentingPlacement" defaultValue={r.presentingPlacement} options={PRESENTING_PLACEMENTS.map((p) => ({ value: p, label: PLACEMENT_LABEL[p] }))} />
              <SelectField label="Supporting sponsors" name="supportingPlacement" defaultValue={r.supportingPlacement} options={SUPPORTING_PLACEMENTS.map((p) => ({ value: p, label: PLACEMENT_LABEL[p] }))} />
              <SelectField label="“Become a Sponsor” invitation" name="ctaPlacement" defaultValue={r.ctaPlacement} options={CTA_PLACEMENTS.map((p) => ({ value: p, label: PLACEMENT_LABEL[p] }))} help="Shown in one place at most, and only while a spot is open." />
            </FormGrid>
            <Submit>Save settings</Submit>
          </ActionForm>
        </Card>
        <Card title="Preview" description="How the sponsor placements look right now (including when sponsorships are off).">
          <div className="space-y-4" data-testid="sp-preview">
            {preview && <div className={r.theme === "dark" ? "rounded-2xl bg-gradient-to-b from-[#0b1f3a] to-[#7a0f1d] p-4" : "rounded-2xl bg-white p-4 ring-1 ring-slate-200"}>
              <p className={r.theme === "dark" ? "mb-2 text-xs font-semibold uppercase text-white/70" : "mb-2 text-xs font-semibold uppercase text-slate-500"}>Below the page header</p>
              {preview.presenting.length || preview.topCta ? <SponsorBandView data={preview} /> : <p className={r.theme === "dark" ? "text-sm text-white/70" : "text-sm text-slate-500"}>Nothing is shown here (no presenting sponsor, and the invitation isn&rsquo;t placed here).</p>}
            </div>}
            {preview && <div><p className="mb-2 text-xs font-semibold uppercase text-slate-500">Sponsors section</p>{preview.supporting.length || preview.bottomCta ? <SponsorsSectionView data={preview} /> : <p className="text-sm text-slate-500">No supporting sponsors and the invitation is hidden: nothing is shown.</p>}</div>}
          </div>
        </Card>
      </div>
      <Card title="Sponsorship levels" className="mt-6" description="Prices are private. The invitation shows while any active level has an open spot.">
        <div className="grid gap-4 lg:grid-cols-2">
          {levels.map((l) => (
            <details key={l.id} className="rounded-xl border border-slate-200 p-4" data-testid="level">
              <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2">
                <span><strong className="text-navy-900">{l.name}</strong> <span className="text-sm text-slate-500">{l.used} of {l.maxSponsors} taken · {formatMoney(l.priceCents)}</span></span>
                {!l.active && <span className="badge-gray">Off</span>}
              </summary>
              <div className="mt-3"><LevelForm resourceId={r.id} l={l} /></div>
              <div className="mt-2"><ActionButton action={deleteLevelAction} fields={{ id: l.id }} className="btn-ghost btn-sm text-red-600" reloadOnSuccess confirm={{ title: `Delete ${l.name}?`, body: "Only possible when no agreements use it.", confirmLabel: "Delete", danger: true }}>Delete level</ActionButton></div>
            </details>
          ))}
          <details className="rounded-xl border border-dashed border-slate-300 p-4"><summary className="cursor-pointer font-semibold text-brand-700">+ Add a sponsorship level</summary><div className="mt-3"><LevelForm resourceId={r.id} /></div></details>
        </div>
      </Card>
      <Card title={`Sponsorships (${live.length} live now)`} className="mt-6">
        <DataTable rows={agreements} rowKey={(a) => a.id} empty={<p className="text-sm text-slate-500">No sponsorships yet.</p>}
          columns={[
            { header: "Sponsor", primary: true, cell: (a) => <Link href={`/admin/sponsorships/agreements/${a.id}/`} className="font-semibold text-brand-700 hover:underline">{a.sponsor.name}</Link> },
            { header: "Level", cell: (a) => <span className="text-sm">{a.level.name}</span> },
            { header: "Status", cell: (a) => <span className={isLive(a) ? "badge-green" : a.status === "expired" ? "badge-gray" : "badge-amber"}>{isLive(a) ? "Live" : isOneOf(AGREEMENT_STATUSES, a.status) ? AGREEMENT_STATUS_LABEL[a.status] : a.status}{a.status === "active" && !isLive(a) && a.startsAt > new Date() ? " (starts later)" : ""}</span> },
            { header: "Dates", hideOnMobile: true, cell: (a) => <span className="text-xs text-slate-600">{day(a.startsAt)} – {day(a.endsAt) || "no end"}</span> },
            { header: "Price / paid", align: "right", cell: (a) => <span className="text-sm">{formatMoney(a.priceCents)} / {formatMoney(a.payments.reduce((s, p) => s + p.amountCents, 0))}<span className="block text-xs text-slate-500">{isOneOf(PAYMENT_STATUSES, a.paymentStatus) ? PAYMENT_STATUS_LABEL[a.paymentStatus] : a.paymentStatus}</span></span> },
            { header: "Order", align: "right", hideOnMobile: true, cell: (a) => <span className="text-sm">{a.displayOrder}</span> },
          ]} />
      </Card>
    </>
  );
}
