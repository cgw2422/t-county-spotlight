"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { requireAdmin, requireStaff } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { sanitizePlain } from "@/lib/sanitize";
import { slugify } from "@/lib/utils";
import { communityName } from "@/lib/my-t-county-shared";
import { parseCsv, CsvError } from "@/lib/gives/csv";
import type { ActionState } from "@/components/ui/form-message";
import { scheduleFromForm } from "@/lib/lights/schedule";
import { mirrorBusinessHours } from "@/lib/dining/hours";
import { clearRestaurantCache } from "@/lib/dining/server";
import { saveDiningSettings } from "@/lib/dining/settings";
import { approveAndStartRun, approveCandidate, cancelRun, checkRun, createDiscoveryRun, importFile, rejectCandidate } from "@/lib/dining/import-server";
import { cuisineSlug, RESTAURANT_TYPES, VERIFICATION_METHODS } from "@/lib/dining/shared";
import { getAll, uniqueSlug } from "../_lib/form";
import { readPromotionForm } from "@/lib/dining/promo-form";

const done = (paths: string[] = []) => {
  clearRestaurantCache();
  revalidatePath("/admin/dining", "layout");
  revalidatePath("/guides/dining", "layout");
  for (const p of paths) revalidatePath(p);
};
const s = (fd: FormData, k: string, max = 300) => sanitizePlain(String(fd.get(k) ?? ""), max).trim();
const tri = (fd: FormData, k: string): boolean | null => (fd.get(k) === "yes" ? true : fd.get(k) === "no" ? false : null);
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
const DATE = /^\d{4}-\d{2}-\d{2}$/;

// ───────────── restaurants ─────────────

/** Adds a dining profile to an existing listing (the listing stays the one public profile). */
export async function addDiningProfile(_: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireStaff();
  const businessId = String(fd.get("businessId") ?? "");
  const b = await db.business.findFirst({ where: { id: businessId, deletedAt: null }, select: { id: true, latitude: true, longitude: true } });
  if (!b) return { error: "Choose a listing." };
  const { countyCheck } = await import("@/lib/dining/county");
  await db.diningProfile.upsert({ where: { businessId }, create: { businessId, countyCheck: countyCheck(b.latitude, b.longitude) }, update: {} });
  await audit(user.id, "dining.profile_added", "Business", businessId);
  done();
  redirect(`/admin/dining/restaurants/${businessId}/`);
}

export async function saveDiningProfile(_: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireStaff();
  const businessId = String(fd.get("businessId") ?? "");
  const b = await db.business.findFirst({ where: { id: businessId, deletedAt: null }, include: { dining: true } });
  if (!b || !b.dining) return { error: "Restaurant not found." };
  const fieldErrors: Record<string, string> = {};
  const other = s(fd, "otherCuisines", 200).split(",").map((x) => cuisineSlug(x)).filter(Boolean);
  const cuisines = [...new Set([...getAll(fd, "cuisines").map(cuisineSlug), ...other])].filter(Boolean).slice(0, 8);
  const type = s(fd, "restaurantType", 30);
  const price = intOrNull(fd, "priceLevel", 1, 3);
  if (price === undefined) fieldErrors.priceLevel = "Choose a price level.";
  const menuUrl = httpOrNull(s(fd, "menuUrl", 500));
  if (menuUrl === undefined) fieldErrors.menuUrl = "Enter a full web address.";
  const status = s(fd, "operatingStatus", 30);
  const reopensOn = s(fd, "reopensOn", 10);
  if (reopensOn && !DATE.test(reopensOn)) fieldErrors.reopensOn = "Choose a date.";
  if (Object.keys(fieldErrors).length) return { error: Object.values(fieldErrors)[0], fieldErrors };
  const data: Prisma.DiningProfileUpdateInput = {
    cuisines, restaurantType: type && type in RESTAURANT_TYPES ? type : null, priceLevel: price ?? null,
    meals: getAll(fd, "meals").filter((m) => ["breakfast", "brunch", "lunch", "dinner", "dessert"].includes(m)),
    dineIn: tri(fd, "dineIn"), takeout: tri(fd, "takeout"), delivery: tri(fd, "delivery"), outdoorSeating: tri(fd, "outdoorSeating"),
    familyFriendly: tri(fd, "familyFriendly"), dateNight: tri(fd, "dateNight"), quickBite: tri(fd, "quickBite"), locallyOwned: tri(fd, "locallyOwned"),
    chainName: s(fd, "chainName", 80) || null, summary: s(fd, "summary", 400) || null,
    popularItems: s(fd, "popularItems", 800).split(/\r?\n/).map((x) => x.trim().slice(0, 80)).filter(Boolean).slice(0, 8),
    operatingStatus: ["operational", "temporarily_closed", "permanently_closed", "unknown"].includes(status) ? status : "unknown",
    closureNote: s(fd, "closureNote", 200) || null, reopensOn: reopensOn || null,
    pickerEligible: fd.get("pickerEligible") === "on", pickerNote: s(fd, "pickerNote", 200) || null,
    countyCheck: ["inside", "border", "outside", "unknown"].includes(s(fd, "countyCheck")) ? s(fd, "countyCheck") : "unknown",
    countyCheckNote: s(fd, "countyCheckNote", 200) || null,
  };
  if (fd.get("markVerified") === "on") Object.assign(data, { verificationStatus: "verified", lastVerifiedAt: new Date() });
  await db.$transaction([
    db.diningProfile.update({ where: { businessId }, data }),
    db.business.update({ where: { id: businessId }, data: { menuUrl } }),
  ]);
  await audit(user.id, "dining.profile_saved", "Business", businessId);
  done([`/business/${b.slug}/`]);
  return { ok: true, message: "Restaurant details saved." };
}

