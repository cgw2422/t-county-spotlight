import { db } from "@/lib/db";
import { apiError, apiJson, authorize } from "../_shared";

export const dynamic = "force-dynamic";

/** Status of a batch sent with the same API key: each item's review status and the event it became. */
export async function GET(req: Request, { params }: { params: Promise<{ batchId: string }> }) {
  const a = await authorize(req, "read");
  if ("res" in a) return a.res;
  const { batchId } = await params;
  const batch = await db.eventImportBatch.findFirst({
    where: { id: batchId, apiKeyId: a.key.id },
    include: { items: { orderBy: { position: "asc" }, select: { id: true, position: true, externalId: true, title: true, flag: true, status: true, errors: true, rejectionReason: true, eventId: true, event: { select: { slug: true, status: true } } } } },
  });
  if (!batch) return apiError(404, "not_found", "No batch with that ID for this API key.");
  return apiJson({
    ok: true,
    batch_id: batch.id,
    created_at: batch.createdAt.toISOString(),
    summary: { submitted: batch.submitted, new_events: batch.imported, duplicates: batch.duplicates, invalid: batch.invalid, needs_review: batch.needsReview },
    items: batch.items.map((i) => ({
      index: i.position - 1, item_id: i.id, external_id: i.externalId, title: i.title, flag: i.flag,
      review_status: i.status.toLowerCase(),
      errors: i.errors,
      rejection_reason: i.rejectionReason,
      event: i.eventId && i.event?.status === "PUBLISHED" ? { id: i.eventId, url: `/events/${i.event.slug}/` } : null,
    })),
  });
}
