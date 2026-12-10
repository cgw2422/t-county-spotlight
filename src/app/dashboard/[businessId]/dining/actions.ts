"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireBusinessAccess } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { sanitizePlain } from "@/lib/sanitize";
import { sendEmail } from "@/lib/email";
import { absoluteUrl, slugify } from "@/lib/utils";
import { adminAddress } from "@/lib/sponsorships/email";
import { scheduleFromForm } from "@/lib/lights/schedule";
import { mirrorBusinessHours } from "@/lib/dining/hours";
import { readPromotionForm } from "@/lib/dining/promo-form";
import { clearRestaurantCache } from "@/lib/dining/server";
import { cuisineSlug, MEALS, PRICE_LEVELS } from "@/lib/dining/shared";
import type { ActionState } from "@/components/ui/form-message";
import type { Prisma } from "@/generated/prisma/client";

/**
 * Restaurant owners' Dining Guide tools. Free for every claimed listing (no paid plan needed). Owners manage their
 * own hours, details and offers. New or edited offers wait for a quick review by our team before they're public;
 * hours and details saved by the owner count as verified by the owner.
 */
const s = (fd: FormData, k: string, max = 300) => sanitizePlain(String(fd.get(k) ?? ""), max).trim();
const tri = (fd: FormData, k: string): boolean | null => (fd.get(k) === "yes" ? true : fd.get(k) === "no" ? false : null);
const DATE = /^\d{4}-\d{2}-\d{2}$/;

async function access(fd: FormData) {
  const businessId = String(fd.get("businessId") ?? "");
  if (!businessId) redirect("/dashboard/");
  return requireBusinessAccess(businessId);
}
function done(businessId: string, slug: string) {
  clearRestaurantCache();
  revalidatePath(`/dashboard/${businessId}/dining/`);
  revalidatePath(`/business/${slug}/`);
}
async function notifyAdmin(subject: string, body: string) {
  const to = await adminAddress();
  if (to) await sendEmail(to, subject, `${body}\n\nT County Connect`).catch(() => {});
}

/** Adds a restaurant listing to the Dining Guide (Food & Dining listings only; our team is notified). */
export async function joinDiningGuide(_: ActionState, fd: FormData): Promise<ActionState> {
  const { user, business } = await access(fd);
  if (business.status !== "PUBLISHED") return { error: "Your listing needs to be published before it can join the Dining Guide." };
  const isRestaurant = await db.business.count({ where: { id: business.id, categories: { some: { slug: "food-dining" } } } });
  if (!isRestaurant) return { error: "The Dining Guide is for restaurants and other food businesses. Contact us if your listing should be included." };
  await db.diningProfile.upsert({ where: { businessId: business.id }, create: { businessId: business.id, sources: [{ label: "Added by the owner", url: null, at: new Date().toISOString().slice(0, 10) }] }, update: {} });
  await audit(user.id, "dining.owner_joined", "Business", business.id);
  await notifyAdmin(`Dining Guide: ${business.name} joined`, `${business.name} added itself to the Dining Guide from its dashboard. Check its details: ${absoluteUrl(`/admin/dining/restaurants/${business.id}/`)}`);
  done(business.id, business.slug);
  return { ok: true, message: "Welcome to the Dining Guide! Add your hours next so you can appear in “Where Should We Eat?”." };
}

