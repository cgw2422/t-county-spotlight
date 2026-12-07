import "server-only";
import type { OrgStatus, Prisma, PublishStatus } from "@/generated/prisma/client";
import { db } from "./db";
import { audit } from "./audit";
import { businessHref } from "./links";
import { orgHref, readOrgPhotos } from "./gives/constants";
export { readOrgPhotos };
import { orgSlug, uniqueSlug } from "./gives/queries";
import { slugify } from "./utils";

/**
 * Listing type changes (Admin → "Change listing type"): business ⇄ church ⇄ nonprofit, plus a pending business
 * application turned into a church/nonprofit registration.
 *
 * - Church ⇄ nonprofit: the same Organization record; only `kind` changes (its pages redirect to the new URL).
 * - Business ⇄ church/nonprofit: businesses and organizations are different tables, so the conversion runs in one
 *   transaction (all or nothing): the new listing gets every shared field, the original creation date, the owners
 *   (same accounts and access), events, saves, Community Pulse links, photos and the claimed/approval state; old
 *   URLs redirect permanently. The original record is archived (deletedAt + a link to the new one), never deleted,
 *   with anything that only fits its type (business specials, menus, recommendations, church needs…). Converting
 *   back reuses that archived record, so nothing is duplicated and nothing is lost.
 * - The owner does nothing: no new account, no reclaiming, no resubmitting.
 */

export type ListingType = "BUSINESS" | "CHURCH" | "NONPROFIT";
export const LISTING_TYPES: ListingType[] = ["BUSINESS", "CHURCH", "NONPROFIT"];
export const LISTING_TYPE_LABEL: Record<ListingType | "COMMUNITY_GROUP" | "APPLICATION", string> = {
  BUSINESS: "Business", CHURCH: "Church", NONPROFIT: "Nonprofit Organization", COMMUNITY_GROUP: "Community group", APPLICATION: "Business application",
};
export type ListingRef = { kind: "business" | "organization" | "application"; id: string };

export type ConversionOption = { to: ListingType; blockers: string[]; changes: string[]; keeps: string[] };
export type ConversionPreview = { name: string; current: ListingType | "COMMUNITY_GROUP" | "APPLICATION"; options: ConversionOption[] };
export type ConversionResult = { ok: true; type: ListingType; id: string; href: string; adminHref: string; message: string } | { ok: false; error: string };

class Refused extends Error {}

const PAID_STATES = ["ACTIVE", "TRIALING", "PAST_DUE", "UNPAID"] as const;
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const sameName = (name: string, city: string | null) => ({ name: { equals: name.trim(), mode: "insensitive" as const }, ...(city ? { city: { equals: city.trim(), mode: "insensitive" as const } } : {}) });

// ───────────── status mapping (approval state is carried over) ─────────────

export function businessToOrgStatus(s: PublishStatus): { status: OrgStatus; isPublished: boolean } {
  switch (s) {
    case "PUBLISHED": return { status: "APPROVED", isPublished: true };
    case "DRAFT": return { status: "APPROVED", isPublished: false };
    case "PENDING": return { status: "PENDING", isPublished: true };
    case "SUSPENDED": return { status: "SUSPENDED", isPublished: true };
    case "ARCHIVED": return { status: "ARCHIVED", isPublished: true };
  }
}
export function orgToBusinessStatus(s: OrgStatus, isPublished: boolean): PublishStatus {
  switch (s) {
    case "APPROVED": return isPublished ? "PUBLISHED" : "DRAFT";
    case "PENDING": return "PENDING";
    case "REJECTED": return "DRAFT";
    case "SUSPENDED": return "SUSPENDED";
    case "ARCHIVED": return "ARCHIVED";
  }
}

// ───────────── preview (what the confirmation window explains) ─────────────

