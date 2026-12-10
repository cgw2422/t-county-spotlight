import Link from "next/link";
import { requireStaff } from "@/lib/auth";
import { db } from "@/lib/db";
import { PageHeader, Card } from "@/components/admin/page-header";
import { ListToolbar } from "@/components/admin/list-toolbar";
import { Pagination } from "@/components/admin/data-table";
import { ActionForm, Submit } from "@/components/admin/action-form";
import { SearchSelect } from "@/components/admin/search-select";
import { EmptyState } from "@/components/ui/empty-state";
import { cn } from "@/lib/utils";
import { freshLabel, RESTAURANT_FILTERS, restaurantFilterWhere } from "@/lib/dining/admin";
import { getDiningSettings } from "@/lib/dining/settings";
import { cuisineLabel } from "@/lib/dining/shared";
import { pageParams, spGet, type SP } from "../../_lib/list";
import { DiningNav } from "../_components/nav";
import { addDiningProfile } from "../actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Dining Guide restaurants" };

export default async function DiningRestaurants({ searchParams }: { searchParams: Promise<SP> }) {
  await requireStaff();
  const sp = await searchParams;
  const q = spGet(sp, "q"), filter = spGet(sp, "filter") || "all", city = spGet(sp, "city");
  const { page, take, skip, perPage } = pageParams(sp, 50);
  const s = await getDiningSettings();
  const where = {
    ...restaurantFilterWhere(filter, s.hoursMaxAgeDays),
    ...(q ? { name: { contains: q, mode: "insensitive" as const } } : {}),
    ...(city ? { city } : {}),
  };
  const [rows, total, cities] = await Promise.all([
    db.business.findMany({
      where, skip, take, orderBy: { name: "asc" },
      select: {
        id: true, name: true, city: true, slug: true, status: true, _count: { select: { owners: true, promotions: { where: { diningCategory: { not: null }, deletedAt: null, status: "APPROVED" } } } },
        dining: { select: { cuisines: true, hoursVerifiedAt: true, operatingStatus: true, pickerEligible: true, verificationStatus: true, countyCheck: true, conflicts: true } },
      },
    }),
    db.business.count({ where }),
    db.business.findMany({ where: restaurantFilterWhere("all", s.hoursMaxAgeDays), distinct: ["city"], select: { city: true }, orderBy: { city: "asc" } }),
  ]);
  const params = { q, filter, city };
  return (
    <>
      <PageHeader title="Restaurants & hours" description="Every restaurant in the guide is a business listing with a dining profile. Edit cuisines, hours, holiday hours and picker eligibility here." />
      <DiningNav active="restaurants" />
      <div className="mb-4 flex flex-wrap gap-2">
        {Object.entries(RESTAURANT_FILTERS).map(([k, label]) => (
          <Link key={k} href={`/admin/dining/restaurants/?filter=${k}${q ? `&q=${encodeURIComponent(q)}` : ""}`} className={cn("rounded-full px-3 py-1.5 text-sm font-medium ring-1", filter === k ? "bg-navy-900 text-white ring-navy-900" : "bg-white text-slate-700 ring-slate-200 hover:bg-slate-50")}>{label}</Link>
        ))}
      </div>
      <ListToolbar placeholder="Search restaurants…" filters={[{ name: "city", label: "Community", options: cities.filter((c) => c.city).map((c) => ({ value: c.city!, label: c.city! })) }]} />
      {rows.length === 0 ? (
        <EmptyState title="No restaurants here">Try another filter, import restaurants, or add an existing listing below.</EmptyState>
      ) : (
        <div className="card overflow-x-auto">
          <table className="table-base min-w-[760px]">
            <thead><tr><th>Restaurant</th><th>Cuisines</th><th>Hours</th><th>Status</th><th>Picker</th><th>Offers</th></tr></thead>
            <tbody>
              {rows.map((b) => {
                const d = b.dining!;
                const conflicts = Array.isArray(d.conflicts) ? d.conflicts.length : 0;
                const hl = freshLabel(d.hoursVerifiedAt, s.hoursMaxAgeDays);
                return (
                  <tr key={b.id}>
                    <td>
                      <Link href={`/admin/dining/restaurants/${b.id}/`} className="font-semibold text-navy-900 hover:underline">{b.name}</Link>
                      <div className="text-xs text-slate-500">{b.city ?? "No community"}{b._count.owners ? " · claimed" : " · unclaimed"}{b.status !== "PUBLISHED" ? ` · ${b.status.toLowerCase()}` : ""}</div>
                    </td>
                    <td className="text-sm">{d.cuisines.map(cuisineLabel).join(", ") || <span className="text-slate-400">None</span>}</td>
                    <td><span className={hl === "Verified" ? "badge-green" : "badge-amber"}>{hl}</span></td>
                    <td className="text-sm">
                      {d.operatingStatus === "operational" ? "Open for business" : d.operatingStatus.replace(/_/g, " ")}
                      {conflicts > 0 && <span className="badge-amber ml-1">{conflicts} conflict{conflicts > 1 ? "s" : ""}</span>}
                      {d.verificationStatus === "needs_review" && !conflicts && <span className="badge-amber ml-1">needs review</span>}
                      {d.countyCheck !== "inside" && <span className="badge-gray ml-1">location: {d.countyCheck}</span>}
                    </td>
                    <td>{d.pickerEligible ? <span className="badge-green">Included</span> : <span className="badge-gray">Left out</span>}</td>
                    <td className="tabular-nums">{b._count.promotions}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <Pagination total={total} page={page} perPage={perPage} basePath="/admin/dining/restaurants/" params={params} />
      <Card title="Add an existing listing to the guide" className="mt-6">
        <ActionForm action={addDiningProfile} className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
          <SearchSelect name="businessId" type="business" multiple={false} label="Business listing" placeholder="Search listings…" help="The listing stays the one public profile; the guide adds restaurant details to it." />
          <Submit className="btn-primary">Add to the guide</Submit>
        </ActionForm>
      </Card>
    </>
  );
}