export async function saveOwnerHours(_: ActionState, fd: FormData): Promise<ActionState> {
  const { user, business } = await access(fd);
  const p = await db.diningProfile.findUnique({ where: { businessId: business.id } });
  if (!p) return { error: "Join the Dining Guide first." };
  if (fd.get("confirm") !== "on") return { error: "Please confirm these are your current hours.", fieldErrors: { confirm: "Required" } };
  const parsed = scheduleFromForm(String(fd.get("schedule") ?? ""), (x) => sanitizePlain(x, 120));
  if (parsed.error) return { error: parsed.error };
  if (!parsed.schedule) return { error: "Add your hours (or mark days closed) before saving." };
  await db.$transaction([
    db.diningProfile.update({ where: { businessId: business.id }, data: { schedule: parsed.schedule as unknown as Prisma.InputJsonValue, hoursSource: "Owner", hoursVerifiedAt: new Date() } }),
    db.business.update({ where: { id: business.id }, data: { hours: mirrorBusinessHours(parsed.schedule) } }),
  ]);
  await audit(user.id, "dining.owner_hours", "Business", business.id);
  done(business.id, business.slug);
  return { ok: true, message: "Hours saved. Thanks for keeping them current!" };
}

export async function saveOwnerDetails(_: ActionState, fd: FormData): Promise<ActionState> {
  const { user, business } = await access(fd);
  const p = await db.diningProfile.findUnique({ where: { businessId: business.id } });
  if (!p) return { error: "Join the Dining Guide first." };
  const other = s(fd, "otherCuisines", 200).split(",").map((x) => cuisineSlug(x)).filter(Boolean);
  const cuisines = [...new Set([...fd.getAll("cuisines").map((v) => cuisineSlug(String(v))), ...other])].filter(Boolean).slice(0, 8);
  const priceRaw = Number(fd.get("priceLevel"));
  const priceLevel = PRICE_LEVELS.some((x) => x.level === priceRaw) ? priceRaw : null;
  const menuRaw = s(fd, "menuUrl", 500);
  let menuUrl: string | null = null;
  if (menuRaw) {
    try { const u = new URL(/^https?:\/\//i.test(menuRaw) ? menuRaw : `https://${menuRaw}`); if (!u.protocol.startsWith("http")) throw new Error(); menuUrl = u.toString(); }
    catch { return { error: "Enter the full menu web address.", fieldErrors: { menuUrl: "Invalid link" } }; }
  }
  const status = s(fd, "operatingStatus", 30) === "temporarily_closed" ? "temporarily_closed" : "operational";
  const reopensOn = s(fd, "reopensOn", 10);
  if (reopensOn && !DATE.test(reopensOn)) return { error: "Choose the reopening date.", fieldErrors: { reopensOn: "Choose a date" } };
  await db.$transaction([
    db.diningProfile.update({
      where: { businessId: business.id },
      data: {
        cuisines, priceLevel, meals: fd.getAll("meals").map(String).filter((m) => MEALS.some((x) => x.key === m)),
        dineIn: tri(fd, "dineIn"), takeout: tri(fd, "takeout"), delivery: tri(fd, "delivery"), outdoorSeating: tri(fd, "outdoorSeating"),
        familyFriendly: tri(fd, "familyFriendly"), locallyOwned: tri(fd, "locallyOwned"),
        summary: s(fd, "summary", 400) || null,
        popularItems: s(fd, "popularItems", 800).split(/\r?\n/).map((x) => x.trim().slice(0, 80)).filter(Boolean).slice(0, 8),
        // A permanent closure is handled by our team (so a listing isn't removed by mistake); owners can mark temporary closures.
        ...(p.operatingStatus === "permanently_closed" ? {} : { operatingStatus: status, reopensOn: status === "temporarily_closed" ? reopensOn || null : null, closureNote: status === "temporarily_closed" ? s(fd, "closureNote", 200) || null : null }),
        verificationStatus: "verified", lastVerifiedAt: new Date(),
      },
    }),
    db.business.update({ where: { id: business.id }, data: { menuUrl } }),
  ]);
  await audit(user.id, "dining.owner_details", "Business", business.id);
  done(business.id, business.slug);
  return { ok: true, message: "Details saved." };
}

/** "Everything is still correct": re-confirms hours and every approved offer in one tap. */
export async function reconfirmDining(_: ActionState, fd: FormData): Promise<ActionState> {
  const { user, business } = await access(fd);
  const p = await db.diningProfile.findUnique({ where: { businessId: business.id } });
  if (!p) return { error: "Join the Dining Guide first." };
  const now = new Date();
  const [, offers] = await db.$transaction([
    db.diningProfile.update({ where: { businessId: business.id }, data: { ...(p.schedule ? { hoursVerifiedAt: now, hoursSource: "Owner" } : {}), verificationStatus: "verified", lastVerifiedAt: now } }),
    db.promotion.updateMany({
      where: { businessId: business.id, diningCategory: { not: null }, status: "APPROVED", deletedAt: null, verificationStatus: { in: ["verified", "needs_reverification"] }, OR: [{ endsAt: null }, { endsAt: { gt: now } }] },
      data: { verificationStatus: "verified", lastVerifiedAt: now, verificationMethod: "owner_confirmed" },
    }),
  ]);
  await audit(user.id, "dining.owner_reconfirmed", "Business", business.id, { offers: offers.count });
  done(business.id, business.slug);
  return { ok: true, message: `Thanks! ${p.schedule ? "Your hours" : "Your details"}${offers.count ? ` and ${offers.count} ${offers.count === 1 ? "offer" : "offers"}` : ""} are confirmed as of today.` };
}

/** Owner offers always go to our team for a quick review (status PENDING) before they're public. */
export async function saveOwnerOffer(_: ActionState, fd: FormData): Promise<ActionState> {
  const { user, business } = await access(fd);
  if (!(await db.diningProfile.findUnique({ where: { businessId: business.id }, select: { id: true } }))) return { error: "Join the Dining Guide first." };
  fd.set("businessId", business.id);
  const r = readPromotionForm(fd);
  if ("error" in r) return r.error;
  const d = { ...r.data, verificationMethod: "owner_confirmed", reverifyDays: null, businessId: business.id };
  const id = String(fd.get("id") ?? "") || null;
  const existing = id ? await db.promotion.findFirst({ where: { id, businessId: business.id, diningCategory: { not: null }, deletedAt: null } }) : null;
  if (id && !existing) return { error: "Offer not found." };
  const data = { ...d, status: "PENDING" as const, sourceType: "owner", verificationStatus: "unverified", lastVerifiedAt: null };
  let pid = existing?.id;
  if (existing) await db.promotion.update({ where: { id: existing.id }, data });
  else {
    const root = slugify(`${business.name} ${d.title}`).slice(0, 70) || "offer";
    let slug = root;
    for (let i = 2; await db.promotion.findFirst({ where: { slug }, select: { id: true } }); i++) slug = `${root}-${i}`;
    pid = (await db.promotion.create({ data: { ...data, slug, createdById: user.id } })).id;
  }
  await audit(user.id, existing ? "dining.owner_offer_saved" : "dining.owner_offer_created", "Promotion", pid);
  await notifyAdmin(`Dining offer to review: ${d.title}`, `${business.name} ${existing ? "updated" : "submitted"} "${d.title}". Review it: ${absoluteUrl(`/admin/dining/promotions/${pid}/`)}`);
  done(business.id, business.slug);
  redirect(`/dashboard/${business.id}/dining/?offer=sent`);
}

export async function endOwnerOffer(_: ActionState, fd: FormData): Promise<ActionState> {
  const { user, business } = await access(fd);
  const id = String(fd.get("offerId") ?? "");
  const p = await db.promotion.findFirst({ where: { id, businessId: business.id, diningCategory: { not: null }, deletedAt: null } });
  if (!p) return { error: "Offer not found." };
  await db.promotion.update({ where: { id: p.id }, data: { status: "UNPUBLISHED", endsAt: p.endsAt && p.endsAt < new Date() ? p.endsAt : new Date() } });
  await audit(user.id, "dining.owner_offer_ended", "Promotion", p.id);
  done(business.id, business.slug);
  return { ok: true, message: "Offer ended. It no longer appears in the guide." };
}
