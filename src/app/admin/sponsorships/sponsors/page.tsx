import Link from "next/link";
import { Plus } from "lucide-react";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { PageHeader } from "@/components/admin/page-header";
import { DataTable } from "@/components/admin/data-table";
import { LinkTabs } from "@/components/admin/tabs";
import { EmptyState } from "@/components/ui/empty-state";
import { formatMoney, isLive } from "@/lib/sponsorships/shared";
import { spGet, type SP } from "../../_lib/list";

export const dynamic = "force-dynamic";
export const metadata = { title: "Sponsors" };

export default async function SponsorsPage({ searchParams }: { searchParams: Promise<SP> }) {
  await requireAdmin();
  const sp = await searchParams;
  const q = spGet(sp, "q").slice(0, 100);
  const archived = spGet(sp, "archived") === "1";
  const rows = await db.sponsor.findMany({
    where: { archived, ...(q ? { OR: [{ name: { contains: q, mode: "insensitive" } }, { contactName: { contains: q, mode: "insensitive" } }, { contactEmail: { contains: q, mode: "insensitive" } }] } : {}) },
    orderBy: { name: "asc" }, take: 500,
    include: { business: { select: { name: true } }, agreements: { select: { status: true, startsAt: true, endsAt: true, priceCents: true, resource: { select: { name: true } } } } },
  });
  return (
    <>
      <PageHeader title="Sponsors" back={{ href: "/admin/sponsorships/", label: "Sponsorships" }} description="One profile per business, used for every sponsorship it has with any resource."
        actions={<Link href="/admin/sponsorships/sponsors/new/" className="btn-primary btn-sm"><Plus className="h-4 w-4" /> New sponsor</Link>} />
      <LinkTabs className="mb-3" items={[{ label: "Current", href: "/admin/sponsorships/sponsors/", active: !archived }, { label: "Archived", href: "/admin/sponsorships/sponsors/?archived=1", active: archived }]} />
      <form method="get" className="mb-4 flex gap-2">{archived && <input type="hidden" name="archived" value="1" />}<input name="q" defaultValue={q} className="input max-w-sm" placeholder="Search sponsors or contacts" /><button className="btn-secondary btn-sm">Search</button></form>
      <DataTable rows={rows} rowKey={(r) => r.id} empty={<EmptyState title="No sponsors yet">Create one, or convert an inquiry.</EmptyState>}
        columns={[
          { header: "Sponsor", primary: true, cell: (r) => <div className="flex items-center gap-3">{r.logoUrl ? <img src={r.logoUrl} alt="" className="h-8 w-16 object-contain" /> // eslint-disable-line @next/next/no-img-element
 : <span className="h-8 w-16 rounded bg-slate-100" />}<div><Link className="font-semibold text-brand-700 hover:underline" href={`/admin/sponsorships/sponsors/${r.id}/`}>{r.name}</Link>{r.business && <span className="block text-xs text-slate-500">Listing: {r.business.name}</span>}</div></div> },
          { header: "Live sponsorships", cell: (r) => <span className="text-sm">{r.agreements.filter((a) => isLive(a)).map((a) => a.resource.name).join(", ") || "—"}</span> },
          { header: "All-time agreed", align: "right", hideOnMobile: true, cell: (r) => <span className="text-sm">{formatMoney(r.agreements.reduce((s, a) => s + a.priceCents, 0))}</span> },
          { header: "Contact (private)", hideOnMobile: true, cell: (r) => <span className="text-xs text-slate-600">{[r.contactName, r.contactEmail, r.contactPhone].filter(Boolean).join(" · ") || "—"}</span> },
        ]} />
    </>
  );
}
