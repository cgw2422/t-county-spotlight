import crypto from "node:crypto";
import { db } from "@/lib/db";
import { absoluteUrl } from "@/lib/utils";
import { COMMUNITIES } from "@/lib/my-t-county-shared";
import { OUTSIDE_COUNTY_LABEL } from "@/lib/outside-county";
import { outsideAllowed } from "@/lib/outside-county-server";
import { parseJsonRecords, recordFailedImport, stageImport } from "@/lib/event-import/service";
import { API_RATE, EVENT_STATUSES, IMPORT_API_PATH, IMPORT_FIELDS, MAX_EVENTS_PER_IMPORT, MAX_IMPORT_BYTES, RECURRENCE_FREQUENCIES } from "@/lib/event-import/spec";
import { apiError, apiJson, authorize } from "./_shared";

export const dynamic = "force-dynamic";

/**
 * T County Connect event import API, version 1.
 *   GET  /api/v1/events/import/            → field list, categories and communities (for the AI workflow)
 *   POST /api/v1/events/import/            → submit up to 200 events; they go to the admin review queue
 *   GET  /api/v1/events/import/{batchId}/  → status of a submitted batch
 * Auth: Authorization: Bearer <API key> (created and revoked in Admin → Events → Import → API keys).
 * Nothing is ever published by the API.
 */
export async function GET(req: Request) {
  const a = await authorize(req, "read");
  if ("res" in a) return a.res;
  const [categories, outside] = await Promise.all([
    db.eventCategory.findMany({ orderBy: { sortOrder: "asc" }, select: { name: true, slug: true } }),
    outsideAllowed("events"),
  ]);
  return apiJson({
    ok: true,
    endpoint: absoluteUrl(IMPORT_API_PATH),
    max_events_per_request: MAX_EVENTS_PER_IMPORT,
    max_body_bytes: MAX_IMPORT_BYTES,
    rate_limits: { imports_per_minute: API_RATE.perMinute, imports_per_hour: API_RATE.perHour },
    timezone: "America/New_York",
    fields: IMPORT_FIELDS.filter((f) => !f.csvOnly).map((f) => ({ name: f.key, type: f.type, required: !!f.required, description: f.help, ...(f.values ? { values: f.values } : {}) })),
    event_statuses: EVENT_STATUSES,
    recurrence_frequencies: RECURRENCE_FREQUENCIES,
    categories,
    communities: COMMUNITIES.map((c) => c.name),
    outside_county: { accepted: outside, value: OUTSIDE_COUNTY_LABEL },
  });
}

const IDEMPOTENCY_RE = /^[A-Za-z0-9_.:-]{1,200}$/;

export async function POST(req: Request) {
  const a = await authorize(req, "write");
  if ("res" in a) return a.res;
  const ct = req.headers.get("content-type") ?? "";
  if (!/^application\/json\b/i.test(ct)) return apiError(415, "unsupported_media_type", "Send the events as JSON with “Content-Type: application/json”.");
  const declared = Number(req.headers.get("content-length") ?? 0);
  if (declared > MAX_IMPORT_BYTES) return apiError(413, "payload_too_large", `The request body is over ${MAX_IMPORT_BYTES} bytes. Send fewer events per request.`);
  const text = await req.text();
  if (Buffer.byteLength(text) > MAX_IMPORT_BYTES) return apiError(413, "payload_too_large", `The request body is over ${MAX_IMPORT_BYTES} bytes. Send fewer events per request.`);

  const idem = (req.headers.get("idempotency-key") ?? "").trim() || null;
  if (idem && !IDEMPOTENCY_RE.test(idem)) return apiError(400, "invalid_idempotency_key", "Idempotency-Key may only use letters, numbers and _ . : - (up to 200 characters).");
  const requestHash = crypto.createHash("sha256").update(text).digest("hex");
  if (idem) {
    const prior = await db.eventImportBatch.findUnique({ where: { apiKeyId_idempotencyKey: { apiKeyId: a.key.id, idempotencyKey: idem } }, select: { requestHash: true, response: true, id: true } });
    if (prior) {
      if (prior.requestHash !== requestHash) return apiError(409, "idempotency_conflict", "This Idempotency-Key was already used with a different request body. Use a new key for new data.", { batch_id: prior.id });
      if (prior.response) return apiJson({ ...(prior.response as Record<string, unknown>), idempotent_replay: true }, 200);
      return apiError(409, "request_in_progress", "A request with this Idempotency-Key is still being processed. Retry shortly.", { batch_id: prior.id });
    }
  }

  const parsed = parseJsonRecords(text);
  const client = (req.headers.get("user-agent") ?? "").slice(0, 200) || null;
  if (parsed.errors.length) {
    await recordFailedImport({ method: "API", apiKeyId: a.key.id, source: parsed.source, client, errors: parsed.errors });
    return apiError(400, "invalid_request", parsed.errors[0], { details: parsed.errors });
  }

  let result;
  try {
    result = await stageImport({ method: "API", records: parsed.records, source: parsed.source, apiKeyId: a.key.id, idempotencyKey: idem, requestHash, client });
  } catch (e) {
    // Two identical requests racing with the same Idempotency-Key: the second one loses the unique constraint.
    if (idem && (e as { code?: string })?.code === "P2002") return apiError(409, "request_in_progress", "A request with this Idempotency-Key is already being processed. Retry shortly.");
    console.error("[event-import-api] staging failed", e);
    return apiError(500, "server_error", "The import couldn't be saved. Nothing was queued; it's safe to retry.");
  }
  const body = {
    ok: true,
    batch_id: result.batchId,
    status_url: absoluteUrl(`${IMPORT_API_PATH}${result.batchId}/`),
    message: "Received. Events wait in the T County Connect review queue; nothing is published until an administrator approves it.",
    summary: result.summary,
    results: result.items,
  };
  await db.eventImportBatch.update({ where: { id: result.batchId }, data: { response: body } });
  console.info(`[event-import-api] key ${a.key.prefix} batch ${result.batchId}: ${result.summary.submitted} submitted, ${result.summary.invalid} invalid, ${result.summary.duplicates} duplicates`);
  return apiJson(body, 201);
}
