import "server-only";
import { db } from "@/lib/db";
import { sendEmail } from "@/lib/email";
import { getSettings } from "@/lib/settings";
import { absoluteUrl } from "@/lib/utils";
import { formatMoney } from "./shared";

/** Where admin notices go: the site's notification address, else ADMIN_EMAIL. */
export async function adminAddress() {
  const s = await getSettings();
  return s.notifyAdminEmail?.trim() || process.env.ADMIN_EMAIL?.trim() || null;
}

const strip = (s: string) => s.replace(/[\r\n]+/g, " ").slice(0, 150);

export async function sendInquiryConfirmation(to: string, contactName: string, resourceName: string) {
  const first = contactName.split(" ")[0] || "there";
  const text = `Hi ${first},

Thank you for your interest in sponsoring the ${resourceName} on T County Connect!

We received your inquiry and will reach out personally within a few business days to learn about your business and talk through sponsorship options. There's nothing to pay and nothing else you need to do right now.

T County Connect keeps community resources like this free for every resident, and sponsors like you make that possible.

Thank you for supporting Tuscarawas County,
T County Connect
${absoluteUrl("/")}`;
  return sendEmail(to, strip(`Thanks for your interest in sponsoring the ${resourceName}`), text);
}

export async function notifyNewInquiry(inquiryId: string) {
  const to = await adminAddress();
  if (!to) return { delivered: false };
  const q = await db.sponsorshipInquiry.findUniqueOrThrow({ where: { id: inquiryId }, include: { resource: { select: { name: true } }, level: { select: { name: true } } } });
  const text = `New sponsorship inquiry${q.resource ? ` for the ${q.resource.name}` : ""}

Business: ${q.businessName}
Contact: ${q.contactName}
Email: ${q.email}
Phone: ${q.phone ?? "—"}
Website / Facebook: ${q.website ?? "—"}
Level of interest: ${q.level?.name ?? "Not sure yet"}

${q.message ? `Message:\n${q.message}\n\n` : ""}Open it in the pipeline: ${absoluteUrl(`/admin/sponsorships/inquiries/${q.id}/`)}`;
  return sendEmail(to, strip(`New sponsorship inquiry: ${q.businessName}`), text);
}

export async function notifyExpiring(rows: { id: string; endsAt: Date | null; priceCents: number; sponsor: { name: string }; resource: { name: string }; level: { name: string } }[]) {
  const to = await adminAddress();
  if (!to || !rows.length) return { delivered: false };
  const lines = rows.map((r) => `• ${r.sponsor.name} — ${r.resource.name} (${r.level.name}), ends ${r.endsAt?.toISOString().slice(0, 10)}, ${formatMoney(r.priceCents)}\n  Renew: ${absoluteUrl(`/admin/sponsorships/agreements/${r.id}/`)}`);
  return sendEmail(to, `${rows.length} sponsorship${rows.length === 1 ? "" : "s"} ending soon`, `These sponsorships end within two weeks. Expired sponsors stop appearing automatically; renew any that are continuing.\n\n${lines.join("\n")}\n\nAll sponsorships: ${absoluteUrl("/admin/sponsorships/")}`);
}

export async function notifyFollowUps(rows: { id: string; businessName: string; followUpAt: Date | null; status: string }[]) {
  const to = await adminAddress();
  if (!to || !rows.length) return { delivered: false };
  return sendEmail(to, `Sponsorship follow-ups due (${rows.length})`, `Follow-ups due today:\n\n${rows.map((r) => `• ${r.businessName} (${r.status.replace("_", " ")}): ${absoluteUrl(`/admin/sponsorships/inquiries/${r.id}/`)}`).join("\n")}`);
}
