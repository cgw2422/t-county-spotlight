/**
 * Dining Guide offers (Kids Eat Free, discounted kids meals, daily specials, deals): pure eligibility rules.
 * Offers are Promotion rows with `diningCategory` set. An offer is shown or used by the picker only when it is:
 * approved, not deleted, within its effective/expiration dates, VERIFIED, and (for recurring offers) verified
 * within its re-verification period. Unverified, overdue, disputed and expired offers are never shown as verified.
 */
import { format12 } from "@/components/public/hours";
import { toMin } from "@/lib/lights/schedule";
import { nyMoment, type NyMoment } from "./hours";
import { WEEKDAY_KEYS, WEEKDAY_NAMES, WEEKDAY_PLURAL, SERVICE_RESTRICTIONS, isWeekday, type WeekdayKey } from "./shared";

export type DiningPromoLike = {
  status: string;
  deletedAt?: Date | null;
  startsAt: Date;
  endsAt: Date | null;
  recurring: boolean;
  daysOfWeek: string[];
  startTime: string | null;
  endTime: string | null;
  excludedDates: string[];
  verificationStatus: string;
  lastVerifiedAt: Date | null;
  reverifyDays: number | null;
};

export type PromoState = "active" | "scheduled" | "expired" | "unverified" | "overdue" | "disputed" | "inactive";
export const PROMO_STATE_LABEL: Record<PromoState, string> = {
  active: "Active and verified", scheduled: "Starts later", expired: "Expired", unverified: "Not verified",
  overdue: "Verification overdue", disputed: "Reported incorrect", inactive: "Not published",
};

const nyDate = (d: Date) => nyMoment(d).date;
const weekdayKey = (date: string): WeekdayKey => (["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const)[new Date(`${date}T12:00:00Z`).getUTCDay()];

/** When a recurring offer must be verified again (null = not recurring or never verified). */
export function reverifyDue(p: DiningPromoLike, defaultDays: number): Date | null {
  if (!p.recurring || !p.lastVerifiedAt) return null;
  return new Date(p.lastVerifiedAt.getTime() + (p.reverifyDays ?? defaultDays) * 86400_000);
}

/** Overall state of an offer right now. Only "active" offers are public. */
export function promoState(p: DiningPromoLike, defaultReverifyDays: number, now = new Date()): PromoState {
  if (p.deletedAt || p.status !== "APPROVED") return "inactive";
  const today = nyDate(now);
  if (p.endsAt && nyDate(p.endsAt) < today) return "expired";
  if (p.verificationStatus === "disputed") return "disputed";
  if (p.verificationStatus === "needs_reverification" && p.lastVerifiedAt) return "overdue";
  if (p.verificationStatus !== "verified" || !p.lastVerifiedAt) return "unverified";
  const due = reverifyDue(p, defaultReverifyDays);
  if (due && due < now) return "overdue";
  if (nyDate(p.startsAt) > today) return "scheduled";
  return "active";
}

/** Valid on this date (date range, weekday, exclusions)? Ignores time of day and verification. */
export function validOnDate(p: DiningPromoLike, date: string): boolean {
  if (nyDate(p.startsAt) > date) return false;
  if (p.endsAt && nyDate(p.endsAt) < date) return false;
  if (p.excludedDates.includes(date)) return false;
  const days = p.daysOfWeek.filter(isWeekday);
  if (p.recurring && days.length && !days.includes(weekdayKey(date))) return false;
  return true;
}

/** Valid at this moment (date rules + its time window; windows may run past midnight). */
export function validAt(p: DiningPromoLike, at: NyMoment): boolean {
  if (!p.startTime || !p.endTime) return validOnDate(p, at.date);
  const s = toMin(p.startTime), e = toMin(p.endTime);
  if (e > s) return validOnDate(p, at.date) && at.minutes >= s && at.minutes < e;
  // past midnight: either the evening part today, or the early-morning tail of yesterday's window
  if (at.minutes >= s) return validOnDate(p, at.date);
  if (at.minutes < e) {
    const y = new Date(new Date(`${at.date}T12:00:00Z`).getTime() - 86400_000).toISOString().slice(0, 10);
    return validOnDate(p, y);
  }
  return false;
}

/** Usable in public lists and the picker at this moment: active + verified + valid at that time. */
export function usableAt(p: DiningPromoLike, at: NyMoment, defaultReverifyDays: number, now = new Date()) {
  const st = promoState(p, defaultReverifyDays, now);
  return (st === "active" || st === "scheduled") && validAt(p, at);
}
/** Usable on a date (any time that day). */
export function usableOn(p: DiningPromoLike, date: string, defaultReverifyDays: number, now = new Date()) {
  const st = promoState(p, defaultReverifyDays, now);
  return (st === "active" || st === "scheduled") && validOnDate(p, date);
}

// ───────────── display ─────────────

export function daysText(p: Pick<DiningPromoLike, "recurring" | "daysOfWeek" | "startsAt" | "endsAt">) {
  const days = WEEKDAY_KEYS.filter((d) => p.daysOfWeek.includes(d));
  if (!p.recurring) {
    const f = (d: Date) => new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "America/New_York" }).format(d);
    return p.endsAt && nyDate(p.endsAt) !== nyDate(p.startsAt) ? `${f(p.startsAt)} – ${f(p.endsAt)}` : f(p.startsAt);
  }
  if (!days.length || days.length === 7) return "Every day";
  if (days.length === 5 && !days.includes("Sat") && !days.includes("Sun")) return "Weekdays";
  if (days.length === 2 && days.includes("Sat") && days.includes("Sun")) return "Weekends";
  return days.length === 1 ? WEEKDAY_PLURAL[days[0]] : days.map((d) => WEEKDAY_NAMES[d].slice(0, 3)).join(", ");
}

