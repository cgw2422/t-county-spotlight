"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { sanitizePlain } from "@/lib/sanitize";
import type { ActionState } from "@/components/ui/form-message";
import { convertInquiry } from "@/lib/sponsorships/admin";
import { ensureSponsorshipSetup, renewAgreement, syncPaymentStatus } from "@/lib/sponsorships/server";
import {
  ACTIVITY_KINDS, AGREEMENT_STATUSES, BENEFIT_KINDS, BENEFIT_LABEL, DISPLAY_STYLES, INQUIRY_SOURCES, INQUIRY_STATUSES, INQUIRY_STATUS_LABEL,
  PAYMENT_METHODS, PAYMENT_STATUSES, TERM_TYPES, derivePaymentStatus, isOneOf, parseMoney, termEnd, CTA_PLACEMENTS, PRESENTING_PLACEMENTS, SUPPORTING_PLACEMENTS,
} from "@/lib/sponsorships/shared";

const B = "/admin/sponsorships";
const refresh = (publicPath?: string | null) => { revalidatePath(B, "layout"); if (publicPath) revalidatePath(publicPath); };
const txt = (fd: FormData, k: string, max = 200) => sanitizePlain(String(fd.get(k) ?? ""), max);
const line = (fd: FormData, k: string, max = 200) => txt(fd, k, max).replace(/[\r\n]+/g, " ").trim();
const url = (v: string) => { const t = v.trim(); if (!t) return null; if (t.startsWith("/") && !t.startsWith("//")) return t; const w = /^https?:\/\//i.test(t) ? t : `https://${t}`; try { const u = new URL(w); return /^https?:$/.test(u.protocol) && u.hostname.includes(".") ? u.toString() : null; } catch { return null; } };
const day = (v: FormDataEntryValue | null, end = false) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v ?? "")) ? new Date(`${v}T${end ? "23:59:59" : "00:00:00"}Z`) : null);
const mmdd = (v: FormDataEntryValue | null) => (/^\d{2}-\d{2}$/.test(String(v ?? "").trim()) ? String(v).trim() : null);
const id40 = (v: FormDataEntryValue | null) => (/^[a-z0-9]{6,40}$/i.test(String(v ?? "")) ? String(v) : null);

// ───────────── resources & levels ─────────────

export async function saveResourceAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireAdmin();
  const key = String(fd.get("key") ?? "");
  const r = await db.sponsorshipResource.findUnique({ where: { key } });
  if (!r) return { error: "Resource not found." };
  const periodType = fd.get("periodType") === "seasonal" ? "seasonal" : "year_round";
  const path = String(fd.get("path") ?? "").trim();
  await db.sponsorshipResource.update({
    where: { key }, data: {
      name: line(fd, "name", 120) || r.name, enabled: fd.get("enabled") === "on", inquiriesEnabled: fd.get("inquiriesEnabled") === "on",
      ctaHeadline: line(fd, "ctaHeadline", 120) || null, ctaDescription: txt(fd, "ctaDescription", 400) || null, ctaButton: line(fd, "ctaButton", 40) || null,
      periodType, seasonStart: mmdd(fd.get("seasonStart")), seasonEnd: mmdd(fd.get("seasonEnd")), theme: fd.get("theme") === "dark" ? "dark" : "light",
      path: path ? (path.startsWith("/") ? path : `/${path}`).slice(0, 120) : null, sortOrder: Number(fd.get("sortOrder") ?? 0) || 0,
      ...(isOneOf(PRESENTING_PLACEMENTS, fd.get("presentingPlacement")) ? { presentingPlacement: String(fd.get("presentingPlacement")) } : {}),
      ...(isOneOf(SUPPORTING_PLACEMENTS, fd.get("supportingPlacement")) ? { supportingPlacement: String(fd.get("supportingPlacement")) } : {}),
      ...(isOneOf(CTA_PLACEMENTS, fd.get("ctaPlacement")) ? { ctaPlacement: String(fd.get("ctaPlacement")) } : {}),
    },
  });
  await audit(user.id, "sponsorship.resource_updated", "SponsorshipResource", r.id, { key, enabled: fd.get("enabled") === "on" });
  refresh(r.path);
  return { ok: true, message: "Saved." };
}