async function businessFacts(id: string) {
  const now = new Date();
  const b = await db.business.findUnique({
    where: { id },
    select: {
      id: true, name: true, city: true, slug: true, deletedAt: true, convertedToOrganizationId: true,
      _count: { select: { owners: true, events: true, photos: true, categories: true, recommendations: true, followers: true, articles: true, offeringSections: true, foodTruckStops: true } },
    },
  });
  if (!b) return null;
  const [subs, placements, pendingClaims, specials, jobs, restoreOrg] = await Promise.all([
    db.subscription.findMany({ where: { businessId: id, status: { in: [...PAID_STATES] }, OR: [{ currentPeriodEnd: null }, { currentPeriodEnd: { gte: now } }] }, select: { source: true, status: true, plan: { select: { name: true } } } }),
    db.placement.count({ where: { businessId: id, OR: [{ endsAt: null }, { endsAt: { gte: now } }] } }),
    db.businessApplication.count({ where: { businessId: id, status: "PENDING" } }),
    db.promotion.count({ where: { businessId: id, deletedAt: null, OR: [{ endsAt: null }, { endsAt: { gte: now } }] } }),
    db.job.count({ where: { businessId: id, status: "PUBLISHED" } }),
    db.organization.findFirst({ where: { convertedToBusinessId: id }, select: { id: true } }),
  ]);
  return { b, subs, placements, pendingClaims, specials, jobs, restoreOrg };
}

async function orgFacts(id: string) {
  const o = await db.organization.findUnique({
    where: { id },
    select: {
      id: true, name: true, city: true, kind: true, slug: true, deletedAt: true, convertedToBusinessId: true, photos: true,
      _count: { select: { members: true, events: true, needs: true, opportunities: true, updates: true } },
    },
  });
  if (!o) return null;
  const [pendingClaims, restoreBiz] = await Promise.all([
    db.organizationClaim.count({ where: { organizationId: id, status: "PENDING" } }),
    db.business.findFirst({ where: { convertedToOrganizationId: id }, select: { id: true } }),
  ]);
  return { o, pendingClaims, restoreBiz };
}

