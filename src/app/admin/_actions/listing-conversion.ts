"use server";
import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { convertListing, LISTING_TYPES, type ListingRef, type ListingType } from "@/lib/listing-conversion";

/** Change a listing's type (administrators only). Returns where the converted listing now lives. */
export async function convertListingAction(ref: ListingRef, to: ListingType) {
  const user = await requireAdmin();
  if (!["business", "organization", "application"].includes(ref?.kind) || typeof ref.id !== "string" || !LISTING_TYPES.includes(to)) return { ok: false as const, error: "Choose a listing type." };
  const r = await convertListing({ kind: ref.kind, id: ref.id }, to, user.id);
  if (r.ok) {
    for (const p of ["/admin/businesses", "/admin/organizations", "/admin/applications", "/businesses", "/churches", "/gives", "/organization", "/dashboard"]) revalidatePath(p, "layout");
    revalidatePath("/", "layout");
  }
  return r;
}