export async function createResourceAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireAdmin();
  await ensureSponsorshipSetup();
  const name = line(fd, "name", 120);
  const key = String(fd.get("key") ?? "").trim().toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);
  if (!name || key.length < 2) return { error: "Enter a name and a short key (letters, numbers and dashes)." };
  try {
    const r = await db.sponsorshipResource.create({
      data: { key, name, enabled: false, ctaHeadline: `Sponsor the ${name}`, ctaButton: "Become a Sponsor", levels: { create: [
        { name: "Presenting Sponsor", displayStyle: "presenting", publicLabel: "Proudly Presented By", maxSponsors: 1, showDescription: true, sortOrder: 0 },
        { name: "Supporting Sponsor", displayStyle: "supporting", publicLabel: "Community Sponsors", maxSponsors: 8, sortOrder: 1 },
      ] } },
    });
    await audit(user.id, "sponsorship.resource_created", "SponsorshipResource", r.id, { key });
  } catch (e) { if ((e as { code?: string }).code === "P2002") return { error: "That key is already used." }; throw e; }
  refresh();
  redirect(`${B}/resources/${key}/`);
}

export async function saveLevelAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireAdmin();
  const id = id40(fd.get("id"));
  const resourceId = id40(fd.get("resourceId"));
  const name = line(fd, "name", 80);
  const style = String(fd.get("displayStyle") ?? "supporting");
  const max = Number(fd.get("maxSponsors"));
  const price = parseMoney(fd.get("price"));
  if (!name) return { error: "Enter the level name." };
  if (!isOneOf(DISPLAY_STYLES, style)) return { error: "Choose how it's displayed." };
  if (!Number.isInteger(max) || max < 0 || max > 100) return { error: "Maximum sponsors must be 0–100." };
  if (Number.isNaN(price)) return { error: "Enter the price like 500 or 1250.00." };
  const data = { name, displayStyle: style, publicLabel: line(fd, "publicLabel", 80) || null, maxSponsors: max, priceCents: price, pricingNote: txt(fd, "pricingNote", 300) || null, showDescription: fd.get("showDescription") === "on", active: fd.get("active") === "on", sortOrder: Number(fd.get("sortOrder") ?? 0) || 0 };
  if (id) await db.sponsorshipLevel.update({ where: { id }, data });
  else if (resourceId) await db.sponsorshipLevel.create({ data: { ...data, resourceId } });
  else return { error: "Missing resource." };
  await audit(user.id, id ? "sponsorship.level_updated" : "sponsorship.level_created", "SponsorshipLevel", id ?? resourceId ?? undefined, { name, max });
  refresh();
  return { ok: true, message: "Level saved." };
}

export async function deleteLevelAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireAdmin();
  const id = id40(fd.get("id"));
  if (!id) return { error: "Level not found." };
  const used = await db.sponsorshipAgreement.count({ where: { levelId: id } });
  if (used) return { error: "This level has sponsorship agreements (including history), so it can't be deleted. Turn it off instead." };
  await db.sponsorshipLevel.delete({ where: { id } });
  await audit(user.id, "sponsorship.level_deleted", "SponsorshipLevel", id, {});
  refresh();
  return { ok: true, message: "Level deleted." };
}

// ───────────── sponsors ─────────────

export async function saveSponsorAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireAdmin();
  const id = id40(fd.get("id"));
  const name = line(fd, "name", 150);
  if (!name) return { error: "Enter the business name." };
  const email = String(fd.get("contactEmail") ?? "").trim().toLowerCase();
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: "The contact email doesn't look right." };
  const link = String(fd.get("linkUrl") ?? "");
  const linkUrl = url(link);
  if (link.trim() && !linkUrl) return { error: "Check the website or Facebook link." };
  const businessId = id40(fd.get("business"));
  if (businessId && !(await db.business.findUnique({ where: { id: businessId }, select: { id: true } }))) return { error: "That business listing wasn't found." };
  const logo = String(fd.get("logoUrl") ?? "");
  const data = {
    name, businessId, logoUrl: logo ? url(logo) : null, logoAlt: line(fd, "logoAlt", 150) || `${name} logo`, description: txt(fd, "description", 300) || null, linkUrl,
    contactName: line(fd, "contactName", 120) || null, contactEmail: email || null, contactPhone: line(fd, "contactPhone", 30) || null, internalNotes: txt(fd, "internalNotes", 4000) || null,
    archived: fd.get("archived") === "on",
  };
  if (id) {
    await db.sponsor.update({ where: { id }, data });
    await audit(user.id, "sponsorship.sponsor_updated", "Sponsor", id, { name });
    refresh();
    return { ok: true, message: "Sponsor saved." };
  }
  const s = await db.sponsor.create({ data });
  await audit(user.id, "sponsorship.sponsor_created", "Sponsor", s.id, { name });
  refresh();
  redirect(`${B}/sponsors/${s.id}/?created=1`);
}

