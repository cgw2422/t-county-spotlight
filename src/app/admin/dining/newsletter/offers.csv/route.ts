import { requireStaff } from "@/lib/auth";
import { offersFor } from "@/lib/dining/server";
import { PROMO_CATEGORIES, promoCategoryLabel } from "@/lib/dining/shared";

/** Every active, verified offer (any day) with its conditions and verification date. */
export async function GET() {
  await requireStaff();
  const list = await offersFor(PROMO_CATEGORIES.map((c) => c.key), null);
  const esc = (v: unknown) => { const s = v == null ? "" : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const head = ["restaurant", "community", "category", "offer", "price", "days", "time", "conditions", "last_verified", "source_url", "profile"];
  const rows = list.map((o) => [o.restaurant.name, o.restaurant.city, promoCategoryLabel(o.offer.category), o.offer.title, o.offer.priceText, o.offer.days, o.offer.time, o.offer.conditions.join("; "), o.offer.lastVerified, o.offer.sourceUrl, o.restaurant.profileUrl].map(esc).join(","));
  return new Response(`${head.join(",")}\n${rows.join("\n")}\n`, { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": "attachment; filename=dining-offers.csv" } });
}
