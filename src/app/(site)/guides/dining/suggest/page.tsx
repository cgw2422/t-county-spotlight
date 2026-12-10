import type { Metadata } from "next";
import { db } from "@/lib/db";
import { Breadcrumbs } from "@/components/public/breadcrumbs";
import { buildMetadata, param, type SearchParams } from "@/components/public/seo";
import { formStamp } from "@/lib/garage-sales";
import { communityOptions } from "@/lib/dining/server";
import { GUIDE_PATH, SUGGEST_PATH } from "@/lib/dining/shared";
import { SuggestForm } from "./suggest-form";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  return buildMetadata({ title: "Suggest a Restaurant or Dining Deal", description: "Tell the T County Dining Guide about a restaurant, a Kids Eat Free offer, a special, or a correction.", path: SUGGEST_PATH, noindex: true });
}

export default async function SuggestPage({ searchParams }: { searchParams: SearchParams }) {
  const sp = await searchParams;
  const kindRaw = param(sp, "kind");
  const kind = ["restaurant", "kids_eat_free", "special", "hours", "info"].includes(kindRaw) ? kindRaw : "restaurant";
  const bid = param(sp, "business").slice(0, 40);
  const business = bid ? await db.business.findFirst({ where: { id: bid, deletedAt: null, status: "PUBLISHED" }, select: { id: true, name: true } }) : null;
  return (
    <div className="container-page max-w-2xl py-8 sm:py-12">
      <Breadcrumbs items={[{ label: "Guides", href: "/guides/" }, { label: "Dining", href: GUIDE_PATH }, { label: "Suggest" }]} />
      <h1 className="mt-4 font-display text-3xl font-bold text-navy-900">Help us build the Dining Guide</h1>
      <p className="mt-3 text-slate-600">Know a restaurant we’re missing, a Kids Eat Free night, a great special, or spotted something out of date? Tell us. Our team checks every suggestion with the restaurant before anything appears in the guide.</p>
      <div className="mt-6"><SuggestForm stamp={formStamp()} kind={kind} business={business} communities={await communityOptions()} /></div>
    </div>
  );
}
