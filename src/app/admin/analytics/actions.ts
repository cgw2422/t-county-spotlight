"use server";
import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { audit } from "@/lib/audit";
import type { ActionState } from "@/components/ui/form-message";
import { deleteHistoricalAdminAnalytics, scanHistoricalAdminAnalytics, setExcludeAdmins } from "@/lib/analytics-exclusion";

/** "Exclude Administrator Activity From Analytics" on/off (admins only; audited). */
export async function setExcludeAdminsAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireAdmin();
  const enabled = fd.get("enabled") === "on";
  await setExcludeAdmins(enabled);
  await audit(user.id, "analytics.exclude_admins", "Setting", "analyticsExcludeAdmins", { enabled });
  revalidatePath("/admin/analytics", "layout");
  revalidatePath("/", "layout");
  return { ok: true, message: enabled ? "Administrator activity is excluded from website analytics." : "Administrator activity will now be counted in website analytics." };
}

/**
 * Permanently deletes historical analytics rows tied to an administrator sign-in (see the settings page for
 * exactly what is matched). `expected` must equal a fresh count, so nothing beyond what was previewed is deleted.
 */
export async function deleteHistoricalAdminAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireAdmin();
  const expected = Number(fd.get("expected"));
  const scan = await scanHistoricalAdminAnalytics();
  const total = scan.engagementEvents + scan.sponsorVisits;
  if (!total) return { ok: true, message: "Nothing to remove." };
  if (expected !== total) return { error: "The numbers changed since this page loaded. Reload the page, review the new count and try again." };
  const r = await deleteHistoricalAdminAnalytics();
  await audit(user.id, "analytics.admin_history_deleted", "EngagementEvent", undefined, { engagementEvents: r.engagementEvents, sponsorVisits: r.sponsorVisits, byType: scan.byType });
  revalidatePath("/admin/analytics", "layout");
  revalidatePath("/admin/sponsorships", "layout");
  return { ok: true, message: `Removed ${r.engagementEvents.toLocaleString("en-US")} analytics record${r.engagementEvents === 1 ? "" : "s"} and ${r.sponsorVisits.toLocaleString("en-US")} sponsorship visitor record${r.sponsorVisits === 1 ? "" : "s"}. Reports now leave them out.` };
}