export function timeText(p: Pick<DiningPromoLike, "startTime" | "endTime">) {
  if (p.startTime && p.endTime) return `${format12(p.startTime)} – ${format12(p.endTime)}`;
  if (p.startTime) return `From ${format12(p.startTime)}`;
  if (p.endTime) return `Until ${format12(p.endTime)}`;
  return "During regular hours";
}

export type KidsTermsInput = {
  isFree: boolean | null; minAge: number | null; maxAge: number | null; adultPurchaseRequired: boolean | null;
  adultPurchaseNote: string | null; kidsPerAdult: number | null; serviceRestriction: string | null; terms: string | null; holidayExclusions: string | null;
};

/** Every condition of an offer, in plain words. Kids offers never show "free" without these. */
export function conditionsList(p: KidsTermsInput): string[] {
  const out: string[] = [];
  if (p.minAge != null && p.maxAge != null) out.push(`Ages ${p.minAge}–${p.maxAge}`);
  else if (p.maxAge != null) out.push(`Ages ${p.maxAge} and under`);
  else if (p.minAge != null) out.push(`Ages ${p.minAge} and up`);
  if (p.adultPurchaseRequired) out.push(p.adultPurchaseNote?.trim() ? `Requires an adult purchase: ${p.adultPurchaseNote.trim()}` : "Requires an adult meal purchase");
  else if (p.adultPurchaseRequired === false) out.push("No adult purchase required");
  if (p.kidsPerAdult) out.push(`${p.kidsPerAdult} ${p.kidsPerAdult === 1 ? "child" : "children"} per paying adult`);
  if (p.serviceRestriction && p.serviceRestriction !== "any") out.push(SERVICE_RESTRICTIONS[p.serviceRestriction] ?? p.serviceRestriction);
  if (p.holidayExclusions?.trim()) out.push(`Not valid: ${p.holidayExclusions.trim()}`);
  if (p.terms?.trim()) out.push(p.terms.trim());
  return out;
}

/** Kids offers: details missing that families need. Staff see these before approving. */
export function missingKidsDetails(p: KidsTermsInput & { diningCategory: string | null }) {
  if (p.diningCategory !== "kids_eat_free" && p.diningCategory !== "kids_discount") return [];
  const miss: string[] = [];
  if (p.maxAge == null) miss.push("age limit");
  if (p.adultPurchaseRequired == null) miss.push("whether an adult purchase is required");
  if (p.diningCategory === "kids_eat_free" && p.isFree == null) miss.push("free or discounted");
  return miss;
}
