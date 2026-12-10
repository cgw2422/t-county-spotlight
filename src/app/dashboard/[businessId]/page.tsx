import Link from "next/link";
import { BarChart3, CalendarPlus, Check, ChevronDown, Circle, ExternalLink, Eye, Globe, Heart, ImagePlus, MapPin, PencilLine, Phone, Bookmark, Tag, ThumbsUp } from "lucide-react";
import { db } from "@/lib/db";
import { canManageOwnership, requireBusinessAccess } from "@/lib/auth";
import { getBusinessEntitlements } from "@/lib/entitlements";
import { businessHref } from "@/lib/links";
import { PageHeader, Panel, StatusBadge } from "@/components/dashboard/shell";
import { readHours } from "@/components/dashboard/text";
import { PlanLimits } from "@/components/dashboard/plan-limits";
import { setAdvertisingInterestAction, setSetupChecklistHidden } from "./actions";
import { ADVERTISING_INTEREST_DASHBOARD_HELP, ADVERTISING_INTEREST_LABEL } from "@/lib/advertising-interest-shared";
import { isListingUpgradeable } from "@/lib/membership-eligibility";
import { countListingEvents } from "@/lib/listing-limits";
import { formatDate } from "@/lib/utils";
import { RECOMMENDATION_TRUST_NOTE, recommendationCountText, visibleRecommendationCount } from "@/lib/recommendations-shared";

export const dynamic = "force-dynamic";

const daysAgo = (n: number) => new Date(Date.now() - n * 86400_000);

function Stat({ icon: Icon, label, value, hint }: { icon: typeof Eye; label: string; value: number; hint?: string }) {
  return (
    <div className="card p-4">
      <p className="flex items-center gap-2 text-sm font-medium text-slate-600"><Icon className="h-4 w-4 text-brand-600" aria-hidden /> {label}</p>
      <p className="mt-2 text-3xl font-bold tabular-nums text-navy-900">{value.toLocaleString()}</p>
      {hint && <p className="mt-0.5 text-xs text-slate-500">{hint}</p>}
    </div>
  );
}

