import { requireStaff } from "@/lib/auth";
import { db } from "@/lib/db";
import { PageHeader, Card } from "@/components/admin/page-header";
import { SearchSelect } from "@/components/admin/search-select";
import { OfferForm } from "@/components/dining/offer-form";
import { Submit } from "@/components/admin/action-form";
import { spGet, type SP } from "../../../_lib/list";
import { DiningNav } from "../../_components/nav";
import { saveDiningPromotion } from "../../actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Add a dining offer" };

export default async function NewOffer({ searchParams }: { searchParams: Promise<SP> }) {
  await requireStaff();
  const sp = await searchParams;
  const bid = spGet(sp, "businessId");
  const b = bid ? await db.business.findFirst({ where: { id: bid, deletedAt: null }, select: { id: true, name: true, city: true } }) : null;
  return (
    <>
      <PageHeader title="Add a dining offer" back={{ href: "/admin/dining/promotions/", label: "Offers" }}
        description="Kids Eat Free, discounted kids meals, daily specials and deals. Record where you found it; it shows publicly once approved and verified." />
      <DiningNav active="promotions" />
      <Card>
        <OfferForm action={saveDiningPromotion} mode="admin" d={{ businessId: b?.id }} submitLabel="Save for review"
          businessField={<SearchSelect name="businessId" type="business" multiple={false} label="Restaurant" initial={b ? [{ id: b.id, label: b.name, sub: b.city }] : []} placeholder="Search restaurants…" />}
          extraButtons={<Submit name="intent" value="approve" className="btn-secondary">Save and approve</Submit>} />
      </Card>
    </>
  );
}
