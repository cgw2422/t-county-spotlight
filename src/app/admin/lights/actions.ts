"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { sanitizePlain } from "@/lib/sanitize";
import type { ActionState } from "@/components/ui/form-message";
import { archivePastSeasons, geocodeAddress, getLightsSettings, reactivateForSeason, reconcileLoveCounts, saveLightsSettings, uniqueLightSlug } from "@/lib/lights/server";
import { ADMISSIONS, CATEGORIES, PERMISSION_STATUSES, SPONSOR_POSITIONS, SPONSOR_TIERS, STATUSES, publishBlocker } from "@/lib/lights/shared";

const BASE = "/admin/lights";
const refresh = () => { revalidatePath(BASE, "layout"); revalidatePath("/lights", "layout"); };
const ids = (v: FormDataEntryValue | null) => String(v ?? "").split(",").map((s) => s.trim()).filter((s) => /^[a-z0-9]{8,40}$/i.test(s)).slice(0, 500);
const httpUrl = (v: string) => { const t = v.trim(); if (!t) return null; if (t.startsWith("/") && !t.startsWith("//")) return t; try { const u = new URL(t); return /^https?:$/.test(u.protocol) ? u.toString() : null; } catch { return null; } };
const coord = (v: FormDataEntryValue | null, min: number, max: number) => { const n = Number(v); return v !== null && String(v).trim() !== "" && Number.isFinite(n) && n >= min && n <= max ? n : null; };
const dateOrNull = (v: FormDataEntryValue | null) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v ?? "")) ? new Date(`${v}T12:00:00Z`) : null);

const displaySchema = z.object({
  name: z.string().trim().min(2, "Enter a name.").max(120),
  category: z.enum(CATEGORIES), community: z.string().trim().min(2, "Enter the community.").max(80), address: z.string().trim().min(3, "Enter the address.").max(200),
  description: z.string().trim().min(1, "Enter a description.").max(4000), hours: z.string().max(120), admission: z.enum(ADMISSIONS), admissionDetails: z.string().max(200),
  radioFrequency: z.string().max(40), website: z.string().max(500), permissionStatus: z.enum(PERMISSION_STATUSES), adminNotes: z.string().max(4000),
  season: z.coerce.number().int().min(2000).max(2200),
});

/** Create or update a display. New displays start as drafts awaiting review unless "Save and publish" is used. */
export async function saveDisplayAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireAdmin();
  const id = String(fd.get("id") ?? "") || null;
  const get = (k: string) => String(fd.get(k) ?? "");
  const p = displaySchema.safeParse({
    name: get("name"), category: get("category"), community: get("community"), address: get("address"), description: get("description"), hours: get("hours"),
    admission: get("admission") || "free", admissionDetails: get("admissionDetails"), radioFrequency: get("radioFrequency"), website: get("website"),
    permissionStatus: get("permissionStatus") || "unverified", adminNotes: get("adminNotes"), season: get("season"),
  });
  if (!p.success) return { error: p.error.issues[0]?.message ?? "Check the form." };
  const v = p.data;
  let photos: string[] = [];
  try { photos = (JSON.parse(get("photos") || "[]") as { url: string }[]).map((x) => httpUrl(String(x.url ?? ""))).filter((x): x is string => !!x).slice(0, 20); } catch { return { error: "Couldn't read the photos." }; }
  let lat = coord(fd.get("latitude"), 38, 43), lng = coord(fd.get("longitude"), -85.5, -80);
  const pinManual = fd.get("pinManual") === "1";
  const prev = id ? await db.lightDisplay.findUnique({ where: { id } }) : null;
  if (id && !prev) return { error: "Display not found." };
  const addressChanged = !prev || prev.address !== v.address || prev.community !== v.community;
  let note = "";
  if ((lat == null || lng == null || (addressChanged && !pinManual && !prev?.pinManual)) && fd.get("geocode") !== "0") {
    const g = await geocodeAddress(v.address, v.community);
    if (g) { lat = g.lat; lng = g.lng; } else if (lat == null) note = " The address couldn't be found on the map: place the pin by hand before publishing.";
  }
  const start = dateOrNull(fd.get("startDate")), end = dateOrNull(fd.get("endDate"));
  if (start && end && end < start) return { error: "The end date is before the start date." };
  const data = {
    name: sanitizePlain(v.name, 120), category: v.category, community: sanitizePlain(v.community, 80), address: sanitizePlain(v.address, 200),
    description: sanitizePlain(v.description, 4000), hours: sanitizePlain(v.hours, 120) || null, admission: v.admission, admissionDetails: sanitizePlain(v.admissionDetails, 200) || null,
    radioFrequency: sanitizePlain(v.radioFrequency, 40) || null, website: httpUrl(v.website), permissionStatus: v.permissionStatus, adminNotes: sanitizePlain(v.adminNotes, 4000) || null,
    season: v.season, photos, latitude: lat, longitude: lng, pinManual: pinManual || (prev?.pinManual ?? false), startDate: start, endDate: end, featured: fd.get("featured") === "on",
    ...(v.permissionStatus !== "unverified" && prev?.permissionStatus !== v.permissionStatus ? { verifiedAt: new Date() } : {}),
  };
  const publish = fd.get("intent") === "publish";
  if (publish) {
    const blocker = publishBlocker({ category: data.category, relationship: prev?.relationship ?? "admin", permissionStatus: data.permissionStatus, latitude: lat, longitude: lng });
    if (blocker) return { error: blocker };
  }
  const status = publish ? "published" : prev?.status ?? "pending";
  if (prev) {
    const slug = prev.name !== data.name || prev.community !== data.community ? await uniqueLightSlug(data.name, data.community, prev.id) : prev.slug;
    await db.lightDisplay.update({ where: { id: prev.id }, data: { ...data, slug, status, ...(publish ? { publishedAt: prev.publishedAt ?? new Date(), verifiedSeason: data.season } : {}) } });
    await audit(user.id, publish ? "lights.display_published" : "lights.display_updated", "LightDisplay", prev.id, { name: data.name });
    refresh();
    return { ok: true, message: `${publish ? "Published" : "Saved"}.${note}` };
  }
  const d = await db.lightDisplay.create({ data: { ...data, slug: await uniqueLightSlug(data.name, data.community), status, origin: "admin", relationship: "admin", ...(publish ? { publishedAt: new Date(), verifiedSeason: data.season } : {}) } });
  await audit(user.id, "lights.display_created", "LightDisplay", d.id, { name: data.name, status });
  refresh();
  redirect(`${BASE}/displays/${d.id}/?saved=1${note ? "&nopin=1" : ""}`);
}