export async function conversionPreview(ref: ListingRef): Promise<ConversionPreview | null> {
  if (ref.kind === "business") {
    const f = await businessFacts(ref.id);
    if (!f) return null;
    const { b, subs, placements, pendingClaims, specials, jobs, restoreOrg } = f;
    // Another live church/nonprofit with the same name in the same town (not this listing's own archived record).
    const existing = await db.organization.findFirst({ where: { deletedAt: null, ...sameName(b.name, b.city), ...(restoreOrg ? { NOT: { id: restoreOrg.id } } : {}) }, select: { name: true, kind: true } });
    const dupMsg = existing && `“${existing.name}” is already listed as a ${LISTING_TYPE_LABEL[existing.kind === "CHURCH" ? "CHURCH" : "NONPROFIT"].toLowerCase()}. Merge them by hand instead of creating a duplicate.`;
    const blockersBase: string[] = [];
    if (b.deletedAt) blockersBase.push(b.convertedToOrganizationId ? "This listing was already converted. Open the current listing to change its type." : "This listing is deleted. Restore it first.");
    for (const s of subs) blockersBase.push(s.source === "manual"
      ? `It has an active complimentary ${s.plan.name} membership. End it under Subscriptions first (nothing is changed automatically).`
      : `It has an active paid ${s.plan.name} membership (${s.status.toLowerCase()}). Cancel it or let it end first; billing is never changed automatically.`);
    if (placements) blockersBase.push(`It has ${plural(placements, "active paid placement")}. End ${placements === 1 ? "it" : "them"} first.`);
    if (pendingClaims) blockersBase.push(`${plural(pendingClaims, "claim request is", "claim requests are")} waiting for review. Approve or reject ${pendingClaims === 1 ? "it" : "them"} first so the right people keep access.`);
    const keeps = [
      b._count.categories && "business categories", specials && plural(specials, "special"), b._count.offeringSections && "services & menus",
      jobs && plural(jobs, "job posting"), b._count.recommendations && plural(b._count.recommendations, "member recommendation"),
      b._count.followers && plural(b._count.followers, "follower"), b._count.articles && "Business Spotlight links", b._count.foodTruckStops && "food truck schedule",
      "hours, Google reviews link and membership history",
    ].filter(Boolean) as string[];
    const options: ConversionOption[] = [];
    for (const to of ["CHURCH", "NONPROFIT"] as const) {
      options.push({
        to,
        blockers: [...blockersBase, ...(dupMsg ? [dupMsg] : [])],
        changes: [
          `Becomes a ${LISTING_TYPE_LABEL[to].toLowerCase()} listing at ${to === "CHURCH" ? "/churches/" : "/organizations/"}… (the old business address redirects permanently).`,
          "Leaves the business directory and appears in the " + (to === "CHURCH" ? "church" : "nonprofit") + " directory, search, community pages and T County Gives.",
          `Keeps the name, description, logo, cover${b._count.photos ? `, ${plural(b._count.photos, "gallery photo")}` : ""}, address, phone, email, website, social links, approval state and creation date.`,
          b._count.owners ? `The ${plural(b._count.owners, "owner/manager", "owners/managers")} keep access with the same account (no reclaiming); their dashboard becomes the organization dashboard.` : "No owner yet: it stays unclaimed and can be claimed as an organization.",
          b._count.events ? `${plural(b._count.events, "event")} move with it.` : "",
          "Always free: business membership limits and upgrade prompts no longer apply.",
        ].filter(Boolean),
        keeps: keeps.length ? [`Kept with the archived business record (restored if it's converted back): ${keeps.join(", ")}.`] : [],
      });
    }
    return { name: b.name, current: "BUSINESS", options };
  }

  if (ref.kind === "organization") {
    const f = await orgFacts(ref.id);
    if (!f) return null;
    const { o, pendingClaims, restoreBiz } = f;
    const current = o.kind === "CHURCH" ? "CHURCH" : o.kind === "NONPROFIT" ? "NONPROFIT" : "COMMUNITY_GROUP";
    const gone = o.deletedAt ? [o.convertedToBusinessId ? "This listing was already converted. Open the current listing to change its type." : "This listing is deleted. Restore it first."] : [];
    const options: ConversionOption[] = [];
    for (const to of ["CHURCH", "NONPROFIT"] as const) {
      if (to === current) continue;
      options.push({
        to, blockers: gone,
        changes: [
          `Same listing, now a ${LISTING_TYPE_LABEL[to].toLowerCase()}: its page moves to ${to === "CHURCH" ? "/churches/" : "/organizations/"}${o.slug}/ and the old address redirects.`,
          `Appears in the ${to === "CHURCH" ? "church" : "nonprofit"} directory and filters instead. Everything else (team, events, needs, volunteer opportunities, updates) stays as it is.`,
        ],
        keeps: [],
      });
    }
    const photos = readOrgPhotos(o.photos).length;
    const dupBiz = await db.business.findFirst({ where: { deletedAt: null, ...sameName(o.name, o.city), ...(restoreBiz ? { NOT: { id: restoreBiz.id } } : {}) }, select: { name: true } });
    const keeps = [o._count.needs && plural(o._count.needs, "community need"), o._count.opportunities && plural(o._count.opportunities, "volunteer opportunity", "volunteer opportunities"), o._count.updates && plural(o._count.updates, "update"), "mission, donation links, service times, denomination, ministries and verification details"].filter(Boolean) as string[];
    options.push({
      to: "BUSINESS",
      blockers: [...gone,
        ...(pendingClaims ? [`${plural(pendingClaims, "claim request is", "claim requests are")} waiting for review. Approve or reject ${pendingClaims === 1 ? "it" : "them"} first.`] : []),
        ...(dupBiz ? [`“${dupBiz.name}” is already listed as a business. Merge them by hand instead of creating a duplicate.`] : [])],
      changes: [
        "Becomes a business listing at /business/… (the old address redirects permanently).",
        "Appears in the business directory, search and community pages instead.",
        `Keeps the name, description, logo, cover${photos ? `, ${plural(photos, "photo")}` : ""}, address, phone, email, website, social links, approval state and creation date.`,
        o._count.members ? `The ${plural(o._count.members, "team member")} keep access with the same account; owners stay owners, others become managers.` : "No team yet: it stays unclaimed.",
        o._count.events ? `${plural(o._count.events, "event")} move with it.` : "",
        "Starts on the free business membership (no charge; they can upgrade later).",
      ].filter(Boolean),
      keeps: keeps.length ? [`Kept with the archived ${current === "CHURCH" ? "church" : "organization"} record (restored if it's converted back): ${keeps.join(", ")}.`] : [],
    });
    return { name: o.name, current, options };
  }

  const app = await db.businessApplication.findUnique({ where: { id: ref.id } });
  if (!app) return null;
  const claimOf = app.businessId && app.data && typeof app.data === "object" && !Array.isArray(app.data) && (app.data as Record<string, unknown>).claim;
  const base = app.status !== "PENDING" ? ["This application was already reviewed."] : claimOf ? ["This application claims an existing business listing. Change the type of that listing instead, then approve the claim."] : [];
  const options: ConversionOption[] = [];
  for (const to of ["CHURCH", "NONPROFIT"] as const) {
    const dup = await db.organization.findFirst({ where: { deletedAt: null, ...sameName(app.businessName, app.city) }, select: { name: true } });
    options.push({
      to, blockers: [...base, ...(dup ? [`“${dup.name}” is already listed. Ask the applicant to claim it instead of creating a duplicate.`] : [])],
      changes: [
        `Creates a ${LISTING_TYPE_LABEL[to].toLowerCase()} registration from this application (name, contact details, address, website and description), awaiting your approval in Organizations.`,
        app.userId ? "The applicant becomes its owner with the same account; they don't need to register again." : "No account is linked to this application, so the listing starts unclaimed.",
        "This business application is closed as converted (no business listing is created).",
      ],
      keeps: [],
    });
  }
  return { name: app.businessName, current: "APPLICATION", options };
}

