/**
 * Guides registry. Each guide is a permanent, interactive section under /guides/<slug>/ built on the site's own
 * listings (the Business table stays the source of truth). Future guides (things to do, family fun, shopping…) add an
 * entry here with `status: "planned"` until they're built; planned guides are never linked publicly.
 */
export type GuideEntry = {
  slug: string;
  name: string;
  path: string;
  summary: string;
  emoji: string;
  /** Sponsorship resource key (Admin → Sponsorships) for "presented by" placements on the guide. */
  sponsorKey: string;
  status: "live" | "planned";
};

export const GUIDES: GuideEntry[] = [
  {
    slug: "dining",
    name: "The T County Dining Guide",
    path: "/guides/dining/",
    summary: "Can't decide where to eat? Spin the restaurant picker, find where Kids Eat Free tonight, and browse local dining deals across Tuscarawas County.",
    emoji: "🍽️",
    sponsorKey: "dining-guide",
    status: "live",
  },
];

export const liveGuides = () => GUIDES.filter((g) => g.status === "live");