/** Look up the pin for an address (button in the editor). */
export async function geocodeAction(address: string, community: string): Promise<{ lat: number; lng: number } | null> {
  await requireAdmin();
  return geocodeAddress(String(address).slice(0, 200), String(community).slice(0, 80));
}

/** Publish / reject / hide / archive / back to review — one or many. Publishing checks the permission rules. */
export async function setDisplayStatusAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireAdmin();
  const list = ids(fd.get("ids"));
  const status = String(fd.get("status") ?? "");
  if (!list.length || !(STATUSES as readonly string[]).includes(status)) return { error: "Choose a display." };
  const rows = await db.lightDisplay.findMany({ where: { id: { in: list } } });
  const settings = await getLightsSettings();
  const blocked: string[] = [];
  let changed = 0;
  for (const d of rows) {
    if (status === "published") {
      const b = publishBlocker(d);
      if (b) { blocked.push(`${d.name}: ${b}`); continue; }
    }
    await db.lightDisplay.update({
      where: { id: d.id },
      data: {
        status, ...(status === "published" ? { publishedAt: d.publishedAt ?? new Date(), verifiedSeason: d.season, season: d.season < settings.season ? settings.season : d.season } : {}),
        ...(status === "rejected" ? { rejectionReason: sanitizePlain(String(fd.get("reason") ?? ""), 500) || null, featured: false } : {}),
        ...(status !== "published" ? { featured: false } : {}),
      },
    });
    changed++;
  }
  await audit(user.id, `lights.status_${status}`, "LightDisplay", list[0], { count: changed, blocked: blocked.length });
  refresh();
  if (blocked.length && !changed) return { error: blocked.join(" ") };
  return { ok: true, message: `${changed} display${changed === 1 ? "" : "s"} updated.${blocked.length ? ` Not published: ${blocked.join(" ")}` : ""}` };
}

export async function toggleFeaturedAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireAdmin();
  const id = String(fd.get("id") ?? "");
  const d = await db.lightDisplay.findUnique({ where: { id }, select: { featured: true, status: true } });
  if (!d) return { error: "Display not found." };
  if (!d.featured && d.status !== "published") return { error: "Only published displays can be featured." };
  await db.lightDisplay.update({ where: { id }, data: { featured: !d.featured } });
  await audit(user.id, "lights.featured", "LightDisplay", id, { featured: !d.featured });
  refresh();
  return { ok: true, message: d.featured ? "No longer featured." : "Featured." };
}

export async function deleteDisplayAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireAdmin();
  const id = String(fd.get("id") ?? "");
  const d = await db.lightDisplay.findUnique({ where: { id }, select: { name: true } });
  if (!d) return { error: "Display not found." };
  await db.savedItem.deleteMany({ where: { type: "LIGHT_DISPLAY", targetId: id } });
  await db.lightDisplay.delete({ where: { id } });
  await audit(user.id, "lights.display_deleted", "LightDisplay", id, { name: d.name });
  refresh();
  redirect(`${BASE}/displays/?deleted=1`);
}