// ───────────── agreements ─────────────

export async function saveAgreementAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireAdmin();
  const id = id40(fd.get("id"));
  const sponsorId = id40(fd.get("sponsorId"));
  const levelId = id40(fd.get("levelId"));
  const status = String(fd.get("status") ?? "active");
  const term = String(fd.get("termType") ?? "custom");
  const price = parseMoney(fd.get("price"));
  const pay = String(fd.get("paymentStatus") ?? "");
  const method = String(fd.get("paymentMethod") ?? "");
  if (!sponsorId || !levelId) return { error: "Choose the sponsor and the sponsorship level." };
  if (!isOneOf(AGREEMENT_STATUSES, status) || !isOneOf(TERM_TYPES, term)) return { error: "Choose a status and term." };
  if (Number.isNaN(price)) return { error: "Enter the agreed price like 500 or 1250.00." };
  const level = await db.sponsorshipLevel.findUnique({ where: { id: levelId }, include: { resource: true } });
  if (!level) return { error: "Level not found." };
  const startsAt = day(fd.get("startsAt")) ?? new Date();
  let endsAt = day(fd.get("endsAt"), true);
  if (!endsAt && term !== "custom") endsAt = termEnd(term, startsAt, level.resource.seasonEnd);
  if (endsAt && endsAt <= startsAt) return { error: "The end date must be after the start date." };
  const linkOverride = String(fd.get("linkOverride") ?? "").trim() ? url(String(fd.get("linkOverride"))) : null;
  const priceCents = price ?? 0;
  const data = {
    sponsorId, resourceId: level.resourceId, levelId, status, termType: term, startsAt, endsAt, seasonYear: Number(fd.get("seasonYear")) || null,
    displayOrder: Number(fd.get("displayOrder") ?? 0) || 0, descriptionOverride: txt(fd, "descriptionOverride", 300) || null, linkOverride,
    priceCents, paymentMethod: isOneOf(PAYMENT_METHODS, method) ? method : null, notes: txt(fd, "notes", 4000) || null,
  };
  // Over the level's limit? Allowed (admin decision) but reported.
  const holding = await db.sponsorshipAgreement.count({ where: { levelId, status: "active", OR: [{ endsAt: null }, { endsAt: { gt: new Date() } }], ...(id ? { NOT: { id } } : {}) } });
  const over = status === "active" && holding >= level.maxSponsors ? ` Note: this level now has more agreements (${holding + 1}) than its limit of ${level.maxSponsors}; only the first ${level.maxSponsors} by display order are shown.` : "";
  let agreementId = id;
  if (id) {
    const prev = await db.sponsorshipAgreement.findUnique({ where: { id }, select: { paymentStatus: true, priceCents: true } });
    if (!prev) return { error: "Agreement not found." };
    // "No charge" / "Refunded" are set by hand; everything else follows the payments. A price added to a
    // no-charge agreement (e.g. one converted before the price was agreed) makes it billable again.
    const becameBillable = prev.priceCents === 0 && priceCents > 0 && prev.paymentStatus === "waived";
    const manual = !becameBillable && isOneOf(PAYMENT_STATUSES, pay) && (pay === "waived" || pay === "refunded") ? pay : "unpaid";
    await db.sponsorshipAgreement.update({ where: { id }, data: { ...data, paymentStatus: manual, ...(endsAt && endsAt > new Date() ? { expiryNotifiedAt: null } : {}) } });
  } else {
    const a = await db.sponsorshipAgreement.create({ data: { ...data, paymentStatus: derivePaymentStatus(priceCents, 0, isOneOf(PAYMENT_STATUSES, pay) ? pay : "unpaid") } });
    agreementId = a.id;
  }
  await syncPaymentStatus(agreementId!);
  await audit(user.id, id ? "sponsorship.agreement_updated" : "sponsorship.agreement_created", "SponsorshipAgreement", agreementId!, { status, priceCents });
  refresh(level.resource.path);
  if (!id) redirect(`${B}/agreements/${agreementId}/?created=1`);
  return { ok: true, message: `Agreement saved.${over}` };
}

