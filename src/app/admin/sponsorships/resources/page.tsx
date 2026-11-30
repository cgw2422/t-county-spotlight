import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { PageHeader, Card } from "@/components/admin/page-header";
import { DataTable } from "@/components/admin/data-table";
import { ActionForm, Submit } from "@/components/admin/action-form";
import { FormGrid, TextField } from "@/components/admin/form-field";
import { ensureSponsorshipSetup, levelAvailability } from "@/lib/sponsorships/server";
import { createResourceAction } from "../actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Sponsorship resources" };

export default async function ResourcesPage() {
  await requireAdmin();
  await ensureSponsorshipSetup();
  const rows = await db.sponsorshipResource.findMany({ orderBy: [{ sortOrder: "asc" }, { name: "asc" }] });
  const avail = new Map(await Promise.all(rows.map(async (r) => [r.id, await levelAvailability(r.id)] as const)));
  return (
    <>
      <PageHeader title="Community resources" back={{ href: "/admin/sponsorships/", label: "Sponsorships" }}
        description="Each community resource has its own sponsorship levels, limits, private pricing and public messaging. Resources without a page yet are ready for when they launch." />
      <DataTable rows={rows} rowKey={(r) => r.id}
        columns={[
          { header: "Resource", primary: true, cell: (r) => <div><Link className="font-semibold text-brand-700 hover:underline" href={`/admin/sponsorships/resources/${r.key}/`}>{r.name}</Link><span className="block text-xs text-slate-500">{r.path ?? "No page yet"} · {r.periodType === "seasonal" ? `Seasonal${r.seasonStart ? ` (${r.seasonStart} to ${r.seasonEnd})` : ""}` : "Year-round"}</span></div> },
          { header: "Sponsorships", cell: (r) => <span className={r.enabled ? "badge-green" : "badge-gray"}>{r.enabled ? "On" : "Off"}</span> },
          { header: "Open spots", cell: (r) => <span className="text-sm">{(avail.get(r.id) ?? []).filter((l) => l.active).map((l) => `${l.name.replace(" Sponsor", "")}: ${l.open}/${l.maxSponsors}`).join(" · ")}</span> },
          { header: "Inquiry button", hideOnMobile: true, cell: (r) => <span className="text-sm">{r.inquiriesEnabled ? "On (hidden when full)" : "Off"}</span> },
        ]} />
      <Card title="Add a future community resource" className="mt-6 max-w-2xl">
        <ActionForm action={createResourceAction} className="space-y-3">
          <FormGrid>
            <TextField label="Name" name="name" placeholder="Back to School Guide" required />
            <TextField label="Key (used by the page)" name="key" placeholder="back-to-school" required help="Letters, numbers and dashes. A developer adds the sponsor blocks to the page with this key." />
          </FormGrid>
          <Submit>Add resource</Submit>
        </ActionForm>
      </Card>
    </>
  );
}