// ───────────── conversion ─────────────

type Tx = Prisma.TransactionClient;

async function addRedirect(tx: Tx, from: string | null | undefined, to: string) {
  if (!from || from === to) return;
  await tx.redirect.deleteMany({ where: { fromPath: to } }); // a stale redirect away from the new address would loop
  await tx.redirect.updateMany({ where: { toPath: from }, data: { toPath: to } }); // keep older redirects one hop
  await tx.redirect.upsert({ where: { fromPath: from }, create: { fromPath: from, toPath: to, statusCode: 301, source: "conversion" }, update: { toPath: to, statusCode: 301, source: "conversion" } });
}

async function moveSaves(tx: Tx, fromType: "BUSINESS" | "ORGANIZATION", fromId: string, toType: "BUSINESS" | "ORGANIZATION", toId: string) {
  const rows = await tx.savedItem.findMany({ where: { type: fromType, targetId: fromId }, select: { id: true, userId: true } });
  for (const r of rows) {
    const dupe = await tx.savedItem.findUnique({ where: { userId_type_targetId: { userId: r.userId, type: toType, targetId: toId } }, select: { id: true } });
    if (dupe) await tx.savedItem.delete({ where: { id: r.id } });
    else await tx.savedItem.update({ where: { id: r.id }, data: { type: toType, targetId: toId } });
  }
  return rows.length;
}

