import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { PageHeader, Card } from "@/components/admin/page-header";
import { ActionForm, Submit } from "@/components/admin/action-form";
import { ActionButton } from "@/components/admin/action-button";
import { MediaField } from "@/components/admin/media-picker";
import { Checkbox, FormGrid, SelectField, TextField } from "@/components/admin/form-field";
import { SPONSOR_POSITIONS, SPONSOR_POSITION_LABEL } from "@/lib/lights/shared";
import { deleteSponsorAction, saveSponsorAction } from "../actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Christmas Lights sponsors" };

type S = { id: string; name: string; logoUrl: string | null; url: string | null; tier: string; position: string; tagline: string | null; sortOrder: number; active: boolean; season: number | null };

function SponsorForm({ s }: { s?: S }) {
  return (
    <ActionForm action={saveSponsorAction} className="space-y-3" resetOnSuccess={!s}>
      {s && <input type="hidden" name="id" value={s.id} />}
      <FormGrid>
        <TextField label="Sponsor name" name="name" required defaultValue={s?.name ?? ""} />
        <TextField label="Link" name="url" type="url" defaultValue={s?.url ?? ""} placeholder="https://" />
        <SelectField label="Level" name="tier" defaultValue={s?.tier ?? "supporting"} options={[{ value: "presenting", label: "Presenting sponsor (one at a time)" }, { value: "supporting", label: "Supporting sponsor" }]} />
        <SelectField label="Where it shows" name="position" defaultValue={s?.position ?? "footer"} options={SPONSOR_POSITIONS.map((p) => ({ value: p, label: SPONSOR_POSITION_LABEL[p] }))} help="The presenting sponsor always shows under the countdown." />
        <TextField label="Short line (optional)" name="tagline" defaultValue={s?.tagline ?? ""} />
        <TextField label="Order" name="sortOrder" type="number" defaultValue={String(s?.sortOrder ?? 0)} />
        <TextField label="Season (empty = every season)" name="season" type="number" defaultValue={s?.season ? String(s.season) : ""} />
      </FormGrid>
      <MediaField name="logoUrl" label="Logo" defaultValue={s?.logoUrl ?? ""} aspect="aspect-[3/1]" />
      <Checkbox name="active" label="Active (shown on the guide)" defaultChecked={s?.active ?? true} />
      <Submit>{s ? "Save sponsor" : "Add sponsor"}</Submit>
    </ActionForm>
  );
}

export default async function LightsSponsorsPage() {
  await requireAdmin();
  const sponsors = await db.lightSponsor.findMany({ orderBy: [{ tier: "asc" }, { sortOrder: "asc" }, { name: "asc" }] });
  return (
    <>
      <PageHeader title="Christmas Lights sponsors" back={{ href: "/admin/lights/", label: "Christmas Lights" }}
        description="An optional presenting sponsor and any number of supporting sponsors. Sponsor sections are hidden when there are no active sponsors." />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Add a sponsor"><SponsorForm /></Card>
        <div className="space-y-4" data-testid="sponsor-list">
          {sponsors.length === 0 && <Card><p className="text-sm text-slate-500">No sponsors yet, so the guide shows no sponsor sections.</p></Card>}
          {sponsors.map((s) => (
            <details key={s.id} className="card p-4">
              <summary className="flex cursor-pointer items-center justify-between gap-2">
                <span><strong className="text-navy-900">{s.name}</strong> <span className={s.tier === "presenting" ? "badge-amber" : "badge-gray"}>{s.tier === "presenting" ? "Presenting" : "Supporting"}</span>{!s.active && <span className="badge-gray ml-1">Inactive</span>}</span>
                <span className="text-xs text-slate-500">{s.season ?? "Every season"}</span>
              </summary>
              <div className="mt-4"><SponsorForm s={s} /></div>
              <div className="mt-3 border-t border-slate-100 pt-3"><ActionButton action={deleteSponsorAction} fields={{ id: s.id }} className="btn-ghost btn-sm text-red-600" reloadOnSuccess confirm={{ title: `Remove ${s.name}?`, confirmLabel: "Remove", danger: true }}>Remove sponsor</ActionButton></div>
            </details>
          ))}
        </div>
      </div>
    </>
  );
}
