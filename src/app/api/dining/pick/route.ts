import { NextResponse } from "next/server";
import { clientIp } from "@/lib/auth";
import { rateLimit } from "@/lib/rate-limit";
import { filterRestaurants, pickOne, promosAt } from "@/lib/dining/picker-core";
import { readPickBody } from "@/lib/dining/picker-query";
import { momentText } from "@/lib/dining/hours";
import { getSettingsCached, loadRestaurants, publicOffer, toPublic } from "@/lib/dining/server";
import { DEAL_CATEGORIES, KIDS_CATEGORIES } from "@/lib/dining/shared";

export const dynamic = "force-dynamic";

/**
 * "Where Should We Eat?" — picks one restaurant at random from the guide's own database (no outside API calls).
 * Every restaurant that matches has the same chance; plan, sponsorship and featured status are not inputs.
 * Visitor coordinates ("near me") are rounded, used for this request only, and never stored or logged.
 */
export async function POST(req: Request) {
  const ip = await clientIp();
  if (!rateLimit(`dining-pick:${ip}`, 90, 60_000).ok) return NextResponse.json({ error: "Whoa, that's a lot of spins! Give it a few seconds and try again." }, { status: 429 });
  let body: Record<string, unknown>;
  try {
    const text = await req.text();
    if (text.length > 20_000) return NextResponse.json({ error: "Request too large." }, { status: 413 });
    body = JSON.parse(text);
    if (!body || typeof body !== "object") throw new Error("bad");
  } catch {
    return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 400 });
  }
  const now = new Date();
  const [all, s] = await Promise.all([loadRestaurants(), getSettingsCached()]);
  const { query, seen, error } = readPickBody(body, now, s.defaultRadiusMiles);
  if (error) return NextResponse.json({ error }, { status: 422 });
  const opts = { hoursMaxAgeDays: s.hoursMaxAgeDays, reverifyDays: s.reverifyDays, now };
  const res = filterRestaurants(all, query, opts);
  const at = momentText(query.at);
  if (!res.matches.length) return NextResponse.json({ pick: null, count: 0, at, empty: res.empty }, { headers: { "Cache-Control": "no-store" } });
  const { pick, exhausted } = pickOne(res.matches, seen);
  const from = query.location.type === "near" ? { lat: query.location.lat, lng: query.location.lng } : null;
  const pub = toPublic(pick!, s, query.at, from, now);
  // Offers shown on the result: only those valid at the chosen moment.
  const kids = promosAt(pick!, KIDS_CATEGORIES, query.at, opts).map((p) => pick!.promoRows.find((x) => x.id === p.id)!).map(publicOffer);
  const specials = promosAt(pick!, DEAL_CATEGORIES, query.at, opts).map((p) => pick!.promoRows.find((x) => x.id === p.id)!).map(publicOffer);
  return NextResponse.json({ pick: { ...pub, kids, specials }, count: res.matches.length, exhausted, at, empty: null }, { headers: { "Cache-Control": "no-store" } });
}