async function businessToOrg(id: string, kind: "CHURCH" | "NONPROFIT", adminId: string): Promise<ConversionResult> {
  const preview = await conversionPreview({ kind: "business", id });
  const opt = preview?.options.find((o) => o.to === kind);
  if (!preview || !opt) return { ok: false, error: "Listing not found." };
  if (opt.blockers.length) return { ok: false, error: opt.blockers.join(" ") };
  const b = await db.business.findUniqueOrThrow({ where: { id }, include: { owners: true, photos: { orderBy: [{ isPrimary: "desc" }, { sortOrder: "asc" }] } } });
  const restore = await db.organization.findFirst({ where: { convertedToBusinessId: id } });
  const oldPath = businessHref(b);
  const st = businessToOrgStatus(b.status);
  const photos = b.photos.map((p) => ({ url: p.url, alt: p.alt, caption: p.caption }));
  const shared = {
    name: b.name, tagline: b.tagline, description: b.description, logoUrl: b.logoUrl, coverUrl: b.coverUrl, coverFocusX: b.coverFocusX, coverFocusY: b.coverFocusY,
    email: b.email, emailPublic: b.emailPublic, phone: b.phone, website: b.website, socials: (b.socials ?? undefined) as Prisma.InputJsonValue | undefined,
    address: b.address, city: b.city, state: b.state, zip: b.zip, isFeatured: b.isFeatured, seoTitle: b.seoTitle, seoDescription: b.seoDescription,
  };
  const slug = restore?.slug ?? (await orgSlug(b.slug));
  const org = await db.$transaction(async (tx) => {
    const o = restore
      ? await tx.organization.update({ where: { id: restore.id }, data: { ...shared, kind, ...st, deletedAt: null, convertedToBusinessId: null, photos: [...readOrgPhotos(restore.photos), ...photos.filter((p) => !readOrgPhotos(restore.photos).some((q) => q.url === p.url))] as Prisma.InputJsonValue, ownershipStatus: b.owners.length ? "CLAIMED" : "UNCLAIMED" } })
      : await tx.organization.create({ data: { ...shared, slug, kind, ...st, publishedAt: b.publishedAt, ownershipStatus: b.owners.length ? "CLAIMED" : "UNCLAIMED", source: "admin", createdAt: b.createdAt, photos: photos as Prisma.InputJsonValue } });
    for (const ow of b.owners) {
      const role = ow.role === "OWNER" ? "OWNER" : "ADMIN";
      await tx.organizationMember.upsert({ where: { userId_organizationId: { userId: ow.userId, organizationId: o.id } }, create: { userId: ow.userId, organizationId: o.id, role, createdAt: ow.createdAt }, update: { role } });
    }
    await tx.businessOwner.deleteMany({ where: { businessId: id } });
    const events = await tx.event.updateMany({ where: { businessId: id }, data: { businessId: null, organizationId: o.id } });
    const pulse = await tx.pulseResult.updateMany({ where: { businessId: id }, data: { businessId: null, organizationId: o.id } });
    const saves = await moveSaves(tx, "BUSINESS", id, "ORGANIZATION", o.id);
    await tx.business.update({ where: { id }, data: { deletedAt: new Date(), convertedToOrganizationId: o.id } });
    const newPath = orgHref(o);
    await addRedirect(tx, oldPath, newPath);
    if (b.legacyPath) await addRedirect(tx, b.legacyPath, newPath);
    await tx.listingConversion.create({ data: { fromType: "BUSINESS", fromId: id, toType: kind, toId: o.id, adminId, details: { name: b.name, from: oldPath, to: newPath, restored: !!restore, owners: b.owners.map((x) => ({ userId: x.userId, role: x.role })), events: events.count, pulse: pulse.count, saves, photos: photos.length } } });
    return o;
  });
  await audit(adminId, "listing.convert", "Organization", org.id, { from: "BUSINESS", to: kind, businessId: id, name: b.name, restored: !!restore });
  return { ok: true, type: kind, id: org.id, href: orgHref(org), adminHref: `/admin/organizations/${org.id}/`, message: `${b.name} is now a ${LISTING_TYPE_LABEL[kind].toLowerCase()} listing. Its owners kept access, and the old business address redirects to the new page.` };
}

