import "server-only";
import { sanitizePlain } from "@/lib/sanitize";
import { fromDateInput } from "@/lib/utils";
import type { ActionState } from "@/components/ui/form-message";
import { isPromoCategory, isWeekday, VERIFICATION_METHODS } from "./shared";

const s = (fd: FormData, k: string, max = 300) => sanitizePlain(String(fd.get(k) ?? ""), max).trim();
const tri = (fd: FormData, k: string): boolean | null => (fd.get(k) === "yes" ? true : fd.get(k) === "no" ? false : null);
const getAll = (fd: FormData, k: string) => fd.getAll(k).map((v) => String(v));
const intOrNull = (fd: FormData, k: string, min: number, max: number) => {
  const v = String(fd.get(k) ?? "").trim();
  if (!v) return null;
  const n = Number(v);
  return Number.isInteger(n) && n >= min && n <= max ? n : undefined;
};
const httpOrNull = (v: string) => {
  if (!v) return null;
  try { const u = new URL(/^https?:\/\//i.test(v) ? v : `https://${v}`); return u.protocol.startsWith("http") ? u.toString() : undefined; } catch { return undefined; }
};
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export type PromoData = {
  businessId: string; title: string; description: string | null; diningCategory: string; isFree: boolean | null; priceText: string | null;
  recurring: boolean; daysOfWeek: string[]; startTime: string | null; endTime: string | null; startsAt: Date; endsAt: Date | null;
  minAge: number | null; maxAge: number | null; adultPurchaseRequired: boolean | null; adultPurchaseNote: string | null; kidsPerAdult: number | null;
  serviceRestriction: string | null; terms: string | null; holidayExclusions: string | null; excludedDates: string[]; sourceUrl: string | null;
  verificationMethod: string | null; reverifyDays: number | null;
};

/** Reads the offer form (admin and owner dashboard). Pure validation; never writes. */
export function readPromotionForm(fd: FormData): { data: PromoData } | { error: NonNullable<ActionState> } {
  const fe: Record<string, string> = {};
  const title = s(fd, "title", 140);
  if (!title) fe.title = "Give the offer a short title.";
  const cat = s(fd, "diningCategory", 30);
  if (!isPromoCategory(cat)) fe.diningCategory = "Choose a category.";
  const recurring = fd.get("recurring") !== "one_time";
  const days = getAll(fd, "daysOfWeek").filter(isWeekday);
  if (recurring && !days.length) fe.daysOfWeek = "Choose the day(s) the offer runs.";
  const startTime = s(fd, "startTime", 5) || null, endTime = s(fd, "endTime", 5) || null;
  if ((startTime && !TIME.test(startTime)) || (endTime && !TIME.test(endTime))) fe.startTime = "Use a valid time.";
  if (!!startTime !== !!endTime) fe.startTime = "Give both a start and an end time (or neither, for all open hours).";
  const sd = s(fd, "startDate", 10), ed = s(fd, "endDate", 10);
  if (sd && !DATE.test(sd)) fe.startDate = "Choose a date.";
  if (ed && !DATE.test(ed)) fe.endDate = "Choose a date.";
  if (!recurring && !sd) fe.startDate = "One-time offers need a date.";
  if (sd && ed && ed < sd) fe.endDate = "The end date is before the start date.";
  const minAge = intOrNull(fd, "minAge", 0, 21), maxAge = intOrNull(fd, "maxAge", 0, 21), kpa = intOrNull(fd, "kidsPerAdult", 1, 10), rd = intOrNull(fd, "reverifyDays", 1, 365);
  if (minAge === undefined || maxAge === undefined) fe.maxAge = "Ages must be whole numbers from 0 to 21.";
  if (kpa === undefined) fe.kidsPerAdult = "Use a number from 1 to 10.";
  if (rd === undefined) fe.reverifyDays = "Use a number of days from 1 to 365.";
  const sourceUrl = httpOrNull(s(fd, "sourceUrl", 500));
  if (sourceUrl === undefined) fe.sourceUrl = "Enter a full web address.";
  const excluded = s(fd, "excludedDates", 400).split(/[\s,]+/).filter(Boolean);
  if (excluded.some((x) => !DATE.test(x))) fe.excludedDates = "Use dates like 2026-12-25, separated by commas.";
  const svc = s(fd, "serviceRestriction", 20);
  const method = s(fd, "verificationMethod", 30);
  if (Object.keys(fe).length) return { error: { error: Object.values(fe)[0], fieldErrors: fe } };
  const kids = cat === "kids_eat_free" || cat === "kids_discount";
  return {
    data: {
      businessId: String(fd.get("businessId") ?? ""), title, description: s(fd, "description", 600) || null, diningCategory: cat,
      isFree: kids ? (cat === "kids_eat_free" ? fd.get("isFree") !== "no" : false) : null, priceText: s(fd, "priceText", 120) || null,
      recurring, daysOfWeek: recurring ? days : [], startTime, endTime,
      startsAt: sd ? fromDateInput(`${sd}T00:00`)! : new Date(), endsAt: ed ? fromDateInput(`${ed}T23:59`) : !recurring && sd ? fromDateInput(`${sd}T23:59`) : null,
      minAge: minAge ?? null, maxAge: maxAge ?? null, adultPurchaseRequired: tri(fd, "adultPurchaseRequired"), adultPurchaseNote: s(fd, "adultPurchaseNote", 160) || null,
      kidsPerAdult: kpa ?? null, serviceRestriction: ["any", "dine_in_only", "takeout_only"].includes(svc) ? svc : null, terms: s(fd, "terms", 500) || null,
      holidayExclusions: s(fd, "holidayExclusions", 200) || null, excludedDates: excluded.slice(0, 40), sourceUrl: sourceUrl ?? null,
      verificationMethod: method && method in VERIFICATION_METHODS ? method : null, reverifyDays: rd ?? null,
    },
  };
}

