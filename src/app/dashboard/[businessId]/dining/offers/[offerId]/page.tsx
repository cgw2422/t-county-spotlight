import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireBusinessAccess } from "@/lib/auth";
import { Hint, PageHeader, Panel } from "@/components/dashboard/shell";
import { OfferForm } from "@/components/dining/offer-form";
import { toDateInput } from "@/lib/utils";
import { saveOwnerOffer } from "../../actions";

export const metadata: Metadata = { title: "Edit offer" };
export const dynamic = "force-dynamic";

export default async function EditOwnerOffer({ params }: { params: Promise<{ businessId: string; offerId: string }> }) {
  const { businessId, offerId } = await params;
  const { business } = await requireBusinessAccess(businessId);
  const p = await db.promotion.findFirst({ where: { id: offerId, businessId: business.id, diningCategory: { not: null }, deletedAt: null } });
  if (!p) notFound();
  return (
    <>
      <PageHeader title="Edit offer" description={p.title} />
      {p.status === "APPROVED" && <Hint className="mb-4">Saving changes sends the offer back to our team for a quick review. It’s hidden from the guide until then. If nothing changed, use “Yes, everything is still correct” on the Dining Guide page instead.</Hint>}
      <Panel>
        <OfferForm action={saveOwnerOffer} mode="owner" submitLabel="Save and send for review"
          d={{ ...p, businessId: business.id, startDate: toDateInput(p.startsAt).slice(0, 10), endDate: p.endsAt ? toDateInput(p.endsAt).slice(0, 10) : "" }} />
      </Panel>
    </>
  );
}