export async function saveDiningHours(_: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireStaff();
  const businessId = String(fd.get("businessId") ?? "");
  const b = await db.business.findFirst({ where: { id: businessId, deletedAt: null }, include: { dining: true } });
  if (!b?.dining) return { error: "Restaurant not found." };
  const parsed = scheduleFromForm(String(fd.get("schedule") ?? ""), (x) => sanitizePlain(x, 120));
  if (parsed.error) return { error: parsed.error };
  const method = s(fd, "verifiedBy", 40);
  const verified = fd.get("verifiedNow") === "on";
  const source = verified ? `Staff (${VERIFICATION_METHODS[method] ?? "verified"})` : b.dining.hoursSource ?? "Staff";
  await db.$transaction([
    db.diningProfile.update({
      where: { businessId },
      data: {
        schedule: parsed.schedule ? (parsed.schedule as unknown as Prisma.InputJsonValue) : undefined,
        ...(parsed.schedule ? {} : { schedule: undefined }),
        hoursSource: source, ...(verified ? { hoursVerifiedAt: new Date() } : {}),
      },
    }),
    ...(parsed.schedule ? [db.business.update({ where: { id: businessId }, data: { hours: mirrorBusinessHours(parsed.schedule) } })] : []),
  ]);
  if (!parsed.schedule) await db.$executeRaw`UPDATE "DiningProfile" SET "schedule" = NULL, "hoursVerifiedAt" = NULL WHERE "businessId" = ${businessId}`;
  await audit(user.id, "dining.hours_saved", "Business", businessId, { verified });
  done([`/business/${b.slug}/`]);
  return { ok: true, message: verified ? "Hours saved and marked verified today." : "Hours saved. They count as verified only once you tick “Verified today”." };
}

export async function verifyHoursNow(_: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireStaff();
  const businessId = String(fd.get("businessId") ?? "");
  const p = await db.diningProfile.findUnique({ where: { businessId } });
  if (!p?.schedule) return { error: "Add hours before marking them verified." };
  await db.diningProfile.update({ where: { businessId }, data: { hoursVerifiedAt: new Date() } });
  await audit(user.id, "dining.hours_verified", "Business", businessId);
  done();
  return { ok: true, message: "Hours marked verified today." };
}

export async function togglePicker(_: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireStaff();
  const businessId = String(fd.get("businessId") ?? "");
  const value = fd.get("value") === "1";
  await db.diningProfile.update({ where: { businessId }, data: { pickerEligible: value } });
  await audit(user.id, value ? "dining.picker_on" : "dining.picker_off", "Business", businessId);
  done();
  return { ok: true, message: value ? "Included in the picker." : "Left out of the picker." };
}