export default async function OverviewPage({ params, searchParams }: { params: Promise<{ businessId: string }>; searchParams: Promise<{ notice?: string }> }) {
  const { businessId } = await params;
  const { notice } = await searchParams;
  const { user, business, role } = await requireBusinessAccess(businessId);
  // Analytics are owner-only: managers see the rest of the overview, and the engagement data is never queried for them.
  const showAnalytics = canManageOwnership(role);
  const root = `/dashboard/${business.id}/`;
  const since = daysAgo(30);
  const [{ entitlements, plan }, full, followers, saves, pendingEvents, pendingSpecials, pendingUpdates, engagement, eventCount, recentRecs, ownerLink] = await Promise.all([
    getBusinessEntitlements(business.id),
    db.business.findUnique({ where: { id: business.id }, include: { categories: { select: { id: true } }, _count: { select: { photos: true } } } }),
    showAnalytics ? db.businessFollow.count({ where: { businessId: business.id } }) : Promise.resolve(0),
    showAnalytics ? db.savedItem.count({ where: { type: "BUSINESS", targetId: business.id } }) : Promise.resolve(0),
    db.event.count({ where: { businessId: business.id, status: "PENDING", deletedAt: null } }),
    db.promotion.count({ where: { businessId: business.id, status: "PENDING", deletedAt: null, diningCategory: null } }),
    db.businessUpdate.count({ where: { businessId: business.id, status: "PENDING" } }),
    showAnalytics ? db.engagementEvent.groupBy({ by: ["type"], where: { businessId: business.id, createdAt: { gte: since } }, _count: { _all: true } }) : Promise.resolve([]),
    countListingEvents(business.id),
    // Read-only aggregate: no names, emails or identities are ever shown to owners.
    db.businessRecommendation.count({ where: { businessId: business.id, createdAt: { gte: since } } }),
    // Per user + listing display preference for the setup checklist (staff have no owner link).
    role === "STAFF" ? Promise.resolve(null) : db.businessOwner.findUnique({ where: { userId_businessId: { userId: user.id, businessId: business.id } }, select: { setupChecklistHiddenAt: true } }),
  ]);
  const b = full!;
  const count = (t: string) => engagement.find((e) => e.type === t)?._count._all ?? 0;
  const hours = readHours(b.hours);

  const checklist = [
    { done: !!b.logoUrl, label: "Add your logo", href: `${root}profile/#images` },
    { done: !!b.coverUrl, label: "Add a cover photo", href: `${root}profile/#images` },
    { done: !!b.tagline, label: "Write a short tagline", href: `${root}profile/#basics` },
    { done: (b.description ?? "").replace(/<[^>]+>/g, "").trim().length >= 80, label: "Describe your business (a few sentences)", href: `${root}profile/#basics` },
    { done: b.categories.length > 0, label: "Pick a category", href: `${root}profile/#basics` },
    { done: !!b.phone, label: "Add a phone number", href: `${root}profile/#contact` },
    { done: !!(b.address && b.city), label: "Add your address", href: `${root}profile/#contact` },
    { done: !!b.website || Object.keys((b.socials as object) ?? {}).length > 0, label: "Link your website or social page", href: `${root}profile/#contact` },
    { done: hours.some((h) => h.closed || h.open), label: "Add your hours", href: `${root}profile/#hours` },
    { done: b._count.photos >= Math.min(3, entitlements.maxPhotos), label: `Upload at least ${Math.min(3, entitlements.maxPhotos)} photos`, href: `${root}photos/` },
  ];
  const doneCount = checklist.filter((c) => c.done).length;
  const pct = Math.round((doneCount / checklist.length) * 100);
  // Completion is computed from the listing itself; hiding is only a display preference.
  const profileComplete = doneCount === checklist.length;
  const canHideChecklist = role !== "STAFF";
  const checklistHidden = canHideChecklist && !!ownerLink?.setupChecklistHiddenAt;
  const toggleChecklist = setSetupChecklistHidden.bind(null, business.id);

  const actions = [
    { href: `${root}profile/`, label: "Edit my profile", icon: PencilLine, show: true },
    { href: `${root}photos/`, label: "Add photos", icon: ImagePlus, show: true },
    { href: `${root}events/new/`, label: "Submit an event", icon: CalendarPlus, show: entitlements.events },
    { href: `${root}specials/new/`, label: "Create a special", icon: Tag, show: entitlements.promotions },
  ].filter((a) => a.show);

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Hi${user.name ? `, ${user.name.split(" ")[0]}` : ""}!`}
        description={<>Here&apos;s how <strong>{b.name}</strong> is doing on T County Connect.</>}
        action={b.status === "PUBLISHED" ? <Link href={businessHref(b)} className="btn-secondary"><ExternalLink className="h-4 w-4" aria-hidden /> View my listing</Link> : undefined}
      />

      {notice === "owner-only" && (
        <p role="status" className="rounded-xl bg-amber-50 p-4 text-sm text-amber-900" data-testid="owner-only-notice">
          That page is only available to listing owners. Ask an owner of {b.name} if you need changes to the membership, billing, analytics or team.
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="text-slate-600">Listing status:</span> <StatusBadge status={b.status} />
        <span className="ml-2 text-slate-600">Plan:</span> <span className="badge-blue">{plan?.name ?? "Free listing"}</span>
      </div>
      {b.status === "PENDING" && <p className="rounded-xl bg-amber-50 p-4 text-sm text-amber-900">Your listing is waiting for review. You can keep filling it in — we&apos;ll let you know when it&apos;s live.</p>}

      {!profileComplete && (checklistHidden ? (
        <form action={toggleChecklist} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 px-4 py-2 text-sm text-slate-600 ring-1 ring-slate-200" data-testid="setup-checklist-hidden">
          <span>Profile <span className="font-semibold tabular-nums text-navy-900">{pct}%</span> complete</span>
          <input type="hidden" name="hidden" value="0" />
          <button type="submit" className="inline-flex min-h-11 items-center gap-1 font-semibold text-brand-700 hover:underline" data-testid="show-setup-checklist">
            <ChevronDown className="h-4 w-4" aria-hidden /> Show setup checklist
          </button>
        </form>
      ) : (
        <section id="setup-checklist" aria-labelledby="setup-checklist-title" className="card scroll-mt-24 p-5 sm:p-6" data-testid="setup-checklist">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 id="setup-checklist-title" className="text-lg font-semibold text-navy-900">Complete your profile</h2>
              <p className="mt-0.5 text-sm text-slate-600">Complete listings get noticed more. Tap any item to finish it.</p>
            </div>
            {canHideChecklist && (
              <form action={toggleChecklist}>
                <input type="hidden" name="hidden" value="1" />
                <button type="submit" className="inline-flex min-h-11 items-center px-1 text-sm font-medium text-slate-500 hover:text-navy-900 hover:underline" data-testid="hide-setup-checklist">Hide setup checklist</button>
              </form>
            )}
          </div>
          <div className="mb-4 mt-4 flex items-center gap-3">
            <div className="h-3 flex-1 overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Profile completeness">
              <div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${pct}%` }} />
            </div>
            <span className="text-sm font-semibold tabular-nums text-navy-900" data-testid="setup-checklist-pct">{pct}%</span>
          </div>
          <ul className="grid gap-1 sm:grid-cols-2">
            {checklist.map((c) => (
              <li key={c.label}>
                <Link href={c.href} className="flex min-h-11 items-center gap-3 rounded-lg px-2 text-sm hover:bg-slate-50">
                  {c.done ? <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-emerald-500 text-white"><Check className="h-4 w-4" aria-hidden /></span> : <Circle className="h-6 w-6 shrink-0 text-slate-300" aria-hidden />}
                  <span className={c.done ? "text-slate-500 line-through" : "font-medium text-navy-900"}>{c.label}</span>
                  <span className="sr-only">{c.done ? "(done)" : "(to do)"}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {actions.map(({ href, label, icon: Icon }) => (
          <Link key={href} href={href} className="card card-hover flex min-h-24 flex-col items-center justify-center gap-2 p-4 text-center font-semibold text-navy-900">
            <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-50 text-brand-700"><Icon className="h-6 w-6" aria-hidden /></span>
            {label}
          </Link>
        ))}
      </div>

      <PlanLimits compact businessId={business.id} planName={plan?.name ?? "Free Listing"} entitlements={entitlements} photos={b._count.photos} events={eventCount} upgradeable={isListingUpgradeable(b)} />

      {(pendingEvents > 0 || pendingSpecials > 0 || pendingUpdates > 0) && (
        <Panel title="Waiting for review">
          <ul className="space-y-1 text-sm text-slate-700">
            {pendingEvents > 0 && <li><Link className="text-brand-700 hover:underline" href={`${root}events/`}>{pendingEvents} event{pendingEvents > 1 ? "s" : ""}</Link></li>}
            {pendingSpecials > 0 && <li><Link className="text-brand-700 hover:underline" href={`${root}specials/`}>{pendingSpecials} special{pendingSpecials > 1 ? "s" : ""}</Link></li>}
            {pendingUpdates > 0 && <li><Link className="text-brand-700 hover:underline" href={`${root}updates/`}>{pendingUpdates} update{pendingUpdates > 1 ? "s" : ""}</Link></li>}
          </ul>
          <p className="mt-2 text-xs text-slate-500">Our team reviews submissions, usually within a business day.</p>
        </Panel>
      )}

      <Panel title="Community recommendations" description="Members can recommend your business with a thumbs-up. Free for every listing; you can't recommend your own listing.">
        {b.recommendationsDisabled ? (
          <p className="text-sm text-slate-600" data-testid="dash-recommendations-off">Recommendations are currently turned off for this listing. Contact T County Connect if you have questions.</p>
        ) : (
          <div className="flex flex-wrap items-center gap-4" data-testid="dash-recommendations">
            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-hillside-600 text-white"><ThumbsUp className="h-6 w-6" aria-hidden /></span>
            <div>
              <p className="text-3xl font-bold tabular-nums text-navy-900" data-testid="dash-recommendation-count">{visibleRecommendationCount(b).toLocaleString()}</p>
              <p className="text-sm text-slate-600">{recommendationCountText(visibleRecommendationCount(b))}{recentRecs > 0 && <> · {recentRecs} new in the last 30 days</>}</p>
            </div>
          </div>
        )}
        <p className="mt-3 text-xs text-slate-500">{RECOMMENDATION_TRUST_NOTE}</p>
      </Panel>

      {showAnalytics && <Panel title="Last 30 days" description={entitlements.analytics ? "Real activity recorded on your listing. Numbers start at zero and grow as people find you." : undefined}>
        {entitlements.analytics ? (
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
            <Stat icon={Eye} label="Profile views" value={count("view_business")} />
            <Stat icon={Globe} label="Website clicks" value={count("click_website")} />
            <Stat icon={Phone} label="Phone taps" value={count("click_phone")} />
            <Stat icon={MapPin} label="Directions" value={count("click_directions")} />
            <Stat icon={Bookmark} label="Saved by members" value={saves} hint="All time" />
            <Stat icon={Heart} label="Followers" value={followers} hint="All time" />
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-[1fr_2fr] sm:items-center">
            <Stat icon={Heart} label="Followers" value={followers} hint="People following your business" />
            <div className="rounded-xl bg-slate-50 p-4">
              <p className="flex items-center gap-2 font-semibold text-navy-900"><BarChart3 className="h-5 w-5 text-brand-600" aria-hidden /> See who&apos;s finding you</p>
              <p className="mt-1 text-sm text-slate-600">Members can see profile views, website clicks, phone taps and direction requests.</p>
              {isListingUpgradeable(b) && <Link href={`${root}membership/`} className="btn-primary btn-sm mt-3">See membership options</Link>}
            </div>
          </div>
        )}
      </Panel>}

      {/* Business-level contact preference only: never changes membership, visibility or features. */}
      <section id="advertising" className="scroll-mt-24">
        <Panel title="Advertising & sponsorship opportunities" description="Want to hear about ways to promote your business on T County Connect? Totally optional.">
          {(notice === "advertising-on" || notice === "advertising-off") && (
            <p role="status" className="mb-3 rounded-lg bg-hillside-50 px-3 py-2 text-sm text-hillside-800" data-testid="advertising-saved">
              {notice === "advertising-on" ? "Saved. We’ll share advertising and sponsorship opportunities with you." : "Saved. You won’t receive advertising and sponsorship information."}
            </p>
          )}
          <form action={setAdvertisingInterestAction.bind(null, business.id)} className="space-y-3" data-testid="advertising-form">
            <label className="flex items-start gap-3 text-sm">
              <input type="checkbox" name="advertisingInterest" defaultChecked={b.advertisingInterest} disabled={!canManageOwnership(role)} className="mt-0.5 h-5 w-5 shrink-0 rounded border-slate-300 text-brand-600" data-testid="advertising-toggle" />
              <span><span className="block font-medium text-navy-900">{ADVERTISING_INTEREST_LABEL}</span><span className="mt-0.5 block text-slate-600">{ADVERTISING_INTEREST_DASHBOARD_HELP}</span></span>
            </label>
            {canManageOwnership(role)
              ? <button type="submit" className="btn-secondary btn-sm" data-testid="advertising-save">Save preference</button>
              : <p className="text-xs text-slate-500">Only the listing&rsquo;s owner can change this.</p>}
            {b.advertisingInterestUpdatedAt && <p className="text-xs text-slate-500" data-testid="advertising-updated">Last updated {formatDate(b.advertisingInterestUpdatedAt)}</p>}
          </form>
        </Panel>
      </section>
    </div>
  );
}
