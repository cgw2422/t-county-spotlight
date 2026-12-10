import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { communityName } from "@/lib/my-t-county-shared";
import { COUNTY_BOUNDARY } from "./county";
import { mirrorBusinessHours } from "./hours";
import {
  diffConflicts, fromApify, fromRow, matchBusiness, NON_RESTAURANT, normAddr, normName, restaurantSlug,
  type ExistingBusiness, type NormalizedRestaurant,
} from "./import-normalize";
import { clearRestaurantCache } from "./server";
import { getDiningSettings, type DiningSettings } from "./settings";

/**
 * Restaurant discovery and import.
 *
 * Apify (Google Maps data via the "compass/crawler-google-places" actor):
 *   1. An admin describes a run (whole county map area, or chosen communities; search terms; places per search).
 *   2. We compute an upper-bound cost estimate. NOTHING is called yet.
 *   3. Only when an admin approves that estimate do we start the actor, with Apify's own spending cap
 *      (maxTotalChargeUsd) set to the estimate, so the run cannot cost more than what was approved.
 *   4. When the run finishes, results are normalized and staged as candidates for review. Nothing is published
 *      until a person approves each candidate.
 * The token comes only from APIFY_TOKEN (server environment); it is never stored or sent to a browser.
 * The public guide never calls Apify: it only reads stored, verified data.
 */

export const APIFY_ACTOR = "compass~crawler-google-places";
const apifyBase = () => (process.env.APIFY_API_BASE?.trim() || "https://api.apify.com").replace(/\/+$/, "");
const apifyToken = () => process.env.APIFY_TOKEN?.trim() || null;
export const apifyConfigured = () => !!apifyToken();

export type DiscoveryParams = {
  mode: "county" | "communities";
  communities: string[];
  searchTerms: string[];
  maxPerSearch: number;
};

/** Upper bound: every search returns its maximum and every place gets a detail page. */
export function estimateCost(p: DiscoveryParams, s: Pick<DiningSettings, "costPerPlaceCents" | "costPerDetailCents">) {
  const locations = p.mode === "county" ? 1 : Math.max(1, p.communities.length);
  const places = p.searchTerms.length * locations * p.maxPerSearch;
  return { places, cents: Math.ceil(Math.round(places * (s.costPerPlaceCents + s.costPerDetailCents) * 1000) / 1000) };
}

export function apifyInput(p: DiscoveryParams, community: string | null, refresh: boolean) {
  return {
    searchStringsArray: p.searchTerms,
    ...(community ? { locationQuery: `${community}, Ohio, USA` } : { customGeolocation: { type: "Polygon", coordinates: [COUNTY_BOUNDARY] } }),
    maxCrawledPlacesPerSearch: p.maxPerSearch,
    language: "en",
    // Refreshes keep closed places so closures of listed restaurants are noticed; discovery skips them (cheaper).
    skipClosedPlaces: !refresh,
    scrapePlaceDetailPage: true,
    // No reviews, review text or images: the guide doesn't store or show them.
    maxReviews: 0,
    maxImages: 0,
    scrapeReviewsPersonalData: false,
  };
}

/** Creates a run awaiting approval (one per community in "communities" mode). Never calls Apify. */
export async function createDiscoveryRun(o: DiscoveryParams & { label?: string; userId: string | null; method?: "apify" | "refresh" }) {
  const s = await getDiningSettings();
  const params: DiscoveryParams = {
    mode: o.mode,
    communities: o.communities.map((c) => communityName(c)).filter(Boolean) as string[],
    searchTerms: o.searchTerms.map((t) => t.trim()).filter(Boolean).slice(0, 15),
    maxPerSearch: Math.max(1, Math.min(500, Math.round(o.maxPerSearch))),
  };
  if (params.mode === "communities" && !params.communities.length) throw new Error("Choose at least one community.");
  if (!params.searchTerms.length) throw new Error("Add at least one search term.");
  const est = estimateCost(params, s);
  const run = await db.diningImportRun.create({
    data: {
      method: o.method ?? "apify", status: "awaiting_approval", label: o.label?.slice(0, 120) || null,
      params: params as unknown as Prisma.InputJsonValue, estimatedCostCents: est.cents, createdById: o.userId,
    },
  });
  await audit(o.userId, "dining.import_estimate", "DiningImportRun", run.id, { places: est.places, cents: est.cents });
  return run;
}

type ApifyRun = { id: string; status: string; defaultDatasetId?: string; usageTotalUsd?: number };

