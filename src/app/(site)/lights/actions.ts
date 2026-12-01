"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { clientIp } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { rateLimit } from "@/lib/rate-limit";
import { sanitizePlain } from "@/lib/sanitize";
import { sendEmail } from "@/lib/email";
import { getSettings } from "@/lib/settings";
import { absoluteUrl } from "@/lib/utils";
import { countLinks } from "@/lib/garage-sales-shared";
import { formAgeSeconds } from "@/lib/garage-sales";
import type { ActionState } from "@/components/ui/form-message";
import { geocodeAddress, getLightsSettings, uniqueLightSlug } from "@/lib/lights/server";
import { ADMISSIONS, CATEGORIES, RELATIONSHIPS } from "@/lib/lights/shared";
import { isCommunityError, placeLabel, readCommunity } from "@/lib/outside-county";
import { outsideAllowed } from "@/lib/outside-county-server";
import { scheduleFromForm } from "@/lib/lights/schedule";
import { Prisma } from "@/generated/prisma/client";

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).or(z.literal("")).optional();
const url = z.string().max(500).optional().transform((v) => {
  const t = (v ?? "").trim();
  if (!t) return null;
  try { const u = new URL(t); return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : null; } catch { return null; }
});
const schema = z.object({
  name: z.string().trim().min(3, "Give the display a name, like “Main Street Light Show”.").max(120),
  address: z.string().trim().min(5, "Enter the street address.").max(200),
  category: z.enum(CATEGORIES, { message: "Choose a display type." }),
  description: z.string().trim().min(20, "Tell visitors a little about it (at least a sentence).").max(2000),
  hours: z.string().trim().max(120).optional(),
  startDate: day, endDate: day,
  admission: z.enum(ADMISSIONS),
  admissionDetails: z.string().trim().max(200).optional(),
  radioFrequency: z.string().trim().max(40).optional(),
  website: url,
  email: z.string().trim().toLowerCase().email("Enter a valid email address (kept private).").max(200),
  relationship: z.enum(RELATIONSHIPS, { message: "Tell us how you're connected to this display." }),
});

const PRIVATE_HINT = /\b(the\s+)?[A-Z][a-z]+\s+(family|residence|home)\b/;

/**
 * Public submission (no account). Always saved as "awaiting review": nothing is published until an admin
 * approves it, and a private home nominated by someone else additionally needs the owner's permission confirmed.
 */
