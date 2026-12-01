import Link from "next/link";
import { ArrowRight, MapPinned } from "lucide-react";
import { db } from "@/lib/db";
import { getLightsSettings } from "@/lib/lights/server";
import type { ActiveFestive } from "@/lib/festive";
import { ChristmasLightStrand, Snowfall } from "./decorations";

/**
 * Homepage Christmas promotion (holiday decorations → "Homepage Christmas promotion"): a centered, full-width
 * banner for the Christmas Lights map with the admin's heading, text and two links (explore the map, submit a
 * display). Nothing here is stored separately.
 */
export async function ChristmasPromo({ festive }: { festive: ActiveFestive }) {
  const p = festive.promo;
  const lights = await getLightsSettings().catch(() => null);
  const count = lights ? await db.lightDisplay.count({ where: { status: "published", season: lights.season, latitude: { not: null } } }).catch(() => 0) : 0;
  const external = (h: string) => /^https?:/.test(h);
  return (
    <section className="container-page pt-8" aria-labelledby="christmas-promo-title" data-testid="christmas-promo">
      <div className="relative isolate overflow-hidden rounded-3xl bg-gradient-to-br from-[#0b1f3a] via-[#122b52] to-[#7a0f1d] text-white shadow-lg">
        <ChristmasLightStrand count={40} twinkle={festive.on.twinkle} testid="promo-strand" />
        {festive.on.snowfall && <Snowfall className="-z-10 opacity-80" testid="promo-snow" />}
        <div className="mx-auto flex max-w-3xl flex-col items-center px-5 pb-8 pt-10 text-center sm:px-8 sm:pb-10 sm:pt-12">
          <p className="flex items-center justify-center gap-2 font-display text-xs font-bold uppercase tracking-wider text-[#f6d58e]"><MapPinned className="h-4 w-4" aria-hidden /> {p.eyebrow}</p>
          <h2 id="christmas-promo-title" className="mt-2 font-display text-2xl font-bold text-balance sm:text-4xl">{p.title}</h2>
          <p className="mt-3 max-w-2xl text-pretty text-slate-100 sm:text-lg">{p.text}</p>
          {count > 0 && <p className="mt-2 text-sm font-semibold text-[#f6d58e]" data-testid="promo-count">{count} light display{count === 1 ? "" : "s"} on the map</p>}
          <div className="mt-6 flex w-full flex-col items-stretch justify-center gap-3 sm:w-auto sm:flex-row sm:items-center">
            <Link href={p.ctaHref} {...(external(p.ctaHref) ? { target: "_blank", rel: "noopener noreferrer" } : {})} className="btn-accent justify-center" data-testid="promo-cta">{p.ctaLabel} <ArrowRight className="h-4 w-4" /></Link>
            {p.secondaryLabel && p.secondaryHref && (
              <Link href={p.secondaryHref} {...(external(p.secondaryHref) ? { target: "_blank", rel: "noopener noreferrer" } : {})} className="btn justify-center border border-white/40 bg-white/10 text-white hover:bg-white/20" data-testid="promo-secondary">{p.secondaryLabel}</Link>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