async function orgToBusiness(id: string, adminId: string): Promise<ConversionResult> {
  const preview = await conversionPreview({ kind: "organization", id });
  const opt = preview?.options.find((o) => o.to === "BUSINESS");
  if (!preview || !opt) return { ok: false, error: "Listing not found." };
  if (opt.blockers.length) return { ok: false, error: opt.blockers.join(" ") };
  const o = await db.organization.findUniqueOrThrow({ where: { id }, include: { members: { include: { user: { select: { id: true, role: true } } } } } });
  const restore = await db.business.findFirst({ where: { convertedToOrganizationId: id }, include: { photos: { select: { url: true } } } });
  const oldPath = orgHref(o);
  const status = orgToBusinessStatus(o.status, o.isPublished);
  const shared = {
    name: o.name, tagline: o.tagline, description: o.description, logoUrl: o.logoUrl, coverUrl: o.coverUrl, coverFocusX: o.coverFocusX, coverFocusY: o.coverFocusY,
    email: o.email, emailPublic: o.emailPublic, phone: o.phone, website: o.website, socials: (o.socials ?? undefined) as Prisma.InputJsonValue | undefined,
    address: o.address, city: o.city, state: o.state, zip: o.zip, isFeatured: o.isFeatured, seoTitle: o.seoTitle, seoDescription: o.seoDescription,
  };
  const slug = restore?.slug ?? (await uniqueSlug(slugify(o.slug || o.name), async (s) => !!(await db.business.findFirst({ where: { slug: s }, select: { id: true } }))));
  const photos = readOrgPhotos(o.photos).filter((p) => !restore?.photos.some((q) => q.url === p.url));
  const biz = await db.$transaction(async (tx) => {
    const b = restore
      ? await tx.business.update({ where: { id: restore.id }, data: { ...shared, status, deletedAt: null, convertedToOrganizationId: null } })
      : await tx.business.create({ data: { ...shared, slug, status, publishedAt: status === "PUBLISHED" ? (o.publishedAt ?? new Date()) : null, createdAt: o.createdAt } });
    let order = await tx.businessPhoto.count({ where: { businessId: b.id } });
    for (const p of photos) await tx.businessPhoto.create({ data: { businessId: b.id, url: p.url, alt: p.alt ?? null, caption: p.caption ?? null, sortOrder: order++ } });
    for (const m of o.members) {
      const role = m.role === "OWNER" ? "OWNER" : "MANAGER";
      await tx.businessOwner.upsert({ where: { userId_businessId: { userId: m.userId, businessId: b.id } }, create: { userId: m.userId, businessId: b.id, role, createdAt: m.createdAt }, update: { role } });
      if (m.user.role === "MEMBER") await tx.user.update({ where: { id: m.userId }, data: { role: "BUSINESS_OWNER" } });
    }
    await tx.organizationMember.deleteMany({ where: { organizationId: id } });
    const events = await tx.event.updateMany({ where: { organizationId: id }, data: { organizationId: null, businessId: b.id } });
    const pulse = await tx.pulseResult.updateMany({ where: { organizationId: id }, data: { organizationId: null, businessId: b.id } });
    const saves = await moveSaves(tx, "ORGANIZATION", id, "BUSINESS", b.id);
    await tx.organization.update({ where: { id }, data: { deletedAt: new Date(), convertedToBusinessId: b.id } });
    const newPath = businessHref(b);
    await addRedirect(tx, oldPath, newPath);
    await tx.listingConversion.create({ data: { fromType: o.kind, fromId: id, toType: "BUSINESS", toId: b.id, adminId, details: { name: o.name, from: oldPath, to: newPath, restored: !!restore, members: o.members.map((x) => ({ userId: x.userId, role: x.role })), events: events.count, pulse: pulse.count, saves, photos: photos.length } } });
    return b;
  });
  await audit(adminId, "listing.convert", "Business", biz.id, { from: o.kind, to: "BUSINESS", organizationId: id, name: o.name, restored: !!restore });
  return { ok: true, type: "BUSINESS", id: biz.id, href: businessHref(biz), adminHref: `/admin/businesses/${biz.id}/`, message: `${o.name} is now a business listing on the free membership. Its team kept access, and the old address redirects to the new page.` };
}

async function orgKind(id: string, kind: "CHURCH" | "NONPROFIT", adminId: string): Promise<ConversionResult> {
  const preview = await conversionPreview({ kind: "organization", id });
  const opt = preview?.options.find((o) => o.to === kind);
  if (!preview || !opt) return { ok: false, error: preview ? `It's already a ${LISTING_TYPE_LABEL[kind].toLowerCase()}.` : "Listing not found." };
  if (opt.blockers.length) return { ok: false, error: opt.blockers.join(" ") };
  const before = await db.organization.findUniqueOrThrow({ where: { id } });
  const o = await db.$transaction(async (tx) => {
    const o = await tx.organization.update({ where: { id }, data: { kind } });
    await addRedirect(tx, orgHref(before), orgHref(o));
    await tx.listingConversion.create({ data: { fromType: before.kind, fromId: id, toType: kind, toId: id, adminId, details: { name: o.name, from: orgHref(before), to: orgHref(o), sameRecord: true } } });
    return o;
  });
  await audit(adminId, "listing.convert", "Organization", id, { from: before.kind, to: kind, name: o.name });
  return { ok: true, type: kind, id, href: orgHref(o), adminHref: `/admin/organizations/${id}/`, message: `${o.name} is now a ${LISTING_TYPE_LABEL[kind].toLowerCase()}. Everything else stayed the same.` };
}

