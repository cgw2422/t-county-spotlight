"use server";
import { z } from "zod";
import { db } from "@/lib/db";
import { clientIp, getCurrentUser } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { rateLimit } from "@/lib/rate-limit";
import { sanitizePlain } from "@/lib/sanitize";
import { sendEmail } from "@/lib/email";
import { absoluteUrl } from "@/lib/utils";
import { adminAddress } from "@/lib/sponsorships/email";
import { countLinks } from "@/lib/garage-sales-shared";
import { formAgeSeconds } from "@/lib/garage-sales";
import type { ActionState } from "@/components/ui/form-message";

/** "Report Incorrect Information" on a dining offer. Saved for the admin team and emailed to the admin address. */
export async function reportDiningOffer(_: ActionState, fd: FormData): Promise<ActionState> {
  if (fd.get("website_url")) return { ok: true, message: "Thanks! Our team will check this offer." }; // honeypot
  const ip = await clientIp();
  if (!rateLimit(`dining-report:${ip}`, 10, 60 * 60_000).ok) return { error: "You've sent several reports recently. Please try again later." };
  const promotionId = String(fd.get("promotionId") ?? "").slice(0, 40);
  const message = sanitizePlain(String(fd.get("message") ?? ""), 1500).trim();
  const emailRaw = String(fd.get("email") ?? "").trim().toLowerCase();
  if (message.length < 5) return { error: "Tell us briefly what's wrong.", fieldErrors: { message: "Required" } };
  if (countLinks(message) > 2) return { error: "Please include at most two links.", fieldErrors: { message: "Too many links" } };
  const email = emailRaw ? (z.string().email().max(200).safeParse(emailRaw).success ? emailRaw : null) : null;
  if (emailRaw && !email) return { error: "Enter a valid email address, or leave it blank.", fieldErrors: { email: "Invalid email" } };
  const promo = await db.promotion.findFirst({
    where: { id: promotionId, diningCategory: { not: null }, status: "APPROVED", deletedAt: null },
    select: { id: true, title: true, business: { select: { name: true } } },
  });
  if (!promo) return { error: "We couldn't find that offer. It may have just ended." };
  const recent = await db.diningReport.count({ where: { promotionId: promo.id, status: "open", createdAt: { gte: new Date(Date.now() - 86400_000) } } });
  if (recent >= 20) return { ok: true, message: "Thanks! This offer is already being checked by our team." };
  await db.diningReport.create({ data: { promotionId: promo.id, message, email } });
  const to = await adminAddress();
  if (to) {
    await sendEmail(to, `Dining offer reported: ${promo.title}`,
      `Someone reported incorrect information about "${promo.title}" at ${promo.business.name}:\n\n${message}\n\nReview it: ${absoluteUrl(`/admin/dining/promotions/${promo.id}/`)}\n\nT County Connect`).catch(() => {});
  }
  return { ok: true, message: "Thanks for letting us know! Our team will check this offer with the restaurant." };
}

const KINDS = ["restaurant", "kids_eat_free", "special", "hours", "info"] as const;
const schema = z.object({
  kind: z.enum(KINDS, { message: "Choose what you're telling us about." }),
  restaurantName: z.string().trim().min(2, "Enter the restaurant's name.").max(140),
  community: z.string().trim().max(80).optional(),
  details: z.string().trim().min(10, "Add a few details (at least a sentence).").max(3000),
  sourceUrl: z.string().trim().max(500).optional().transform((v) => {
    if (!v) return null;
    try { const u = new URL(v); return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : null; } catch { return null; }
  }),
  name: z.string().trim().max(120).optional(),
  email: z.string().trim().toLowerCase().max(200).optional().refine((v) => !v || z.string().email().safeParse(v).success, "Enter a valid email address, or leave it blank."),
});

/**
 * Public suggestion: a new restaurant, a Kids Eat Free offer, a special, hours or other corrections. Always goes to
 * the admin review queue; nothing is published from here.
 */
export async function suggestDining(_: ActionState, fd: FormData): Promise<ActionState> {
  if (fd.get("website_url")) return { ok: true, message: "Thanks! Your suggestion was sent to our team." };
  const age = formAgeSeconds(String(fd.get("t") ?? ""), String(fd.get("sig") ?? ""));
  if (age === null) return { error: "This form expired. Please reload the page and try again." };
  if (age < 3) return { error: "That was quick! Please check your details, then send again." };
  const ip = await clientIp();
  if (!rateLimit(`dining-suggest:${ip}`, 8, 60 * 60_000).ok) return { error: "You've sent several suggestions recently. Please try again in an hour." };
  const get = (k: string) => fd.get(k)?.toString() || undefined;
  const r = schema.safeParse({ kind: get("kind"), restaurantName: get("restaurantName"), community: get("community"), details: get("details"), sourceUrl: get("sourceUrl"), name: get("name"), email: get("email") });
  if (!r.success) {
    const fieldErrors: Record<string, string> = {};
    for (const i of r.error.issues) fieldErrors[String(i.path[0])] ??= i.message;
    return { error: "Please fix the highlighted fields.", fieldErrors };
  }
  const v = r.data;
  if (countLinks(v.details) > 2) return { error: "Please include at most two links in the details (use the link field).", fieldErrors: { details: "Too many links" } };
  const businessId = String(fd.get("businessId") ?? "").slice(0, 40) || null;
  const business = businessId ? await db.business.findFirst({ where: { id: businessId, deletedAt: null, status: "PUBLISHED" }, select: { id: true, name: true } }) : null;
  const user = await getCurrentUser();
  const sub = await db.diningSubmission.create({
    data: {
      kind: v.kind, businessId: business?.id ?? null, restaurantName: sanitizePlain(business?.name ?? v.restaurantName, 140), community: v.community ? sanitizePlain(v.community, 80) : null,
      details: sanitizePlain(v.details, 3000), sourceUrl: v.sourceUrl, name: v.name ? sanitizePlain(v.name, 120) : null, email: v.email || null,
      userId: user?.id ?? null, origin: "public",
    },
  });
  await audit(user?.id ?? null, "dining.suggestion", "DiningSubmission", sub.id, { kind: v.kind });
  const to = await adminAddress();
  if (to) await sendEmail(to, `Dining Guide suggestion: ${sub.restaurantName}`, `A visitor sent a ${v.kind.replace(/_/g, " ")} suggestion for ${sub.restaurantName}.\n\nReview it: ${absoluteUrl("/admin/dining/submissions/")}\n\nT County Connect`).catch(() => {});
  return { ok: true, message: "Thank you! Our team will check this with the restaurant before anything is added to the guide." };
}