/** Resolves one recorded conflict: keep the current value, or apply the incoming one. */
export async function resolveConflict(_: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireStaff();
  const businessId = String(fd.get("businessId") ?? "");
  const index = Number(fd.get("index"));
  const apply = fd.get("apply") === "1";
  const b = await db.business.findFirst({ where: { id: businessId }, include: { dining: true } });
  const list = Array.isArray(b?.dining?.conflicts) ? ([...(b!.dining!.conflicts as unknown[])] as { field: string; incoming: string }[]) : [];
  const c = list[index];
  if (!b || !c) return { error: "That conflict was already resolved." };
  if (apply) {
    if (c.field === "phone" || c.field === "website" || c.field === "address" || c.field === "name") await db.business.update({ where: { id: businessId }, data: { [c.field]: c.incoming } });
    if (c.field === "operatingStatus") await db.diningProfile.update({ where: { businessId }, data: { operatingStatus: c.incoming } });
  } else if (c.field === "operatingStatus") {
    // Keeping the restaurant open after an import said it closed: restore what staff confirm.
    await db.diningProfile.update({ where: { businessId }, data: { operatingStatus: "operational" } });
  }
  list.splice(index, 1);
  await db.diningProfile.update({ where: { businessId }, data: { conflicts: list.length ? (list as unknown as Prisma.InputJsonValue) : undefined, ...(list.length ? {} : { verificationStatus: "verified", lastVerifiedAt: new Date() }) } });
  if (!list.length) await db.$executeRaw`UPDATE "DiningProfile" SET "conflicts" = NULL WHERE "businessId" = ${businessId}`;
  await audit(user.id, apply ? "dining.conflict_applied" : "dining.conflict_kept", "Business", businessId, { field: c.field });
  done([`/business/${b.slug}/`]);
  return { ok: true, message: apply ? "Updated from the import." : "Kept the current value." };
}

// ───────────── offers (Kids Eat Free, specials, deals) ─────────────

export async function saveDiningPromotion(_: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireStaff();
  const id = String(fd.get("id") ?? "") || null;
  const existing = id ? await db.promotion.findFirst({ where: { id, diningCategory: { not: null } } }) : null;
  if (id && !existing) return { error: "Offer not found." };
  const r = readPromotionForm(fd);
  if ("error" in r) return r.error;
  const d = r.data;
  const b = await db.business.findFirst({ where: { id: d.businessId, deletedAt: null }, select: { id: true } });
  if (!b) return { error: "Choose the restaurant.", fieldErrors: { businessId: "Choose the restaurant." } };
  const verifyNow = fd.get("verifyNow") === "on";
  const intent = String(fd.get("intent") ?? "save");
  const status = intent === "approve" ? "APPROVED" : existing?.status ?? (fd.get("status") === "APPROVED" ? "APPROVED" : "PENDING");
  if (status === "APPROVED" && verifyNow && !d.verificationMethod) return { error: "Say how the offer was verified.", fieldErrors: { verificationMethod: "Choose how it was verified." } };
  const data = {
    ...d,
    status: status as "APPROVED" | "PENDING",
    ...(verifyNow ? { verificationStatus: "verified", lastVerifiedAt: new Date() } : {}),
  };
  let pid = id;
  if (existing) await db.promotion.update({ where: { id: existing.id }, data });
  else {
    const slug = await uniqueSlug(slugify(d.title), async (x) => !!(await db.promotion.findFirst({ where: { slug: x }, select: { id: true } })));
    pid = (await db.promotion.create({ data: { ...data, slug, createdById: user.id, sourceType: s(fd, "sourceType", 30) || "staff" } })).id;
  }
  await audit(user.id, existing ? "dining.offer_saved" : "dining.offer_created", "Promotion", pid!, { verified: verifyNow, status });
  done();
  if (!existing) redirect(`/admin/dining/promotions/${pid}/?saved=1`);
  return { ok: true, message: verifyNow ? "Saved and marked verified today." : "Saved." };
}

const PROMO_ACTIONS = ["approve", "reject", "verify", "unpublish", "republish", "delete", "unverify"] as const;
type PromoAction = (typeof PROMO_ACTIONS)[number];

