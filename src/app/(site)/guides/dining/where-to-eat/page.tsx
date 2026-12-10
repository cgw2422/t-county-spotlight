import type { Metadata } from "next";
import { PageHeader } from "@/components/public/page-header";
import { TrackView } from "@/components/public/track";
import { JsonLd } from "@/components/public/json-ld";
import { buildMetadata } from "@/components/public/seo";
import { DiningGuideNav } from "@/components/dining/guide-nav";
import { ResourceNewsletter } from "@/components/newsletter/resource-newsletter";
import { PresentingSponsor, ResourcePageView, ResourceSponsors } from "@/components/sponsorships/sponsor-blocks";
import { communityOptions, cuisineOptions, getSettingsCached } from "@/lib/dining/server";
import { nyMoment } from "@/lib/dining/hours";
import { GUIDE_PATH, NEWSLETTER_COPY, PICKER_PATH, SPONSOR_KEYS } from "@/lib/dining/shared";
import { absoluteUrl } from "@/lib/utils";
import { Picker } from "./picker";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  return buildMetadata({
    title: "Where Should We Eat? Restaurant Picker for Tuscarawas County",
    description: "Can't decide where to eat? Pick a meal, cuisine and town and we'll choose a Tuscarawas County restaurant that's open — Dover, New Philadelphia, Sugarcreek and more.",
    path: PICKER_PATH,
  });
}

export default async function WhereToEatPage() {
  const [cuisines, communities, s] = await Promise.all([cuisineOptions(), communityOptions(), getSettingsCached()]);
  return (
    <>
      <ResourcePageView resource={SPONSOR_KEYS.picker} />
      <TrackView type="view_dining" targetType="DINING" targetId="picker" />
      <JsonLd data={{
        "@context": "https://schema.org", "@type": "WebApplication", name: "Where Should We Eat? — T County Restaurant Picker",
        url: absoluteUrl(PICKER_PATH), applicationCategory: "LifestyleApplication", operatingSystem: "Any", isAccessibleForFree: true,
        offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
        description: "Picks an open Tuscarawas County restaurant at random based on meal, cuisine, location, time and budget.",
      }} />
      <PageHeader
        eyebrow="The T County Dining Guide"
        title="Where Should We Eat?"
        subtitle="End the “I don't care, where do you want to go?” debate. Tell us what sounds good and we'll pick a local restaurant that's open."
        crumbs={[{ label: "Guides", href: "/guides/" }, { label: "Dining", href: GUIDE_PATH }, { label: "Where Should We Eat?" }]}
      />
      <div className="container-page space-y-6 py-6 sm:py-8">
        <DiningGuideNav current="picker" />
        <PresentingSponsor resource={SPONSOR_KEYS.picker} />
        <Picker cuisines={cuisines} communities={communities} defaultMiles={s.defaultRadiusMiles} today={nyMoment().date} />
        <ResourceSponsors resource={SPONSOR_KEYS.picker} />
      </div>
      <ResourceNewsletter source="dining" title="Get the best local eats in your inbox" subtitle={NEWSLETTER_COPY} />
    </>
  );
}
