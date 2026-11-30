"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { clientIp } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { rateLimit } from "@/lib/rate-limit";
import { sanitizePlain } from "@/lib/sanitize";
import { formAgeSeconds } from "@/lib/garage-sales";
import type { ActionState } from "@/components/ui/form-message";
import { notifyNewInquiry, sendInquiryConfirmation } from "@/lib/sponsorships/email";
import { ensureSponsorshipSetup } from "@/lib/sponsorships/server";

const oneLine = (v: string, max: number) => sanitizePlain(v, max).replace(/[\r\n]+/g, " ").trim();
const schema = z.object({
  businessName: z.string().trim().min(2, "Enter your business name.").max(150),
  contactName: z.string().trim().min(2, "Enter your name.").max(120),
  email: z.string().trim().toLowerCase().email("Enter a valid email address.").max(200),
  phone: z.string().trim().min(7, "Enter a phone number.").max(30).regex(/^[0-9+().\-\s x]+$/, "Enter a valid phone number."),
  website: z.string().trim().max(300).optional(),
  levelId: z.string().max(40).optional(),
  message: z.string().trim().max(2000).optional(),
});

/**
 * Sponsorship inquiry (no account, listing, membership or payment needed). Saved for the admin pipeline;
 * the business gets a confirmation email and the admin a notification. Honeypot, minimum time on the form and
 * rate limits per connection and per email.
 */
export async function submitSponsorInquiry(_: ActionState, fd: FormData): Promise<ActionState> {
  if (fd.get("company_url")) return { ok: true, message: "Thank you! We'll be in touch soon." };
  const age = formAgeSeconds(String(fd.get("t") ?? ""), String(fd.get("sig") ?? ""));
  if (age === null) return { error: "This form expired. Please reload the page and try again." };
  if (age < 3) return { error: "That was quick! Please check your details, then send again." };
  const ip = await clientIp();
  if (!rateLimit(`sp-inquiry:${ip}`, 5, 60 * 60_000).ok) return { error: "You've sent several inquiries recently. Please try again later, or email us directly." };
  await ensureSponsorshipSetup();
  const key = String(fd.get("resource") ?? "");
  const resource = await db.sponsorshipResource.findUnique({ where: { key }, include: { levels: { where: { active: true } } } });
  if (!resource || !resource.enabled || !resource.inquiriesEnabled) return { error: "Sponsorship inquiries aren't open for this resource right now." };
  const get = (k: string) => String(fd.get(k) ?? "");
  const r = schema.safeParse({ businessName: get("businessName"), contactName: get("contactName"), email: get("email"), phone: get("phone"), website: get("website") || undefined, levelId: get("levelId") || undefined, message: get("message") || undefined });
  if (!r.success) {
    const fieldErrors: Record<string, string> = {};
    for (const i of r.error.issues) fieldErrors[String(i.path[0])] ??= i.message;
    return { error: "Please fix the highlighted fields.", fieldErrors };
  }
  const v = r.data;
  if (!rateLimit(`sp-inquiry-email:${v.email}`, 3, 24 * 3600_000).ok) return { error: "We already have recent inquiries from this email. We'll be in touch soon!" };
  let website: string | null = null;
  if (v.website) {
    const w = /^https?:\/\//i.test(v.website) ? v.website : `https://${v.website}`;
    try { const u = new URL(w); if (!/^https?:$/.test(u.protocol) || !u.hostname.includes(".")) throw new Error(); website = u.toString(); } catch { return { error: "Check the website or Facebook address.", fieldErrors: { website: "Check the address" } }; }
  }
  const level = v.levelId ? resource.levels.find((l) => l.id === v.levelId) ?? null : null;
  const inquiry = await db.sponsorshipInquiry.create({
    data: {
      resourceId: resource.id, levelId: level?.id ?? null, businessName: oneLine(v.businessName, 150), contactName: oneLine(v.contactName, 120), email: v.email,
      phone: oneLine(v.phone, 30), website, message: sanitizePlain(v.message, 2000) || null, source: "form", status: "new",
      activities: { create: { kind: "note", body: `Inquiry received from the ${resource.name} page.` } },
    },
  });
  await audit(null, "sponsorship.inquiry_received", "SponsorshipInquiry", inquiry.id, { resource: resource.key });
  await Promise.all([
    sendInquiryConfirmation(inquiry.email, inquiry.contactName, resource.name).catch((e) => console.error("[sponsorships] confirmation email failed", e)),
    notifyNewInquiry(inquiry.id).catch((e) => console.error("[sponsorships] admin email failed", e)),
  ]);
  revalidatePath("/admin/sponsorships", "layout");
  return { ok: true, message: `Thank you, ${inquiry.contactName.split(" ")[0]}! We received your interest in sponsoring the ${resource.name}. We'll reach out personally within a few business days to talk about options. A confirmation is on its way to ${inquiry.email}.` };
}