async function applyPromoAction(ids: string[], act: PromoAction, userId: string, note?: string) {
  const where = { id: { in: ids }, diningCategory: { not: null } };
  const now = new Date();
  switch (act) {
    case "approve": await db.promotion.updateMany({ where, data: { status: "APPROVED", rejectionReason: null } }); break;
    case "reject": await db.promotion.updateMany({ where, data: { status: "REJECTED", rejectionReason: note ?? null } }); break;
    case "verify": await db.promotion.updateMany({ where, data: { verificationStatus: "verified", lastVerifiedAt: now } }); break;
    case "unverify": await db.promotion.updateMany({ where, data: { verificationStatus: "needs_reverification" } }); break;
    case "unpublish": await db.promotion.updateMany({ where, data: { status: "UNPUBLISHED" } }); break;
    case "republish": await db.promotion.updateMany({ where, data: { status: "APPROVED" } }); break;
    case "delete": await db.promotion.updateMany({ where, data: { deletedAt: now } }); break;
  }
  if (act === "verify") await db.diningReport.updateMany({ where: { promotionId: { in: ids }, status: "open" }, data: { status: "resolved", resolvedAt: now } });
  await audit(userId, `dining.offer_${act}`, "Promotion", ids.length === 1 ? ids[0] : undefined, { ids });
}

export async function promotionAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireStaff();
  const act = String(fd.get("act")) as PromoAction;
  if (!PROMO_ACTIONS.includes(act)) return { error: "Unknown action." };
  const ids = [...getAll(fd, "ids"), String(fd.get("id") ?? "")].filter(Boolean).slice(0, 200);
  if (!ids.length) return { error: "Select at least one offer." };
  if (act === "verify") {
    const unapproved = await db.promotion.count({ where: { id: { in: ids }, status: { not: "APPROVED" } } });
    if (unapproved && fd.get("alsoApprove") !== "1") return { error: "Approve offers before marking them verified." };
  }
  await applyPromoAction(ids, act, user.id, s(fd, "reason", 300) || undefined);
  done();
  if (act === "delete" && fd.get("id")) redirect("/admin/dining/promotions/");
  return { ok: true, message: `${ids.length} offer${ids.length === 1 ? "" : "s"} updated.` };
}

// ───────────── submissions & reports ─────────────

export async function resolveSubmission(_: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireStaff();
  const id = String(fd.get("id") ?? "");
  const status = fd.get("status") === "accepted" ? "accepted" : "declined";
  await db.diningSubmission.updateMany({ where: { id }, data: { status, resolvedById: user.id, resolvedAt: new Date(), staffNote: s(fd, "reason", 300) || null } });
  await audit(user.id, `dining.submission_${status}`, "DiningSubmission", id);
  done();
  return { ok: true, message: status === "accepted" ? "Marked done." : "Declined." };
}

export async function resolveReport(_: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireStaff();
  const id = String(fd.get("id") ?? "");
  const r = await db.diningReport.findUnique({ where: { id } });
  if (!r) return { error: "Report not found." };
  const dispute = fd.get("dispute") === "1";
  await db.diningReport.update({ where: { id }, data: { status: "resolved", resolvedAt: new Date() } });
  if (dispute) await db.promotion.update({ where: { id: r.promotionId }, data: { verificationStatus: "disputed" } });
  await audit(user.id, dispute ? "dining.report_disputed" : "dining.report_resolved", "Promotion", r.promotionId);
  done();
  return { ok: true, message: dispute ? "Offer hidden until it is verified again." : "Report closed." };
}

// ───────────── settings ─────────────

export async function saveSettingsAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireAdmin();
  const num = (k: string) => Number(String(fd.get(k) ?? "").trim());
  const sched = String(fd.get("refreshSchedule"));
  const v = await saveDiningSettings({
    minRating: num("minRating"), minReviewsForRating: num("minReviewsForRating"), hoursMaxAgeDays: num("hoursMaxAgeDays"), reverifyDays: num("reverifyDays"),
    defaultRadiusMiles: num("defaultRadiusMiles"), costPerPlaceCents: num("costPerPlaceCents"), costPerDetailCents: num("costPerDetailCents"),
    maxRunCostCents: Math.round(num("maxRunDollars") * 100),
    refreshSchedule: sched === "monthly" || sched === "quarterly" ? sched : "off",
    searchTerms: String(fd.get("searchTerms") ?? "").split(/\r?\n|,/).map((t) => sanitizePlain(t, 40).trim()).filter(Boolean),
  });
  await audit(user.id, "dining.settings_saved", "Setting", "diningGuide", v as unknown as Prisma.InputJsonValue);
  done();
  return { ok: true, message: "Dining Guide settings saved." };
}