export async function saveLightsSettingsAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireAdmin();
  const season = Number(fd.get("season"));
  if (!Number.isInteger(season) || season < 2020 || season > 2200) return { error: "Enter the season year, like 2026." };
  const s = await saveLightsSettings({ season, title: sanitizePlain(String(fd.get("title") ?? ""), 120) || "T County Christmas Lights", intro: sanitizePlain(String(fd.get("intro") ?? ""), 600), submissionsOpen: fd.get("submissionsOpen") === "on" });
  await audit(user.id, "lights.settings", "Setting", "lightsGuide", s);
  refresh();
  return { ok: true, message: "Settings saved." };
}

/** End of season: archive every display from earlier seasons. */
export async function archivePastSeasonsAction(): Promise<ActionState> {
  const user = await requireAdmin();
  const { season } = await getLightsSettings();
  const n = await archivePastSeasons(season);
  await audit(user.id, "lights.archive_past", "LightDisplay", undefined, { season, count: n });
  refresh();
  return { ok: true, message: `${n} display${n === 1 ? "" : "s"} from earlier seasons archived.` };
}

/** Bring archived displays back for this season (as "awaiting review" so each is re-verified before publishing). */
export async function reactivateAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireAdmin();
  const { season } = await getLightsSettings();
  const from = Number(fd.get("fromSeason"));
  const list = fd.get("ids") ? ids(fd.get("ids")) : Number.isInteger(from) ? (await db.lightDisplay.findMany({ where: { season: from, status: "archived" }, select: { id: true } })).map((d) => d.id) : [];
  const n = await reactivateForSeason(list, season);
  await audit(user.id, "lights.reactivated", "LightDisplay", list[0], { season, count: n });
  refresh();
  return { ok: true, message: n ? `${n} display${n === 1 ? "" : "s"} brought into ${season} for review. Verify each one is running again, then publish.` : "Nothing to reactivate." };
}

export async function reconcileLovesAction(): Promise<ActionState> {
  await requireAdmin();
  const n = await reconcileLoveCounts();
  refresh();
  return { ok: true, message: n ? `Fixed ${n} love counts.` : "Love counts are correct." };
}

// ───────────── sponsors ─────────────

export async function saveSponsorAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireAdmin();
  const id = String(fd.get("id") ?? "") || null;
  const name = sanitizePlain(String(fd.get("name") ?? ""), 120);
  const tier = String(fd.get("tier") ?? "supporting");
  const position = String(fd.get("position") ?? "footer");
  if (!name) return { error: "Enter the sponsor's name." };
  if (!(SPONSOR_TIERS as readonly string[]).includes(tier) || !(SPONSOR_POSITIONS as readonly string[]).includes(position)) return { error: "Choose a level and position." };
  const seasonRaw = String(fd.get("season") ?? "").trim();
  const season = seasonRaw ? Number(seasonRaw) : null;
  if (season !== null && (!Number.isInteger(season) || season < 2020 || season > 2200)) return { error: "Season must be a year, or empty for every season." };
  const data = {
    name, tier, position: tier === "presenting" ? "hero" : position, logoUrl: httpUrl(String(fd.get("logoUrl") ?? "")), url: httpUrl(String(fd.get("url") ?? "")),
    tagline: sanitizePlain(String(fd.get("tagline") ?? ""), 160) || null, sortOrder: Number(fd.get("sortOrder") ?? 0) || 0, active: fd.get("active") === "on", season,
  };
  if (data.tier === "presenting" && data.active) {
    // One presenting sponsor at a time per season.
    await db.lightSponsor.updateMany({ where: { tier: "presenting", active: true, ...(id ? { NOT: { id } } : {}), OR: [{ season: null }, { season: season ?? undefined }] }, data: { tier: "supporting", position: "footer" } });
  }
  const s = id ? await db.lightSponsor.update({ where: { id }, data }) : await db.lightSponsor.create({ data });
  await audit(user.id, id ? "lights.sponsor_updated" : "lights.sponsor_created", "LightSponsor", s.id, { name, tier: data.tier });
  refresh();
  return { ok: true, message: "Sponsor saved." };
}

export async function deleteSponsorAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireAdmin();
  const id = String(fd.get("id") ?? "");
  await db.lightSponsor.delete({ where: { id } }).catch(() => null);
  await audit(user.id, "lights.sponsor_deleted", "LightSponsor", id, {});
  refresh();
  return { ok: true, message: "Sponsor removed." };
}

// ───────────── correction / removal requests ─────────────

export async function resolveReportAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireAdmin();
  const id = String(fd.get("id") ?? "");
  const hide = fd.get("hide") === "1";
  const r = await db.lightReport.findUnique({ where: { id }, select: { displayId: true } });
  if (!r) return { error: "Request not found." };
  if (hide && r.displayId) await db.lightDisplay.update({ where: { id: r.displayId }, data: { status: "hidden", featured: false } });
  await db.lightReport.update({ where: { id }, data: { status: "resolved", resolvedAt: new Date() } });
  await audit(user.id, hide ? "lights.report_hidden" : "lights.report_resolved", "LightReport", id, { displayId: r.displayId });
  refresh();
  return { ok: true, message: hide ? "Display hidden and request resolved." : "Request resolved." };
}