async function applicationToOrg(id: string, kind: "CHURCH" | "NONPROFIT", adminId: string): Promise<ConversionResult> {
  const preview = await conversionPreview({ kind: "application", id });
  const opt = preview?.options.find((o) => o.to === kind);
  if (!preview || !opt) return { ok: false, error: "Application not found." };
  if (opt.blockers.length) return { ok: false, error: opt.blockers.join(" ") };
  const app = await db.businessApplication.findUniqueOrThrow({ where: { id }, include: { user: { select: { id: true, status: true } } } });
  const owner = app.user && app.user.status === "ACTIVE" ? app.user.id : null;
  const website = app.website ? (/^https?:\/\//i.test(app.website) ? app.website : `https://${app.website}`) : null;
  const description = app.message ? `<p>${app.message.replace(/[<>&]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;" })[c]!).replace(/\n+/g, "</p><p>")}</p>` : null;
  const slug = await orgSlug(app.businessName);
  const org = await db.$transaction(async (tx) => {
    const fresh = await tx.businessApplication.findUnique({ where: { id }, select: { status: true } });
    if (fresh?.status !== "PENDING") throw new Refused("This application was already reviewed.");
    const o = await tx.organization.create({
      data: {
        name: app.businessName, slug, kind, email: app.email, phone: app.phone, website, address: app.address, city: app.city, description,
        status: "PENDING", isPublished: true, ownershipStatus: owner ? "CLAIMED" : "UNCLAIMED", source: "self_registered", createdById: owner, createdAt: app.createdAt,
        ...(owner ? { members: { create: { userId: owner, role: "OWNER" } } } : {}),
      },
    });
    const data = { ...((app.data && typeof app.data === "object" && !Array.isArray(app.data) ? app.data : {}) as Record<string, unknown>), convertedTo: { kind, organizationId: o.id } };
    await tx.businessApplication.update({ where: { id }, data: { status: "APPROVED", reviewedById: adminId, reviewedAt: new Date(), reviewNote: `Converted to a ${LISTING_TYPE_LABEL[kind].toLowerCase()} registration (no business listing created).`, data: data as Prisma.InputJsonValue } });
    await tx.listingConversion.create({ data: { fromType: "APPLICATION", fromId: id, toType: kind, toId: o.id, adminId, details: { name: app.businessName, owner } } });
    return o;
  });
  await audit(adminId, "listing.convert", "Organization", org.id, { from: "APPLICATION", to: kind, applicationId: id, name: app.businessName });
  return { ok: true, type: kind, id: org.id, href: orgHref(org), adminHref: `/admin/organizations/${org.id}/`, message: `${app.businessName} is now a ${LISTING_TYPE_LABEL[kind].toLowerCase()} registration awaiting approval${owner ? ", with the applicant as its owner" : ""}.` };
}

/** Converts a listing. All or nothing: on any failure nothing changes. */
export async function convertListing(ref: ListingRef, to: ListingType, adminId: string): Promise<ConversionResult> {
  try {
    if (ref.kind === "business") {
      if (to === "BUSINESS") return { ok: false, error: "It's already a business." };
      return await businessToOrg(ref.id, to, adminId);
    }
    if (ref.kind === "organization") return to === "BUSINESS" ? await orgToBusiness(ref.id, adminId) : await orgKind(ref.id, to, adminId);
    if (to === "BUSINESS") return { ok: false, error: "It's already a business application." };
    return await applicationToOrg(ref.id, to, adminId);
  } catch (e) {
    if (e instanceof Refused) return { ok: false, error: e.message };
    console.error("[listing-conversion] failed", e);
    return { ok: false, error: "The conversion couldn't be completed, so nothing was changed. Please try again." };
  }
}

/** The listing this one was converted into (for archived records), if any. */
export async function convertedTarget(ref: { kind: "business" | "organization"; id: string }) {
  const c = await db.listingConversion.findFirst({ where: { fromId: ref.id }, orderBy: { createdAt: "desc" } });
  if (!c || c.toId === ref.id) return null;
  return { type: c.toType, id: c.toId, adminHref: c.toType === "BUSINESS" ? `/admin/businesses/${c.toId}/` : `/admin/organizations/${c.toId}/`, at: c.createdAt };
}
