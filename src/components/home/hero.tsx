import Link from "next/link";
import { Search } from "lucide-react";
import { HeroBackground, type HeroAppearance } from "./hero-background";
import { cn } from "@/lib/utils";
import type { Season } from "@/lib/seasons";
import { SeasonIcon } from "./season-icon";
import { Garland, HangingOrnaments, Snowfall } from "@/components/festive/decorations";

/**
 * Homepage hero. Left: headline, description, search, quick links.
 * Right (desktop) / below quick links (mobile): optional `aside` — the featured
 * Community Pulse card or the newsletter signup card (Admin → Homepage →
 * "Right Side of Homepage Hero"). Without an aside the original full-width
 * single-column layout is used (never an empty column). The background (admin-managed image or default gradient) is
 * rendered by <HeroBackground>.
 */
const QUICK_LINKS: { label: string; href: string; needs?: "foodTrucks" | "garageSales" }[] = [
  { label: "Today", href: "/events/?when=today" },
  { label: "This weekend", href: "/events/?when=weekend" },
  { label: "Food trucks", href: "/food-trucks/", needs: "foodTrucks" },
  { label: "Garage sales", href: "/garage-sales/", needs: "garageSales" },
  { label: "New businesses", href: "/new/" },
  { label: "Volunteer", href: "/gives/volunteer/" },
];

/**
 * `season`: active seasonal theme (Admin → Seasonal themes) — adds the eyebrow line and a thin accent edge; null = the normal hero.
 * `availability`: the Food trucks / Garage sales chips only show when something is scheduled in the next 7 days
 * (see getHomeAvailability); omitted = all chips (admin preview).
 */
export function Hero({ headline, sub, appearance, aside, season, availability, festive }: { headline: string; sub: string; appearance?: HeroAppearance | null; aside?: React.ReactNode; season?: { season: Season; eyebrow: string; showAccents: boolean } | null; availability?: { foodTrucks: boolean; garageSales: boolean };
  /** holiday decorations (Admin → Seasonal themes): snow and garland/ornaments layered over the same hero */
  festive?: { snow: boolean; decor: boolean; large: boolean } | null }) {
  const links = QUICK_LINKS.filter((l) => !l.needs || !availability || availability[l.needs]);
  return (
    <section className="relative isolate overflow-hidden bg-navy-900">
      <HeroBackground appearance={appearance} />
      {festive?.snow && <Snowfall className="-z-[5]" />}
      {festive?.decor && <><Garland className="-top-1.5" large={festive.large} testid="festive-hero-garland" /><HangingOrnaments large={festive.large} /></>}
      <div data-testid="hero-layout" data-has-aside={aside ? "true" : "false"} className={cn("container-page py-14 sm:py-20 lg:py-28", !!aside && "grid items-center gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,440px)] lg:gap-12")}>
        <div className="max-w-3xl" data-testid="hero-main">
          {season && (
            <p className="mb-3 flex items-center gap-2 font-display text-sm font-bold uppercase tracking-wider text-[var(--season-hero-eyebrow)]" data-testid="season-eyebrow">
              {season.showAccents && <SeasonIcon season={season.season} />}
              {season.eyebrow}
            </p>
          )}
          <h1 className="font-display text-4xl font-bold leading-[1.05] text-white sm:text-5xl lg:text-6xl text-balance">{headline.replace(/\bT County\b/g, "T County")}</h1>
          <p className="mt-4 max-w-xl text-base text-white/90 sm:text-lg">{sub}</p>
          <form action="/search/" role="search" className="mt-8 flex max-w-xl items-center gap-2 rounded-xl bg-white p-1.5 shadow-xl">
            <label htmlFor="hero-q" className="sr-only">Search T County</label>
            <Search className="ml-2.5 h-5 w-5 shrink-0 text-slate-400" aria-hidden />
            <input id="hero-q" name="q" type="search" placeholder="Search businesses, events, churches and more…" className="min-h-11 w-full min-w-0 bg-transparent px-1 text-base text-slate-900 placeholder:text-slate-400 focus:outline-none" />
            <button className="btn-accent shrink-0">Search</button>
          </form>
          <div className="mt-5 flex flex-wrap gap-2 text-sm" data-testid="hero-quick-links">
            {links.map(({ label: l, href: h }) => (
              <Link key={h} href={h} className="inline-flex min-h-11 items-center rounded-full bg-white/15 px-3.5 font-medium text-white ring-1 ring-white/25 backdrop-blur hover:bg-white/25">{l}</Link>
            ))}
          </div>
        </div>
        {aside && <div className="min-w-0" data-testid="hero-aside">{aside}</div>}
      </div>
      {season && <div aria-hidden className="absolute inset-x-0 bottom-0 h-1 bg-[var(--season-decor)] opacity-80" data-testid="season-hero-edge" />}
    </section>
  );
}