export async function setAgreementStatusAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireAdmin();
  const id = id40(fd.get("id"));
  const status = String(fd.get("status") ?? "");
  if (!id || !isOneOf(AGREEMENT_STATUSES, status)) return { error: "Choose a status." };
  const a = await db.sponsorshipAgreement.update({ where: { id }, data: { status }, include: { resource: { select: { path: true } } } });
  await audit(user.id, `sponsorship.agreement_${status}`, "SponsorshipAgreement", id, {});
  refresh(a.resource.path);
  return { ok: true, message: `Marked ${status}.` };
}

export async function renewAgreementAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireAdmin();
  const id = id40(fd.get("id"));
  if (!id) return { error: "Agreement not found." };
  const next = await renewAgreement(id);
  await audit(user.id, "sponsorship.agreement_renewed", "SponsorshipAgreement", next.id, { from: id });
  refresh();
  redirect(`${B}/agreements/${next.id}/?renewed=1`);
}

export async function addPaymentAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireAdmin();
  const agreementId = id40(fd.get("agreementId"));
  const amount = parseMoney(fd.get("amount"));
  const method = String(fd.get("method") ?? "");
  if (!agreementId) return { error: "Agreement not found." };
  if (!amount || Number.isNaN(amount) || amount <= 0) return { error: "Enter the amount paid." };
  if (!isOneOf(PAYMENT_METHODS, method)) return { error: "Choose the payment method." };
  await db.sponsorshipPayment.create({ data: { agreementId, amountCents: amount, method, paidAt: day(fd.get("paidAt")) ?? new Date(), reference: line(fd, "reference", 120) || null, note: txt(fd, "note", 500) || null, createdById: user.id } });
  await db.sponsorshipAgreement.update({ where: { id: agreementId }, data: { paymentMethod: method } });
  const s = await syncPaymentStatus(agreementId);
  await audit(user.id, "sponsorship.payment_recorded", "SponsorshipAgreement", agreementId, { amount, method });
  refresh();
  return { ok: true, message: `Payment recorded. Status: ${s.status}.` };
}

export async function deletePaymentAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireAdmin();
  const id = id40(fd.get("id"));
  const p = id ? await db.sponsorshipPayment.findUnique({ where: { id } }) : null;
  if (!p) return { error: "Payment not found." };
  await db.sponsorshipPayment.delete({ where: { id: p.id } });
  await syncPaymentStatus(p.agreementId);
  await audit(user.id, "sponsorship.payment_deleted", "SponsorshipAgreement", p.agreementId, { amount: p.amountCents });
  refresh();
  return { ok: true, message: "Payment removed." };
}

export async function saveBenefitAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireAdmin();
  const id = id40(fd.get("id"));
  const agreementId = id40(fd.get("agreementId"));
  const kind = String(fd.get("kind") ?? "custom");
  const promised = Number(fd.get("promised")), completed = Number(fd.get("completed") ?? 0);
  if (!isOneOf(BENEFIT_KINDS, kind)) return { error: "Choose the benefit type." };
  if (!Number.isInteger(promised) || promised < 0 || promised > 1000 || !Number.isInteger(completed) || completed < 0 || completed > 1000) return { error: "Enter whole numbers for promised and completed." };
  const data = { kind, label: line(fd, "label", 150) || BENEFIT_LABEL[kind], promised, completed, dueDate: day(fd.get("dueDate")), notes: txt(fd, "notes", 1000) || null };
  if (id) await db.sponsorshipBenefit.update({ where: { id }, data });
  else if (agreementId) await db.sponsorshipBenefit.create({ data: { ...data, agreementId } });
  else return { error: "Agreement not found." };
  await audit(user.id, "sponsorship.benefit_saved", "SponsorshipBenefit", id ?? agreementId ?? undefined, { kind, promised, completed });
  refresh();
  return { ok: true, message: "Benefit saved." };
}

