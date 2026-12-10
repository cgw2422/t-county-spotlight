import { requireStaff } from "@/lib/auth";
import { PageHeader, Card, Notice } from "@/components/admin/page-header";
import { ActionForm, Submit } from "@/components/admin/action-form";
import { COMMUNITIES } from "@/lib/my-t-county-shared";
import { getDiningSettings } from "@/lib/dining/settings";
import { apifyConfigured } from "@/lib/dining/import-server";
import { IMPORT_COLUMNS } from "@/lib/dining/import-normalize";
import { DiningNav } from "../../_components/nav";
import { createDiscovery, uploadRestaurants } from "../../actions";
import { DiscoveryForm } from "./discovery-form";

export const dynamic = "force-dynamic";
export const metadata = { title: "New restaurant import" };

export default async function NewImport() {
  const user = await requireStaff();
  const s = await getDiningSettings();
  const isAdmin = user.role === "ADMIN";
  return (
    <>
      <PageHeader title="New restaurant import" back={{ href: "/admin/dining/import/", label: "Import" }} />
      <DiningNav active="import" />
      <div className="grid gap-4 xl:grid-cols-2">
        <Card title="Discover restaurants with Apify (Google Maps data)" description="Searches the whole county map area (including villages and rural roads) or chosen communities. Places outside Tuscarawas County, closed places and low-rated places with many reviews are skipped automatically; new places with few reviews are kept.">
          {!apifyConfigured() && <Notice tone="warn">APIFY_TOKEN isn&apos;t set on the server. You can still prepare an estimate, but nothing can start until the token is added.</Notice>}
          {isAdmin ? (
            <DiscoveryForm action={createDiscovery} communities={COMMUNITIES.map((c) => c.name)} defaults={{ terms: s.searchTerms, perPlace: s.costPerPlaceCents, perDetail: s.costPerDetailCents, maxRun: s.maxRunCostCents }} />
          ) : <p className="text-sm text-slate-600">Only administrators can prepare paid discovery runs.</p>}
        </Card>
        <Card title="Upload a CSV or JSON file" description="For lists you gathered yourself (chamber lists, research spreadsheets). The same matching, duplicate and county checks apply.">
          <ActionForm action={uploadRestaurants} className="space-y-3">
            <div className="flex gap-4 text-sm">
              <label className="flex min-h-10 items-center gap-2"><input type="radio" name="format" value="csv" defaultChecked /> CSV</label>
              <label className="flex min-h-10 items-center gap-2"><input type="radio" name="format" value="json" /> JSON</label>
            </div>
            <input type="file" name="file" accept=".csv,.json,text/csv,application/json" className="block w-full text-sm" />
            <label className="block text-sm"><span className="label">…or paste</span><textarea name="pasted" rows={5} className="input font-mono text-xs" /></label>
            <Submit className="btn-primary">Upload for review</Submit>
          </ActionForm>
          <div className="mt-4 text-sm text-slate-700">
            <p className="font-semibold">Columns</p>
            <p className="mt-1 break-words font-mono text-xs text-slate-600">{IMPORT_COLUMNS.join(", ")}</p>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-slate-600">
              <li><code>name</code> is required; everything else is optional. Leave unknown values blank: never guess.</li>
              <li><code>cuisines</code>, <code>meals</code>, <code>popular_items</code>: separate with <code>|</code>.</li>
              <li><code>hours</code>: <code>Mon 11:00-21:00; Tue closed; Fri 11:00-14:00,17:00-23:00</code> (24-hour clock; days left out stay unknown).</li>
              <li><code>price_level</code>: 1 budget, 2 moderate, 3 higher-end. Yes/no columns accept yes/no.</li>
              <li><code>latitude</code>/<code>longitude</code> are needed to confirm a restaurant is inside the county.</li>
              <li>JSON: an array of objects with the same keys (or <code>{"{"}&quot;restaurants&quot;: [...]{"}"}</code>).</li>
            </ul>
            <a href="/admin/dining/import/template.csv" className="mt-2 inline-block font-semibold text-brand-700 hover:underline">Download the CSV template</a>
          </div>
        </Card>
      </div>
    </>
  );
}
