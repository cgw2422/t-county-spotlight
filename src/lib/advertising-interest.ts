import "server-only";
import { db } from "./db";
import { audit } from "./audit";
import { csvCell } from "./gives/csv";

/**
 * Advertising & sponsorship interest: an optional, business-level opt-in that builds a list of advertising and
 * sponsorship leads as businesses join. It is only a contact preference: it never changes membership, profile
 * visibility, placement or features. Off for every business until someone explicitly opts in.
 */
export { ADVERTISING_INTEREST_LABEL, ADVERTISING_INTEREST_HELP } from "./advertising-interest-shared";

/** Sets the preference for a business (no-op when unchanged) and records when and by whom. */
export async function setAdvertisingInterest(businessId: string, interested: boolean, by: { userId: string | null; source: "dashboard" | "application" | "claim" | "admin" }) {
  const b = await db.business.findUnique({ where: { id: businessId }, select: { advertisingInterest: true } });
  if (!b || b.advertisingInterest === interested) return false;
  await db.business.update({ where: { id: businessId }, data: { advertisingInterest: interested, advertisingInterestUpdatedAt: new Date(), advertisingInterestUpdatedById: by.userId } });
  await audit(by.userId, interested ? "business.advertising_interest_on" : "business.advertising_interest_off", "Business", businessId, { source: by.source });
  return true;
}

export type AdvertisingLead = { name: string; contactName: string; email: string; phone: string; categories: string; city: string; since: Date | null };

/**
 * Interested businesses (not deleted) with the best contact details available: the listing's owner first, then
 * the business's own email/phone, then its approved application.
 */
export async function getAdvertisingLeads(): Promise<AdvertisingLead[]> {
  const rows = await db.business.findMany({
    where: { advertisingInterest: true, deletedAt: null },
    orderBy: { name: "asc" },
    select: {
      id: true, name: true, email: true, phone: true, city: true, advertisingInterestUpdatedAt: true,
      categories: { select: { name: true }, orderBy: { name: "asc" } },
      owners: { where: { role: "OWNER" }, orderBy: { createdAt: "asc" }, take: 1, select: { user: { select: { name: true, firstName: true, lastName: true, email: true } } } },
      applications: { where: { status: "APPROVED" }, orderBy: { createdAt: "desc" }, take: 1, select: { contactName: true, email: true, phone: true } },
    },
  });
  return rows.map((b) => {
    const u = b.owners[0]?.user;
    const app = b.applications[0];
    const ownerName = u ? (u.name || [u.firstName, u.lastName].filter(Boolean).join(" ")) : "";
    return {
      name: b.name,
      contactName: ownerName || app?.contactName || "",
      email: u?.email || b.email || app?.email || "",
      phone: b.phone || app?.phone || "",
      categories: b.categories.map((c) => c.name).join("; "),
      city: b.city ?? "",
      since: b.advertisingInterestUpdatedAt,
    };
  });
}

export function advertisingLeadsCsv(rows: AdvertisingLead[]) {
  const head = ["Business name", "Contact name", "Email", "Phone", "Business category", "City", "Interested since"];
  const lines = rows.map((r) => [r.name, r.contactName, r.email, r.phone, r.categories, r.city, r.since ? r.since.toISOString().slice(0, 10) : ""].map(csvCell).join(","));
  return "﻿" + [head.map(csvCell).join(","), ...lines].join("\r\n") + "\r\n";
}
