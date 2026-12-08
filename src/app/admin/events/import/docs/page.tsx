import Link from "next/link";
import { FileText, FileSpreadsheet, FileJson, KeyRound } from "lucide-react";
import { requireStaff } from "@/lib/auth";
import { db } from "@/lib/db";
import { absoluteUrl } from "@/lib/utils";
import { PageHeader, Card, Notice } from "@/components/admin/page-header";
import { COMMUNITIES } from "@/lib/my-t-county-shared";
import { OUTSIDE_COUNTY_LABEL } from "@/lib/outside-county";
import { outsideAllowed } from "@/lib/outside-county-server";
import { API_RATE, EXAMPLE_REQUEST, IMPORT_API_PATH, IMPORT_FIELDS, IMPORT_FLAGS, importJsonSchema, MAX_EVENTS_PER_IMPORT, MAX_IMPORT_BYTES } from "@/lib/event-import/spec";
import { ERROR_CODES, EXAMPLE_ERRORS, EXAMPLE_SUCCESS } from "@/lib/event-import/docs";
import { ImportNav } from "../_components/nav";

export const dynamic = "force-dynamic";
export const metadata = { title: "Event import API docs" };

const Code = ({ children, testId }: { children: string; testId?: string }) => (
  <pre className="mt-2 max-h-[28rem] overflow-auto rounded-lg bg-navy-950 p-3 text-xs leading-relaxed text-slate-100" data-testid={testId}><code>{children}</code></pre>
);

