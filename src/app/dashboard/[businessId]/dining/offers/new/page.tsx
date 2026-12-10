import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireBusinessAccess } from "@/lib/auth";
import { Hint, PageHeader, Panel } from "@/components/dashboard/shell";
import { OfferForm } from "@/components/dining/offer-form";
import { nyMoment } from "@/lib/dining/hours";
import { saveOwnerOffer } from "../../actions";

export const metadata: Metadata = { title: "Add an offer" };
export const dynamic = "force-dynamic";

export default async function NewOwnerOffer({ params }: { params: Promise<{ businessId: string }> }) {
  const { businessId } = await params;
  const { business } = await requireBusinessAccess(businessId);
  if (!(await db.diningProfile.findUnique({ where: { businessId: business.id }, select: { id: true } }))) redirect(`/dashboard/${business.id}/dining/`);
  return (
    <>
      <PageHeader title="Add an offer" description="Kids Eat Free, discounted kids meals, daily specials, happy hours or a limited-time deal." />
      <Hint className="mb-4">Please list every condition (ages, adult purchase, dine-in only…) so families aren’t surprised at the register. Our team reviews new offers before they appear.</Hint>
      <Panel>
        <OfferForm action={saveOwnerOffer} mode="owner" submitLabel="Send for review" d={{ businessId: business.id, startDate: nyMoment().date }} />
      </Panel>
    </>
  );
}