async function apifyFetch(path: string, init: RequestInit = {}) {
  const token = apifyToken();
  if (!token) throw new Error("APIFY_TOKEN is not set on the server.");
  const res = await fetch(`${apifyBase()}${path}`, { ...init, headers: { "content-type": "application/json", authorization: `Bearer ${token}`, ...(init.headers ?? {}) }, cache: "no-store" });
  if (!res.ok) throw new Error(`Apify responded ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return res.json();
}

/** Admin approved the estimate: start the actor with a hard spending cap. */
export async function approveAndStartRun(runId: string, userId: string) {
  const s = await getDiningSettings();
  const run = await db.diningImportRun.findUnique({ where: { id: runId } });
  if (!run || run.status !== "awaiting_approval") throw new Error("This run isn't waiting for approval.");
  const p = run.params as unknown as DiscoveryParams;
  const est = estimateCost(p, s);
  if (est.cents > s.maxRunCostCents) throw new Error(`The estimate ($${(est.cents / 100).toFixed(2)}) is above the per-run limit ($${(s.maxRunCostCents / 100).toFixed(2)}). Lower the places per search, or raise the limit in Dining Guide settings.`);
  if (!apifyConfigured()) throw new Error("APIFY_TOKEN is not set on the server, so nothing was started.");
  const cap = Math.max(0.5, est.cents / 100);
  // Communities mode runs one actor run per community; the first id is tracked here and the rest as child runs.
  const locations = p.mode === "county" ? [null] : p.communities;
  const started: ApifyRun[] = [];
  for (const loc of locations) {
    const capEach = Math.max(0.25, cap / locations.length);
    const json = (await apifyFetch(`/v2/acts/${APIFY_ACTOR}/runs?maxTotalChargeUsd=${capEach.toFixed(2)}`, {
      method: "POST", body: JSON.stringify(apifyInput(p, loc, run.method === "refresh")),
    })) as { data: ApifyRun };
    started.push(json.data);
  }
  await db.diningImportRun.update({
    where: { id: run.id },
    data: {
      status: "running", approvedById: userId, approvedAt: new Date(), startedAt: new Date(), estimatedCostCents: est.cents,
      apifyRunId: started.map((r) => r.id).join(","), apifyDatasetId: started.map((r) => r.defaultDatasetId ?? "").join(","),
    },
  });
  await audit(userId, "dining.import_started", "DiningImportRun", run.id, { cents: est.cents, apifyRuns: started.map((r) => r.id) });
}

/** Checks a running import; when Apify has finished, fetches the results and stages them. */
export async function checkRun(runId: string) {
  const run = await db.diningImportRun.findUnique({ where: { id: runId } });
  if (!run || run.status !== "running" || !run.apifyRunId) return run;
  const ids = run.apifyRunId.split(",").filter(Boolean);
  const states = await Promise.all(ids.map(async (id) => ((await apifyFetch(`/v2/actor-runs/${id}`)) as { data: ApifyRun }).data));
  if (states.some((r) => r.status === "READY" || r.status === "RUNNING")) return run;
  const actualCents = Math.round(states.reduce((n, r) => n + (r.usageTotalUsd ?? 0), 0) * 100);
  const failed = states.filter((r) => r.status !== "SUCCEEDED");
  const items: Record<string, unknown>[] = [];
  for (const r of states.filter((x) => x.status === "SUCCEEDED" && x.defaultDatasetId)) {
    const data = (await apifyFetch(`/v2/datasets/${r.defaultDatasetId}/items?clean=true&format=json`)) as unknown;
    if (Array.isArray(data)) items.push(...(data as Record<string, unknown>[]));
  }
  if (failed.length && !items.length) {
    // Never stage partial or imagined data: a failed run stages nothing.
    return db.diningImportRun.update({ where: { id: run.id }, data: { status: "failed", finishedAt: new Date(), actualCostCents: actualCents, error: `Apify run ${failed.map((f) => `${f.id}: ${f.status}`).join(", ")}. Nothing was staged.` } });
  }
  const recs = items.map((i) => fromApify(i)).filter(Boolean) as NormalizedRestaurant[];
  const result = await stageRecords(run.id, recs, { refresh: run.method === "refresh" });
  return db.diningImportRun.update({
    where: { id: run.id },
    data: {
      status: "staged", finishedAt: new Date(), actualCostCents: actualCents, totalFound: items.length, staged: result.staged, skipped: result.skipped.length,
      log: result.skipped as unknown as Prisma.InputJsonValue,
      error: failed.length ? `Some community runs did not finish (${failed.map((f) => f.status).join(", ")}); their places were not staged.` : null,
    },
  });
}

export async function cancelRun(runId: string, userId: string) {
  const run = await db.diningImportRun.findUnique({ where: { id: runId } });
  if (!run) return;
  if (run.status === "running" && run.apifyRunId && apifyConfigured()) {
    for (const id of run.apifyRunId.split(",").filter(Boolean)) await apifyFetch(`/v2/actor-runs/${id}/abort`, { method: "POST" }).catch(() => null);
  }
  if (run.status === "awaiting_approval" || run.status === "running" || run.status === "draft") {
    await db.diningImportRun.update({ where: { id: runId }, data: { status: "canceled", finishedAt: new Date() } });
    await audit(userId, "dining.import_canceled", "DiningImportRun", runId);
  }
}

// ───────────── CSV / JSON ─────────────

export async function importFile(method: "csv" | "json", fileName: string, rows: Record<string, unknown>[], userId: string) {
  const recs = rows.map((r) => fromRow(r, method === "csv" ? `CSV import (${fileName})` : `JSON import (${fileName})`)).filter(Boolean) as NormalizedRestaurant[];
  const run = await db.diningImportRun.create({ data: { method, status: "running", fileName: fileName.slice(0, 200), createdById: userId, approvedById: userId, approvedAt: new Date(), startedAt: new Date(), estimatedCostCents: 0, actualCostCents: 0 } });
  const result = await stageRecords(run.id, recs, { refresh: false });
  const blank = rows.length - recs.length;
  const skipped = [...result.skipped, ...(blank ? [{ name: `${blank} row(s)`, reason: "No restaurant name" }] : [])];
  await audit(userId, "dining.import_file", "DiningImportRun", run.id, { rows: rows.length, staged: result.staged });
  return db.diningImportRun.update({ where: { id: run.id }, data: { status: "staged", finishedAt: new Date(), totalFound: rows.length, staged: result.staged, skipped: skipped.length, log: skipped as unknown as Prisma.InputJsonValue } });
}

// ───────────── staging ─────────────

const businessMatchSelect = { id: true, name: true, address: true, city: true, phone: true, website: true, googlePlaceId: true } as const;

/**
 * Stages normalized records as review candidates. Skips (with a logged reason): duplicates within the run, places
 * already waiting in the review queue, closed places that aren't listed yet, places outside the county, and places
 * under the rating threshold that have enough reviews for the rating to mean something.
 */
export async function stageRecords(runId: string, recs: NormalizedRestaurant[], o: { refresh: boolean }) {
  const s = await getDiningSettings();
  const existing: ExistingBusiness[] = await db.business.findMany({ where: { deletedAt: null }, select: businessMatchSelect });
  const pending = await db.diningImportCandidate.findMany({ where: { status: "pending" }, select: { googlePlaceId: true, name: true, data: true } });
  const pendingKeys = new Set(pending.flatMap((p) => [p.googlePlaceId ? `pid:${p.googlePlaceId}` : "", `na:${normName(p.name)}|${normAddr((p.data as { address?: string }).address)}`]).filter(Boolean));
  const seen = new Set<string>();
  const skipped: { name: string; reason: string }[] = [];
  let staged = 0;
  for (const r of recs) {
    const keys = [r.googlePlaceId ? `pid:${r.googlePlaceId}` : "", `na:${normName(r.name)}|${normAddr(r.address)}`].filter(Boolean);
    if (keys.some((k) => seen.has(k))) { skipped.push({ name: r.name, reason: "Listed twice in this import" }); continue; }
    keys.forEach((k) => seen.add(k));
    if (keys.some((k) => pendingKeys.has(k))) { skipped.push({ name: r.name, reason: "Already waiting in the review queue" }); continue; }
    const match = matchBusiness(r, existing);
    const isNew = match.type === "new";
    if (isNew && r.operatingStatus !== "operational" && r.operatingStatus !== "unknown") { skipped.push({ name: r.name, reason: r.operatingStatus === "permanently_closed" ? "Permanently closed" : "Temporarily closed" }); continue; }
    if (isNew && r.countyCheck === "outside") { skipped.push({ name: r.name, reason: `Outside Tuscarawas County${r.city ? ` (${r.city})` : ""}` }); continue; }
    if (isNew && r.rating != null && r.reviewCount != null && r.reviewCount >= s.minReviewsForRating && r.rating < s.minRating) {
      skipped.push({ name: r.name, reason: `Rated ${r.rating.toFixed(1)} from ${r.reviewCount} reviews (below ${s.minRating})` }); continue;
    }
    const flags: string[] = [];
    if (r.categories.length && r.categories.every((c) => NON_RESTAURANT.test(c))) flags.push("not_restaurant");
    if (r.countyCheck === "border") flags.push("near_county_line");
    if (r.countyCheck === "unknown") flags.push("no_coordinates");
    if (r.countyCheck === "outside") flags.push("outside_county");
    if (!r.schedule) flags.push("no_hours");
    if (!r.phone) flags.push("no_phone");
    if (r.locallyOwned === false) flags.push("chain");
    if (r.operatingStatus === "permanently_closed") flags.push("permanently_closed");
    if (r.operatingStatus === "temporarily_closed") flags.push("temporarily_closed");
    const cur = match.businessId ? (existing.find((e) => e.id === match.businessId) as ExistingBusiness & { website?: string | null }) : null;
    const conflicts = cur && match.type === "match" ? diffConflicts(cur, r) : [];
    if (conflicts.length) flags.push("conflicts");
    if (o.refresh && isNew) flags.push("new_in_refresh");
    await db.diningImportCandidate.create({
      data: {
        runId, status: "pending", matchType: match.type, businessId: match.businessId, matchReason: match.reason, name: r.name, community: r.city,
        googlePlaceId: r.googlePlaceId, data: r as unknown as Prisma.InputJsonValue, rating: r.rating, reviewCount: r.reviewCount, flags,
        conflicts: conflicts.length ? (conflicts as unknown as Prisma.InputJsonValue) : undefined,
      },
    });
    staged++;
  }
  return { staged, skipped };
}

// ───────────── review decisions ─────────────

type Source = { label: string; url: string | null; at: string };
const appendSource = (raw: unknown, s: Source) => {
  const arr = Array.isArray(raw) ? (raw as Source[]) : [];
  return [...arr.filter((x) => !(x.label === s.label && x.url === s.url)), s].slice(-10);
};
const profileData = (r: NormalizedRestaurant) => ({
  cuisines: r.cuisines, restaurantType: r.restaurantType, priceLevel: r.priceLevel, meals: r.meals, dineIn: r.dineIn, takeout: r.takeout, delivery: r.delivery,
  outdoorSeating: r.outdoorSeating, familyFriendly: r.familyFriendly, locallyOwned: r.locallyOwned, summary: r.description, popularItems: r.popularItems,
});

/**
 * Approves a candidate.
 * - new → creates an UNCLAIMED free listing (no owner) in Food & Dining with its dining profile.
 * - match / chosen business → fills only EMPTY business fields; anything that differs is recorded as a conflict for
 *   staff (never overwritten). Listings with an owner keep the owner's details. Closures are applied (a closed
 *   restaurant must not be recommended) and noted.
 */
export async function approveCandidate(id: string, userId: string, opts: { businessId?: string | null; asNew?: boolean } = {}) {
  const c = await db.diningImportCandidate.findUnique({ where: { id } });
  if (!c || c.status !== "pending") throw new Error("This restaurant was already reviewed.");
  const r = c.data as unknown as NormalizedRestaurant;
  const targetId = opts.asNew ? null : opts.businessId ?? c.businessId;
  const source: Source = r.source;
  const hoursFrom = r.schedule ? { schedule: r.schedule as unknown as Prisma.InputJsonValue, hoursSource: r.source.label, hoursVerifiedAt: new Date(`${r.source.at}T12:00:00Z`) } : {};
  const countyNote = r.countyCheck === "border" ? "Near the county line; confirmed by staff when approved." : null;
  let businessId: string;
  if (!targetId) {
    const cat = await db.businessCategory.findUnique({ where: { slug: "food-dining" }, select: { id: true } });
    const base = restaurantSlug(r.name, r.city);
    let slug = base, n = 2;
    while (await db.business.findUnique({ where: { slug }, select: { id: true } })) slug = `${base}-${n++}`;
    const b = await db.business.create({
      data: {
        slug, name: r.name, address: r.address, city: r.city, state: r.state || "OH", zip: r.zip, latitude: r.lat, longitude: r.lng, phone: r.phone,
        website: r.website, menuUrl: r.menuUrl, googlePlaceId: r.googlePlaceId, googleMapsUrl: r.googleMapsUrl, cuisine: null,
        hours: r.schedule ? mirrorBusinessHours(r.schedule) : undefined,
        status: "PUBLISHED", publishedAt: new Date(),
        wpMeta: { import: { source: r.source.label, sourceUrl: r.source.url, importedAt: new Date().toISOString(), listing: "free", ownership: "unclaimed", diningCandidateId: c.id } },
        ...(cat ? { categories: { connect: [{ id: cat.id }] } } : {}),
        dining: {
          create: {
            ...profileData(r), ...hoursFrom, operatingStatus: r.operatingStatus === "unknown" ? "operational" : r.operatingStatus,
            countyCheck: r.countyCheck === "border" ? "inside" : r.countyCheck, countyCheckNote: countyNote,
            sources: [source] as unknown as Prisma.InputJsonValue, verificationStatus: "verified", lastVerifiedAt: new Date(),
          },
        },
      },
    });
    businessId = b.id;
  } else {
    const b = await db.business.findUnique({ where: { id: targetId }, include: { dining: true, _count: { select: { owners: true } } } });
    if (!b || b.deletedAt) throw new Error("That listing no longer exists.");
    const fill: Prisma.BusinessUpdateInput = {};
    const set = <K extends keyof typeof b>(k: K, v: unknown) => { if ((b[k] == null || b[k] === "") && v != null && v !== "") (fill as Record<string, unknown>)[k as string] = v; };
    set("address", r.address); set("city", r.city); set("zip", r.zip); set("latitude", r.lat); set("longitude", r.lng); set("phone", r.phone);
    set("website", r.website); set("menuUrl", r.menuUrl); set("googlePlaceId", r.googlePlaceId); set("googleMapsUrl", r.googleMapsUrl);
    const conflicts = [...diffConflicts(b, r).map((x) => ({ ...x, source: r.source.label, at: r.source.at, owner: b._count.owners > 0 }))];
    const d = b.dining;
    // Hours set by the owner or staff are never replaced by imported hours; a difference becomes a conflict.
    const ownerHours = d?.hoursSource && /owner|staff/i.test(d.hoursSource);
    const hoursUpdate = r.schedule && !ownerHours ? hoursFrom : {};
    if (r.schedule && ownerHours && JSON.stringify(d?.schedule) !== JSON.stringify(r.schedule)) conflicts.push({ field: "hours", current: "Hours set by the owner/staff", incoming: "Different hours from the import", source: r.source.label, at: r.source.at, owner: b._count.owners > 0 });
    const closure = r.operatingStatus === "permanently_closed" || r.operatingStatus === "temporarily_closed" ? r.operatingStatus : null;
    if (closure) conflicts.push({ field: "operatingStatus", current: d?.operatingStatus ?? "unknown", incoming: closure, source: r.source.label, at: r.source.at, owner: b._count.owners > 0 });
    const prevConflicts = Array.isArray(d?.conflicts) ? (d!.conflicts as unknown[]) : [];
    const p = profileData(r);
    const profileFill = d
      ? Object.fromEntries(Object.entries(p).filter(([k, v]) => {
        const cur = (d as Record<string, unknown>)[k];
        return v != null && (cur == null || (Array.isArray(cur) && !cur.length) || cur === "");
      }))
      : p;
    await db.$transaction([
      db.business.update({ where: { id: b.id }, data: { ...fill, ...(hoursUpdate.schedule && !b._count.owners ? { hours: mirrorBusinessHours(r.schedule) } : {}) } }),
      db.diningProfile.upsert({
        where: { businessId: b.id },
        create: {
          businessId: b.id, ...p, ...hoursFrom, operatingStatus: closure ?? "operational",
          countyCheck: r.countyCheck === "border" ? "inside" : r.countyCheck, countyCheckNote: countyNote,
          sources: [source] as unknown as Prisma.InputJsonValue, verificationStatus: conflicts.length ? "needs_review" : "verified", lastVerifiedAt: new Date(),
          conflicts: conflicts.length ? (conflicts as unknown as Prisma.InputJsonValue) : undefined,
        },
        update: {
          ...profileFill, ...hoursUpdate, ...(closure ? { operatingStatus: closure } : {}),
          sources: appendSource(d?.sources, source) as unknown as Prisma.InputJsonValue,
          ...(conflicts.length ? { conflicts: [...prevConflicts, ...conflicts].slice(-30) as unknown as Prisma.InputJsonValue, verificationStatus: "needs_review" } : { lastVerifiedAt: new Date() }),
        },
      }),
    ]);
    businessId = b.id;
  }
  await db.diningImportCandidate.update({ where: { id }, data: { status: targetId ? "merged" : "approved", businessId, reviewedById: userId, reviewedAt: new Date() } });
  await audit(userId, targetId ? "dining.candidate_merged" : "dining.candidate_approved", "Business", businessId, { candidate: id, name: r.name });
  clearRestaurantCache();
  return businessId;
}

export async function rejectCandidate(id: string, userId: string, note?: string) {
  await db.diningImportCandidate.updateMany({ where: { id, status: "pending" }, data: { status: "rejected", reviewedById: userId, reviewedAt: new Date(), note: note?.slice(0, 300) || null } });
  await audit(userId, "dining.candidate_rejected", "DiningImportCandidate", id);
}