export async function stepBenefitAction(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const id = id40(fd.get("id"));
  const delta = fd.get("delta") === "-1" ? -1 : 1;
  const b = id ? await db.sponsorshipBenefit.findUnique({ where: { id } }) : null;
  if (!b) return { error: "Benefit not found." };
  await db.sponsorshipBenefit.update({ where: { id: b.id }, data: { completed: Math.max(0, Math.min(b.promised, b.completed + delta)) } });
  refresh();
  return { ok: true, message: delta > 0 ? "Marked one more as done." : "Updated." };
}

export async function deleteBenefitAction(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const id = id40(fd.get("id"));
  if (id) await db.sponsorshipBenefit.delete({ where: { id } }).catch(() => null);
  refresh();
  return { ok: true, message: "Benefit removed." };
}

// ───────────── inquiries (pipeline) ─────────────

export async function createLeadAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireAdmin();
  const businessName = line(fd, "businessName", 150), contactName = line(fd, "contactName", 120);
  const email = String(fd.get("email") ?? "").trim().toLowerCase();
  const source = String(fd.get("source") ?? "phone");
  if (!businessName) return { error: "Enter the business name." };
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: "The email doesn't look right." };
  const resourceId = id40(fd.get("resourceId"));
  const levelId = id40(fd.get("levelId"));
  const q = await db.sponsorshipInquiry.create({
    data: {
      businessName, contactName: contactName || "—", email, phone: line(fd, "phone", 30) || null, website: url(String(fd.get("website") ?? "")),
      message: txt(fd, "message", 2000) || null, resourceId, levelId: levelId && resourceId ? levelId : null, source: isOneOf(INQUIRY_SOURCES, source) ? source : "other",
      followUpAt: day(fd.get("followUpAt")), activities: { create: { kind: "note", body: `Lead added by hand (${source.replace("_", " ")}).`, createdById: user.id } },
    },
  });
  await audit(user.id, "sponsorship.lead_created", "SponsorshipInquiry", q.id, { source });
  refresh();
  redirect(`${B}/inquiries/${q.id}/`);
}

export async function updateInquiryAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireAdmin();
  const id = id40(fd.get("id"));
  const status = String(fd.get("status") ?? "");
  const q = id ? await db.sponsorshipInquiry.findUnique({ where: { id } }) : null;
  if (!q) return { error: "Inquiry not found." };
  if (!isOneOf(INQUIRY_STATUSES, status)) return { error: "Choose a status." };
  const resourceId = id40(fd.get("resourceId"));
  await db.sponsorshipInquiry.update({
    where: { id: q.id }, data: {
      status, followUpAt: day(fd.get("followUpAt")), notes: txt(fd, "notes", 4000) || null, resourceId: resourceId ?? q.resourceId,
      levelId: fd.has("levelId") ? id40(fd.get("levelId")) : q.levelId,
      ...(status !== q.status ? { activities: { create: { kind: "status", body: `Status: ${INQUIRY_STATUS_LABEL[q.status as keyof typeof INQUIRY_STATUS_LABEL] ?? q.status} → ${INQUIRY_STATUS_LABEL[status]}`, createdById: user.id } } } : {}),
    },
  });
  await audit(user.id, "sponsorship.inquiry_updated", "SponsorshipInquiry", q.id, { status });
  refresh();
  return { ok: true, message: "Saved." };
}

export async function addActivityAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireAdmin();
  const id = id40(fd.get("inquiryId"));
  const kind = String(fd.get("kind") ?? "note");
  const body = txt(fd, "body", 4000);
  if (!id || !body) return { error: "Write what happened." };
  if (!isOneOf(ACTIVITY_KINDS, kind)) return { error: "Choose the type." };
  await db.sponsorshipInquiryActivity.create({ data: { inquiryId: id, kind, body, createdById: user.id } });
  const follow = day(fd.get("followUpAt"));
  if (follow) await db.sponsorshipInquiry.update({ where: { id }, data: { followUpAt: follow } });
  refresh();
  return { ok: true, message: "Added to the history." };
}

export async function convertInquiryAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireAdmin();
  const id = id40(fd.get("id"));
  if (!id) return { error: "Inquiry not found." };
  let r;
  try { r = await convertInquiry(id, user.id); } catch (e) { return { error: (e as Error).message }; }
  await audit(user.id, "sponsorship.inquiry_converted", "SponsorshipInquiry", id, r);
  refresh();
  redirect(`${B}/agreements/${r.agreementId}/?converted=1`);
}
