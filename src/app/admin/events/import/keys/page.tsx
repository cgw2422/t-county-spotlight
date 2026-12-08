import { KeyRound, Ban } from "lucide-react";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { absoluteUrl, formatDateTime } from "@/lib/utils";
import { PageHeader, Card, Notice } from "@/components/admin/page-header";
import { DataTable } from "@/components/admin/data-table";
import { ActionButton } from "@/components/admin/action-button";
import { EmptyState } from "@/components/ui/empty-state";
import { IMPORT_API_PATH } from "@/lib/event-import/spec";
import { ImportNav } from "../_components/nav";
import { CreateKeyForm } from "./create-key-form";
import { revokeImportKey } from "../actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Event import API keys" };

export default async function ImportKeysPage() {
  await requireAdmin();
  const keys = await db.eventImportApiKey.findMany({ orderBy: [{ revokedAt: { sort: "asc", nulls: "first" } }, { createdAt: "desc" }], include: { createdBy: { select: { name: true, email: true } }, _count: { select: { batches: true } } } });
  return (
    <>
      <PageHeader title="Import API keys" back={{ href: "/admin/events/", label: "Events" }} description={<>Keys let an external tool (such as an AI assistant) send events to <code className="rounded bg-slate-100 px-1">{absoluteUrl(IMPORT_API_PATH)}</code>. Imported events always wait for review.</>} />
      <ImportNav active="keys" isAdmin />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="card min-w-0 overflow-hidden">
          <DataTable
            rows={keys}
            rowKey={(k) => k.id}
            empty={<EmptyState icon={KeyRound} title="No API keys yet">Create one to connect an import tool.</EmptyState>}
            columns={[
              { header: "Key", primary: true, cell: (k) => <div data-testid="key-row"><p className="font-semibold text-slate-900">{k.name}</p><p className="font-mono text-xs text-slate-500">{k.prefix}_••••</p></div> },
              { header: "Status", cell: (k) => k.revokedAt ? <span className="badge-gray">Revoked {formatDateTime(k.revokedAt)}</span> : <span className="badge-green">Active</span> },
              { header: "Last used", cell: (k) => <span className="text-slate-600">{k.lastUsedAt ? formatDateTime(k.lastUsedAt) : "Never"}{k.requestCount ? ` · ${k.requestCount} requests` : ""}</span> },
              { header: "Imports", align: "right", cell: (k) => k._count.batches },
              { header: "Created", hideOnMobile: true, cell: (k) => <span className="text-slate-600">{formatDateTime(k.createdAt)}{k.createdBy ? ` by ${k.createdBy.name || k.createdBy.email}` : ""}</span> },
            ]}
            actions={(k) => !k.revokedAt && (
              <ActionButton action={revokeImportKey} fields={{ id: k.id }} confirm={{ title: `Revoke “${k.name}”?`, body: "Requests using this key are refused immediately. This can't be undone; create a new key if needed.", confirmLabel: "Revoke key", danger: true }}>
                <Ban className="h-4 w-4" /> Revoke
              </ActionButton>
            )}
          />
        </div>
        <aside className="space-y-6">
          <Card title="Create a key"><CreateKeyForm /></Card>
          <Notice tone="warn" title="Keep keys secret">The full key is shown once. Store it in the tool&apos;s secret settings — never in a web page, a shared document or front-end code. Only a fingerprint is stored here. Revoke a key as soon as it isn&apos;t needed or may have leaked.</Notice>
        </aside>
      </div>
    </>
  );
}
