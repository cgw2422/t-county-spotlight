import Link from "next/link";
import { Download, FileJson, FileSpreadsheet } from "lucide-react";
import { requireStaff } from "@/lib/auth";
import { PageHeader, Card, Notice } from "@/components/admin/page-header";
import { MAX_EVENTS_PER_IMPORT, MAX_IMPORT_BYTES } from "@/lib/event-import/spec";
import { ImportNav } from "../_components/nav";
import { UploadForm } from "./upload-form";

export const dynamic = "force-dynamic";
export const metadata = { title: "Import events" };

export default async function NewImportPage() {
  const user = await requireStaff();
  return (
    <>
      <PageHeader title="Import events" back={{ href: "/admin/events/", label: "Events" }} description="Upload a CSV or JSON file, or paste JSON. Every event is checked, matched and sent to the review queue — nothing is published until you approve it." />
      <ImportNav active="new" isAdmin={user.role === "ADMIN"} />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <Card title="Upload or paste">
          <UploadForm />
        </Card>
        <aside className="space-y-6">
          <Card title="Templates">
            <ul className="space-y-2 text-sm">
              <li><a href="/admin/events/import/template.csv" className="inline-flex items-center gap-2 font-semibold text-brand-700 hover:underline" download data-testid="csv-template"><FileSpreadsheet className="h-4 w-4" /> CSV template (3 example rows)</a></li>
              <li><a href="/admin/events/import/example.json" className="inline-flex items-center gap-2 font-semibold text-brand-700 hover:underline" download><FileJson className="h-4 w-4" /> JSON example (3 events)</a></li>
              <li><Link href="/admin/events/import/docs/" className="inline-flex items-center gap-2 font-semibold text-brand-700 hover:underline"><Download className="h-4 w-4" /> Field reference and API docs</Link></li>
            </ul>
          </Card>
          <Notice title="Good to know">
            Up to {MAX_EVENTS_PER_IMPORT} events and {Math.round(MAX_IMPORT_BYTES / 1000)} KB per file. Times are Eastern (America/New_York). Businesses, churches and nonprofits are only linked when they already exist on the site. Imported community events never count against a business&apos;s membership event limit. Image URLs are kept for review only.
          </Notice>
        </aside>
      </div>
    </>
  );
}