export default async function ImportDocsPage() {
  const user = await requireStaff();
  const [categories, outside] = await Promise.all([db.eventCategory.findMany({ orderBy: { sortOrder: "asc" }, select: { name: true, slug: true } }), outsideAllowed("events")]);
  const base = absoluteUrl("/").replace(/\/$/, "");
  const url = `${base}${IMPORT_API_PATH}`;
  const fields = IMPORT_FIELDS.filter((f) => !f.csvOnly);
  return (
    <>
      <PageHeader title="Event import: API & formats" back={{ href: "/admin/events/", label: "Events" }} description="Everything an external tool or AI assistant needs to send events. All imports go to the review queue."
        actions={<a href="/admin/events/import/docs.md" className="btn-primary" download data-testid="docs-md"><FileText className="h-4 w-4" /> Download for an AI assistant (.md)</a>} />
      <ImportNav active="docs" isAdmin={user.role === "ADMIN"} />
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_300px]">
        <div className="min-w-0 space-y-6">
          <Card title="Endpoint & authentication">
            <dl className="space-y-3 text-sm">
              <div><dt className="font-semibold text-slate-800">Submit events</dt><dd><code className="break-all rounded bg-slate-100 px-1" data-testid="api-url">POST {url}</code></dd></div>
              <div><dt className="font-semibold text-slate-800">Fields, categories, communities</dt><dd><code className="break-all rounded bg-slate-100 px-1">GET {url}</code></dd></div>
              <div><dt className="font-semibold text-slate-800">Batch status</dt><dd><code className="break-all rounded bg-slate-100 px-1">GET {url}{"{batch_id}"}/</code></dd></div>
              <div><dt className="font-semibold text-slate-800">Authentication</dt><dd>Header <code className="rounded bg-slate-100 px-1">Authorization: Bearer &lt;API key&gt;</code>. {user.role === "ADMIN" ? <Link href="/admin/events/import/keys/" className="font-semibold text-brand-700 hover:underline">Create or revoke keys</Link> : "Administrators create and revoke keys."}</dd></div>
              <div><dt className="font-semibold text-slate-800">Retries</dt><dd>Send <code className="rounded bg-slate-100 px-1">Idempotency-Key: &lt;unique string&gt;</code>. Repeating a request with the same key and body returns the first result and queues nothing new.</dd></div>
              <div><dt className="font-semibold text-slate-800">Limits</dt><dd>{MAX_EVENTS_PER_IMPORT} events and {Math.round(MAX_IMPORT_BYTES / 1000)} KB per request · {API_RATE.perMinute} imports/minute and {API_RATE.perHour}/hour per key · times in Eastern Time (America/New_York).</dd></div>
            </dl>
          </Card>

          <Card title="Fields" description="JSON keys and CSV columns use the same names. Only the event name and start date (plus a start time, unless all day) are required.">
            <div className="-mx-4 overflow-x-auto sm:mx-0">
              <table className="table-base text-sm" data-testid="fields-table">
                <thead><tr><th>Field</th><th>Required</th><th>Format</th><th className="min-w-[260px]">Notes</th></tr></thead>
                <tbody>
                  {fields.map((f) => (
                    <tr key={f.key}>
                      <td className="whitespace-nowrap font-mono text-xs">{f.key}</td>
                      <td>{f.required ? <span className="badge-red">Required</span> : f.key === "start_time" ? <span className="badge-amber">Unless all day</span> : <span className="text-slate-500">Optional</span>}</td>
                      <td className="text-slate-600">{f.type}{f.values ? `: ${f.values.join(", ")}` : ""}</td>
                      <td className="text-slate-700">{f.help}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-3 text-sm text-slate-600">CSV files use <code>recurrence_frequency</code>, <code>recurrence_interval</code>, <code>recurrence_until</code> and <code>recurrence_count</code> columns instead of the <code>recurrence</code> object.</p>
          </Card>

          <Card title="Example request (3 events)">
            <Code>{`curl -X POST "${url}" \\\n  -H "Authorization: Bearer $TCC_EVENT_IMPORT_KEY" \\\n  -H "Content-Type: application/json" \\\n  -H "Idempotency-Key: scan-2026-12-05" \\\n  --data @events.json`}</Code>
            <Code testId="example-json">{JSON.stringify(EXAMPLE_REQUEST, null, 2)}</Code>
          </Card>

          <Card title="Example responses">
            <p className="text-sm text-slate-700"><strong>201 Created</strong> (or 200 with <code>&quot;idempotent_replay&quot;: true</code> on a retry):</p>
            <Code>{JSON.stringify(EXAMPLE_SUCCESS(base), null, 2)}</Code>
            <p className="mt-4 text-sm text-slate-700"><strong>Errors</strong> share one shape:</p>
            <Code>{EXAMPLE_ERRORS.map((e) => `HTTP ${e.status}\n${JSON.stringify(e.body, null, 2)}`).join("\n\n")}</Code>
            <ul className="mt-3 space-y-1 text-sm text-slate-700">{ERROR_CODES.map(([s, c, why]) => <li key={c}><code className="rounded bg-slate-100 px-1">{s} {c}</code> — {why}</li>)}</ul>
          </Card>

          <Card title="Review flags" description="Each event gets one flag (in API results and in the review queue).">
            <ul className="space-y-1.5 text-sm">{Object.entries(IMPORT_FLAGS).map(([k, v]) => <li key={k}><code className="rounded bg-slate-100 px-1">{k}</code> <strong>{v.label}</strong> — {v.help}</li>)}</ul>
            <p className="mt-3 text-sm text-slate-600">Duplicates are checked against published and pending events, everything waiting in this queue and earlier rows of the same import, using names (including similar titles), dates and times, venue/address/community, source URLs and external IDs. Matches are never overwritten automatically: a reviewer can apply chosen changes or unpublish a canceled event.</p>
          </Card>

          <Card title="JSON Schema">
            <Code testId="json-schema">{JSON.stringify(importJsonSchema(url), null, 2)}</Code>
          </Card>
        </div>
        <aside className="min-w-0 space-y-6">
          <Card title="Downloads">
            <ul className="space-y-2 text-sm">
              <li><a href="/admin/events/import/template.csv" download className="inline-flex items-center gap-2 font-semibold text-brand-700 hover:underline"><FileSpreadsheet className="h-4 w-4" /> CSV template</a></li>
              <li><a href="/admin/events/import/example.json" download className="inline-flex items-center gap-2 font-semibold text-brand-700 hover:underline"><FileJson className="h-4 w-4" /> JSON example</a></li>
              <li><a href="/admin/events/import/docs.md" download className="inline-flex items-center gap-2 font-semibold text-brand-700 hover:underline"><FileText className="h-4 w-4" /> Full instructions (.md)</a></li>
            </ul>
          </Card>
          <Card title="API keys">
            <ol className="list-decimal space-y-1.5 pl-5 text-sm text-slate-700">
              <li>An administrator opens <strong>Events → Import → API keys</strong>.</li>
              <li>Name the key and choose <strong>Create API key</strong>. Copy it immediately — it&apos;s shown once.</li>
              <li>Store it in the AI tool&apos;s secret settings, never in a web page or shared document.</li>
              <li>Revoke it on the same page when it&apos;s no longer needed or may have leaked. Requests with it stop at once.</li>
            </ol>
            {user.role === "ADMIN" && <Link href="/admin/events/import/keys/" className="btn-secondary btn-sm mt-3"><KeyRound className="h-4 w-4" /> Manage keys</Link>}
          </Card>
          <Card title="Categories">
            {categories.length ? <ul className="space-y-0.5 text-sm" data-testid="doc-categories">{categories.map((c) => <li key={c.slug}>{c.name} <code className="text-xs text-slate-500">{c.slug}</code></li>)}</ul> : <p className="text-sm text-slate-500">No categories yet.</p>}
          </Card>
          <Card title="Communities">
            <p className="text-sm text-slate-700">{COMMUNITIES.map((c) => c.name).join(", ")}, <strong>{OUTSIDE_COUNTY_LABEL}</strong>.</p>
            {!outside && <div className="mt-3"><Notice tone="warn">Events outside the county are turned off (Admin → Community pages), so outside events are flagged as invalid.</Notice></div>}
          </Card>
        </aside>
      </div>
    </>
  );
}
