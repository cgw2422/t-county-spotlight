import "server-only";
import { absoluteUrl } from "@/lib/utils";
import { addDays, nyMoment, weekdayOf } from "./hours";
import { offersFor, loadRestaurants, toPublic, type OfferWithRestaurant } from "./server";
import { getDiningSettings } from "./settings";
import { DEAL_CATEGORIES, DEALS_PATH, KEF_PATH, KIDS_CATEGORIES, PROMO_DISCLAIMER, promoCategoryLabel } from "./shared";

/**
 * Reusable newsletter sections built ONLY from verified, active offers and stored restaurant facts. Staff copy them
 * into an issue (built-in newsletter or beehiiv); nothing is sent or scheduled from here.
 */
export type NewsletterSection = { key: string; title: string; intro: string; items: { name: string; community: string | null; offer: string; when: string; conditions: string[]; url: string }[]; more: string };

const fmt = (date: string) => new Intl.DateTimeFormat("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" }).format(new Date(`${date}T12:00:00Z`));

function toItems(list: OfferWithRestaurant[]) {
  return list.map((o) => ({
    name: o.restaurant.name, community: o.restaurant.city, offer: o.offer.title + (o.offer.priceText ? ` (${o.offer.priceText})` : ""),
    when: `${o.offer.days}, ${o.offer.time}`, conditions: o.offer.conditions, url: absoluteUrl(o.restaurant.profileUrl),
  }));
}

/** Unique offers valid on any of these dates. */
async function across(cats: string[], dates: string[]) {
  const seen = new Map<string, OfferWithRestaurant>();
  for (const d of dates) for (const o of await offersFor(cats, d)) if (!seen.has(o.offer.id)) seen.set(o.offer.id, o);
  return [...seen.values()];
}

export async function newsletterSections(now = new Date()): Promise<NewsletterSection[]> {
  const today = nyMoment(now).date;
  const week = Array.from({ length: 7 }, (_, i) => addDays(today, i));
  const wd = weekdayOf(today);
  const toSat = ({ Sun: 6, Mon: 5, Tue: 4, Wed: 3, Thu: 2, Fri: 1, Sat: 0 } as const)[wd];
  const weekend = wd === "Sun" ? [today] : [addDays(today, toSat - 1), addDays(today, toSat), addDays(today, toSat + 1)].filter((d) => d >= today);
  const [kToday, kWeek, dToday, dWeekend] = await Promise.all([
    offersFor(KIDS_CATEGORIES, today), across(KIDS_CATEGORIES, week), offersFor(DEAL_CATEGORIES, today), across(DEAL_CATEGORIES, weekend),
  ]);
  return [
    { key: "kef-today", title: "Kids Eat Free Today", intro: `Kids Eat Free and kids meal deals for ${fmt(today)}.`, items: toItems(kToday), more: absoluteUrl(KEF_PATH) },
    { key: "kef-week", title: "This Week's Kids Eat Free Deals", intro: "Free and discounted kids meals around Tuscarawas County this week.", items: toItems(kWeek), more: absoluteUrl(`${KEF_PATH}?day=all`) },
    { key: "specials-today", title: "Today's Dining Specials", intro: `Local dining specials for ${fmt(today)}.`, items: toItems(dToday), more: absoluteUrl(DEALS_PATH) },
    { key: "weekend-deals", title: "This Weekend's Dining Deals", intro: "Plan your weekend around these local deals.", items: toItems(dWeekend), more: absoluteUrl(`${DEALS_PATH}?day=all`) },
  ];
}

/** "Restaurant of the Week" / "Local Restaurant Spotlight": facts only, from the listing and its verified offers. */
export async function restaurantBlurb(businessId: string, now = new Date()) {
  const [rows, s] = await Promise.all([loadRestaurants({ fresh: true }), getDiningSettings()]);
  const r = rows.find((x) => x.id === businessId);
  if (!r) return null;
  const p = toPublic(r, s, null, null, now);
  const lines = [
    `${p.name}${p.city ? ` (${p.city})` : ""}`,
    [p.cuisines.join(", "), p.type, p.price].filter(Boolean).join(" · "),
    p.summary ?? "",
    p.popularItems.length ? `Popular: ${p.popularItems.join(", ")}` : "",
    ...p.kids.map((o) => `${promoCategoryLabel(o.category)}: ${o.title} (${o.days}, ${o.time})${o.conditions.length ? `. ${o.conditions.join("; ")}` : ""}`),
    ...p.specials.map((o) => `${promoCategoryLabel(o.category)}: ${o.title} (${o.days}, ${o.time})`),
    p.address ? `${p.address}${p.city ? `, ${p.city}` : ""}` : "",
    absoluteUrl(p.profileUrl),
  ].filter(Boolean);
  return lines.join("\n");
}

export function sectionText(s: NewsletterSection) {
  if (!s.items.length) return `${s.title}\n(No verified offers for this section right now.)`;
  return [s.title, s.intro, "", ...s.items.map((i) => `• ${i.name}${i.community ? ` (${i.community})` : ""}: ${i.offer}. ${i.when}.${i.conditions.length ? ` ${i.conditions.join("; ")}.` : ""}`), "", PROMO_DISCLAIMER, `See more: ${s.more}`].join("\n");
}

const h = (v: string) => v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
export function sectionHtml(s: NewsletterSection) {
  if (!s.items.length) return "";
  return `<h2>${h(s.title)}</h2>\n<p>${h(s.intro)}</p>\n<ul>\n${s.items.map((i) => `  <li><a href="${h(i.url)}"><strong>${h(i.name)}</strong></a>${i.community ? ` (${h(i.community)})` : ""}: ${h(i.offer)}. ${h(i.when)}.${i.conditions.length ? ` <em>${h(i.conditions.join("; "))}.</em>` : ""}</li>`).join("\n")}\n</ul>\n<p><small>${h(PROMO_DISCLAIMER)}</small> <a href="${h(s.more)}">See more</a></p>`;
}
