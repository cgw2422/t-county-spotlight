import { cache } from "react";
import Link from "next/link";
import { HeartHandshake } from "lucide-react";
import { cn } from "@/lib/utils";
import { getPublicSponsorship } from "@/lib/sponsorships/server";
import type { PublicSponsor, PublicSponsorship } from "@/lib/sponsorships/shared";
import { ResourcePageView, SponsorImpressions } from "./tracker";

/**
 * Reusable sponsor placements for any community resource. Add to a resource page:
 *   <ResourcePageView resource="garage-sales" />           (page views, once near the top)
 *   <SponsorBand resource="garage-sales" />                (directly below the page header: presenting sponsor or opportunity)
 *   <ResourceSponsors resource="garage-sales" />           (supporting sponsors near the bottom)
 * Where each appears, and where the single "Become a Sponsor" invitation goes, is set per resource in
 * Admin → Sponsorships → Community resources.
 * Everything renders nothing when the resource's sponsorships are off, and only confirmed, live sponsors appear.
 */
const load = cache((key: string) => getPublicSponsorship(key));
export { ResourcePageView };

function Logo({ s, size }: { s: PublicSponsor; size: "lg" | "sm" }) {
  return s.logoUrl
    // eslint-disable-next-line @next/next/no-img-element
    ? <img src={s.logoUrl} alt={s.logoAlt} loading="lazy" className={cn("block w-auto object-contain", size === "lg" ? "max-h-12 max-w-[200px] sm:max-h-16 sm:max-w-[240px]" : "max-h-9 max-w-[120px] sm:max-h-10 sm:max-w-[140px]")} />
    : <span className={cn("font-display font-bold text-navy-900", size === "lg" ? "text-lg" : "text-sm")}>{s.name}</span>;
}

function SponsorLink({ s, children, className }: { s: PublicSponsor; children: React.ReactNode; className?: string }) {
  return s.href
    ? <a href={s.href} target="_blank" rel="sponsored noopener noreferrer" className={className} aria-label={`${s.name} (sponsor, opens in a new tab)`} data-testid="sponsor-link">{children}</a>
    : <span className={className}>{children}</span>;
}

/**
 * Compact band directly below a resource's page header: "Proudly Presented By" with the presenting sponsor's
 * clickable logo, or, while that spot is open, one small sponsorship opportunity. Nothing otherwise.
 */
export function SponsorBandView({ data, className }: { data: PublicSponsorship; className?: string }) {
  const sponsors = data.presenting.flatMap((l) => l.sponsors.map((s) => ({ s, label: l.publicLabel })));
  if (sponsors.length) {
    return (
      <SponsorImpressions resource={data.resourceKey} ids={sponsors.map((x) => x.s.agreementId)} className={className}>
        <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-sm sm:justify-start" data-testid="presenting-sponsors">
          <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#387D14]">{sponsors[0].label}</span>
          {sponsors.map(({ s }) => (
            <SponsorLink key={s.agreementId} s={s} className="flex min-w-0 items-center gap-3 rounded-xl px-1 py-1 hover:bg-slate-50">
              <span className="grid min-h-10 place-items-center"><Logo s={s} size="lg" /></span>
              {s.description && <span className="hidden max-w-sm text-sm leading-snug text-slate-600 md:block">{s.description}</span>}
            </SponsorLink>
          ))}
        </div>
      </SponsorImpressions>
    );
  }
  if (!data.topCta) return null;
  return (
    <div className={cn("flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-2xl border border-dashed border-[#FF8508]/50 bg-[#FFF8F0] px-4 py-3", className)} data-testid="sponsor-opportunity">
      <p className="flex min-w-0 flex-1 items-center gap-2 text-sm text-slate-700">
        <HeartHandshake className="h-5 w-5 shrink-0 text-[#FF8508]" aria-hidden />
        <span><strong className="text-[#0B2340]">{data.topCta.headline}</strong> <span className="hidden sm:inline">{data.topCta.description}</span></span>
      </p>
      <Link href={data.topCta.href} className="btn btn-sm shrink-0 bg-[#FF8508] text-[#0B2340] hover:bg-[#ff9b3a]" data-testid="become-sponsor-top">{data.topCta.button}</Link>
    </div>
  );
}

/** @deprecated name kept for existing callers: the same band as SponsorBandView. */
export const PresentingSponsorView = SponsorBandView;

export function SponsorsSectionView({ data, className }: { data: PublicSponsorship; className?: string }) {
  const levels = data.supporting;
  const cta = data.bottomCta;
  if (!levels.length && !cta) return null;
  return (
    <section className={cn("rounded-2xl border border-slate-200 bg-[#F7F8F5] p-4 sm:p-5", className)} aria-label={`${data.resourceName} sponsors`} data-testid="resource-sponsors">
      {levels.map((l) => (
        <SponsorImpressions key={l.id} resource={data.resourceKey} ids={l.sponsors.map((s) => s.agreementId)} className="mb-4 last:mb-0">
          <h2 className="text-xs font-bold uppercase tracking-wide text-[#387D14]">{l.publicLabel}</h2>
          <ul className="mt-2 flex flex-wrap items-center gap-2.5">
            {l.sponsors.map((s) => (
              <li key={s.agreementId}>
                <SponsorLink s={s} className="flex h-14 min-w-[96px] items-center justify-center rounded-xl border border-slate-200 bg-white px-3 hover:border-slate-300"><Logo s={s} size="sm" /></SponsorLink>
              </li>
            ))}
          </ul>
        </SponsorImpressions>
      ))}
      {cta && (
        <div className={cn("flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between", levels.length > 0 && "mt-4 border-t border-slate-200 pt-4")} data-testid="sponsor-cta">
          <div className="flex gap-3">
            <HeartHandshake className="mt-0.5 h-6 w-6 shrink-0 text-[#FF8508]" aria-hidden />
            <div>
              <p className="font-display font-bold text-[#0B2340]">{cta.headline}</p>
              {cta.description && <p className="mt-0.5 text-sm text-slate-600">{cta.description}</p>}
            </div>
          </div>
          <Link href={cta.href} className="btn shrink-0 bg-[#FF8508] text-[#0B2340] hover:bg-[#ff9b3a]" data-testid="become-sponsor">{cta.button}</Link>
        </div>
      )}
    </section>
  );
}

/** Band directly below the page header: presenting sponsor, or the sponsorship opportunity while that spot is open. */
export async function SponsorBand({ resource, className }: { resource: string; className?: string }) {
  const data = await load(resource);
  return data ? <SponsorBandView data={data} className={className} /> : null;
}
/** Same as SponsorBand (name used by existing pages). */
export const PresentingSponsor = SponsorBand;

/** Supporting sponsors + one sponsorship invitation (when spots are open). */
export async function ResourceSponsors({ resource, className }: { resource: string; className?: string }) {
  const data = await load(resource);
  return data ? <SponsorsSectionView data={data} className={className} /> : null;
}