// ───────────── import ─────────────

export async function createDiscovery(_: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireAdmin();
  const mode = fd.get("mode") === "communities" ? "communities" : "county";
  let runId = "";
  try {
    const run = await createDiscoveryRun({
      mode, communities: getAll(fd, "communities").map((c) => communityName(c) ?? "").filter(Boolean),
      searchTerms: String(fd.get("searchTerms") ?? "").split(/\r?\n|,/).map((t) => sanitizePlain(t, 40).trim()).filter(Boolean),
      maxPerSearch: Number(fd.get("maxPerSearch") || 60), label: s(fd, "label", 120), userId: user.id,
    });
    runId = run.id;
  } catch (e) { return { error: (e as Error).message }; }
  done();
  redirect(`/admin/dining/import/runs/${runId}/`);
}

export async function runAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireAdmin();
  const id = String(fd.get("id") ?? "");
  const act = String(fd.get("act"));
  try {
    if (act === "approve") {
      if (fd.get("confirmCost") !== "1") return { error: "Confirm the estimated cost first." };
      await approveAndStartRun(id, user.id);
    } else if (act === "check") await checkRun(id);
    else if (act === "cancel") await cancelRun(id, user.id);
    else return { error: "Unknown action." };
  } catch (e) { return { error: (e as Error).message }; }
  done();
  return { ok: true, message: act === "approve" ? "Started. Check back in a few minutes." : act === "check" ? "Status updated." : "Canceled." };
}

export async function uploadRestaurants(_: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireStaff();
  const file = fd.get("file");
  const pasted = String(fd.get("pasted") ?? "").trim();
  const format = fd.get("format") === "json" ? "json" : "csv";
  let text = pasted, name = "pasted";
  if (file instanceof File && file.size) {
    if (file.size > 2_000_000) return { error: "The file is over 2 MB. Split it into smaller files." };
    text = await file.text(); name = file.name.slice(0, 150);
  }
  if (!text) return { error: "Choose a file or paste the data." };
  let rows: Record<string, unknown>[] = [];
  try {
    if (format === "json") {
      const j = JSON.parse(text);
      rows = Array.isArray(j) ? j : Array.isArray(j?.restaurants) ? j.restaurants : [];
      if (!rows.length) return { error: "The JSON needs an array of restaurants (or { \"restaurants\": [...] })." };
    } else {
      const table = parseCsv(text);
      const header = (table[0] ?? []).map((h) => h.trim().toLowerCase());
      if (!header.includes("name")) return { error: "The CSV needs a header row with at least a “name” column." };
      rows = table.slice(1).filter((r) => r.some((c) => c.trim())).map((r) => Object.fromEntries(header.map((h, i) => [h, r[i] ?? ""])));
    }
  } catch (e) {
    return { error: e instanceof CsvError ? e.message : "Couldn't read that file. Check the format and try again." };
  }
  if (rows.length > 2000) return { error: "Please import at most 2,000 restaurants at a time." };
  const run = await importFile(format, name, rows, user.id);
  done();
  redirect(`/admin/dining/import/runs/${run.id}/`);
}

export async function candidateAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireStaff();
  const act = String(fd.get("act"));
  const ids = [...getAll(fd, "ids"), String(fd.get("id") ?? "")].filter(Boolean).slice(0, 200);
  if (!ids.length) return { error: "Select at least one restaurant." };
  let ok = 0;
  const errors: string[] = [];
  for (const id of ids) {
    try {
      if (act === "approve") await approveCandidate(id, user.id);
      else if (act === "new") await approveCandidate(id, user.id, { asNew: true });
      else if (act === "merge") await approveCandidate(id, user.id, { businessId: String(fd.get("businessId") ?? "") || null });
      else if (act === "reject") await rejectCandidate(id, user.id, s(fd, "reason", 300));
      else return { error: "Unknown action." };
      ok++;
    } catch (e) { errors.push((e as Error).message); }
  }
  done();
  if (errors.length && !ok) return { error: errors[0] };
  return { ok: true, message: `${ok} restaurant${ok === 1 ? "" : "s"} ${act === "reject" ? "rejected" : "approved"}.${errors.length ? ` ${errors.length} skipped: ${errors[0]}` : ""}` };
}