export async function submitLightDisplay(_: ActionState, fd: FormData): Promise<ActionState> {
  if (fd.get("website_url")) return { ok: true, message: "Thanks! Your display was sent for review." }; // honeypot
  const age = formAgeSeconds(String(fd.get("t") ?? ""), String(fd.get("sig") ?? ""));
  if (age === null) return { error: "This form expired. Please reload the page and try again." };
  if (age < 4) return { error: "That was quick! Please check your details, then submit again." };
  const ip = await clientIp();
  if (!rateLimit(`lights-submit:${ip}`, 8, 60 * 60_000).ok) return { error: "You've sent several displays recently. Please try again in an hour." };
  const settings = await getLightsSettings();
  if (!settings.submissionsOpen) return { error: "Submissions are closed for this season. Thank you!" };
  if (fd.get("consent") !== "on") return { error: "Please confirm the details are accurate and contain no private contact information.", fieldErrors: { consent: "Required" } };

  const get = (k: string) => fd.get(k)?.toString() ?? "";
  const r = schema.safeParse({
    name: get("name"), address: get("address"), category: get("category"), description: get("description"),
    hours: get("hours") || undefined, startDate: get("startDate"), endDate: get("endDate"), admission: get("admission") || "free",
    admissionDetails: get("admissionDetails") || undefined, radioFrequency: get("radioFrequency") || undefined, website: get("website") || undefined,
    email: get("email"), relationship: get("relationship"),
  });
  if (!r.success) {
    const fieldErrors: Record<string, string> = {};
    for (const i of r.error.issues) fieldErrors[String(i.path[0])] ??= i.message;
    return { error: "Please fix the highlighted fields.", fieldErrors };
  }
  const v = r.data;
  // Community: a T County community, or "Outside of T County" with the real town and state (when Lights accept it).
  const place = readCommunity(get, { allowOutside: await outsideAllowed("lights"), clean: (t) => sanitizePlain(t, 80) });
  if (!place || isCommunityError(place)) return { error: place?.error ?? "Choose the community.", fieldErrors: { [place?.field ?? "community"]: place?.error ?? "Choose the community." } };
  if (countLinks(v.name) || countLinks(v.description) > 1) return { error: "Please leave links out of the name and description (use the website field).", fieldErrors: { description: "Too many links" } };
  if (v.startDate && v.endDate && v.endDate < v.startDate) return { error: "The end date is before the start date.", fieldErrors: { endDate: "Check the dates" } };
  const sched = scheduleFromForm(get("schedule"), (t) => sanitizePlain(t, 120));
  if (sched.error) return { error: sched.error, fieldErrors: { schedule: sched.error } };
  const photos = [...new Set(fd.getAll("photos").map(String).filter(Boolean))];
  if (photos.length > 4) return { error: "You can add up to 4 photos.", fieldErrors: { photos: "Too many" } };
  if (photos.length) {
    const known = await db.media.count({ where: { url: { in: photos }, deletedAt: null, mimeType: { startsWith: "image/" } } });
    if (known !== photos.length) return { error: "One of the photos couldn't be found. Please upload it again.", fieldErrors: { photos: "Upload again" } };
  }

  const name = sanitizePlain(v.name, 120);
  const community = sanitizePlain(place.community, 80);
  const address = sanitizePlain(v.address, 200);
  const pin = await geocodeAddress(address, community, place.state);
  const d = await db.lightDisplay.create({
    data: {
      slug: await uniqueLightSlug(name, community), name, category: v.category, community, outsideCounty: place.outsideCounty, state: place.state, address, latitude: pin?.lat ?? null, longitude: pin?.lng ?? null,
      description: sanitizePlain(v.description, 2000), photos, hours: sanitizePlain(v.hours, 120) || null, schedule: sched.schedule ?? Prisma.DbNull,
      startDate: v.startDate ? new Date(`${v.startDate}T12:00:00Z`) : null, endDate: v.endDate ? new Date(`${v.endDate}T12:00:00Z`) : null,
      admission: v.admission, admissionDetails: sanitizePlain(v.admissionDetails, 200) || null, radioFrequency: sanitizePlain(v.radioFrequency, 40) || null, website: v.website,
      status: "pending", season: settings.season, origin: "submission", submitterEmail: v.email, relationship: v.relationship,
      // What the submitter told us (an admin confirms before publishing). Nominations of someone else's display start unverified.
      permissionStatus: v.relationship === "nominating" ? "unverified" : v.relationship === "public_advertised" ? "publicly_advertised" : "confirmed",
      adminNotes: PRIVATE_HINT.test(`${v.name} ${v.description}`) ? "Check: the name or description may include a family name." : null,
    },
  });
  await audit(null, "lights.submitted", "LightDisplay", d.id, { name, category: v.category, relationship: v.relationship });
  const site = await getSettings();
  if (site.notifyAdminEmail) {
    await sendEmail(site.notifyAdminEmail, `New Christmas lights submission: ${name}`, `${name}\n${placeLabel({ community, outsideCounty: place.outsideCounty, state: place.state })}${place.outsideCounty ? " (outside Tuscarawas County)" : ""} · ${v.category}${v.relationship === "nominating" ? "\nNominated by someone else: confirm the owner's permission before publishing." : ""}\n\nReview it: ${absoluteUrl(`/admin/lights/displays/${d.id}/`)}`).catch(() => {});
  }
  revalidatePath("/admin/lights", "layout");
  return {
    ok: true,
    message: v.relationship === "nominating" && v.category === "residential"
      ? "Thanks for the nomination! Our team will review it. Because it's a private home, we'll only list it after confirming the owner is happy to be included."
      : "Thanks! Our team will review your display and add it to the map once it's approved.",
  };
}

const reportSchema = z.object({
  kind: z.enum(["correction", "removal", "other"]),
  message: z.string().trim().min(10, "Tell us what should change (at least a sentence).").max(2000),
  email: z.string().trim().toLowerCase().email("Enter a valid email or leave it empty.").max(200).or(z.literal("")),
  display: z.string().max(120).optional(),
});

/** Correction or removal request (no account). Contact details stay private. */
export async function requestLightChange(_: ActionState, fd: FormData): Promise<ActionState> {
  if (fd.get("website_url")) return { ok: true, message: "Thanks, we received your request." };
  const ip = await clientIp();
  if (!rateLimit(`lights-report:${ip}`, 10, 60 * 60_000).ok) return { error: "Too many requests. Please try again later." };
  const r = reportSchema.safeParse({ kind: fd.get("kind"), message: fd.get("message") ?? "", email: fd.get("email") ?? "", display: fd.get("display")?.toString() || undefined });
  if (!r.success) {
    const fieldErrors: Record<string, string> = {};
    for (const i of r.error.issues) fieldErrors[String(i.path[0])] ??= i.message;
    return { error: "Please fix the highlighted fields.", fieldErrors };
  }
  const display = r.data.display ? await db.lightDisplay.findUnique({ where: { slug: r.data.display }, select: { id: true, name: true } }) : null;
  const rep = await db.lightReport.create({ data: { displayId: display?.id ?? null, kind: r.data.kind, message: sanitizePlain(r.data.message, 2000), email: r.data.email || null } });
  await audit(null, "lights.change_requested", "LightReport", rep.id, { kind: rep.kind, displayId: display?.id ?? null });
  const site = await getSettings();
  if (site.notifyAdminEmail) await sendEmail(site.notifyAdminEmail, `Christmas lights ${r.data.kind} request${display ? `: ${display.name}` : ""}`, `${r.data.message}\n\nReview: ${absoluteUrl("/admin/lights/reports/")}`).catch(() => {});
  revalidatePath("/admin/lights", "layout");
  return { ok: true, message: r.data.kind === "removal" ? "Thanks. We'll review your removal request promptly." : "Thanks! We'll review the correction." };
}
