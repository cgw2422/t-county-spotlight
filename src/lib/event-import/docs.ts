/**
 * Plain-text (Markdown) instructions for an external AI assistant or developer, generated from the same field list
 * the importer uses. Downloadable from Admin → Events → Import → API & format docs. Contains no secrets.
 */
import { API_RATE, csvTemplate, EXAMPLE_REQUEST, IMPORT_API_PATH, IMPORT_API_VERSION, IMPORT_FIELDS, IMPORT_FLAGS, importJsonSchema, MAX_EVENTS_PER_IMPORT, MAX_IMPORT_BYTES } from "./spec";

export type DocsContext = { baseUrl: string; categories: { name: string; slug: string }[]; communities: string[]; outsideAccepted: boolean };

export const EXAMPLE_SUCCESS = (base: string) => ({
  api_version: IMPORT_API_VERSION,
  ok: true,
  batch_id: "cmb1x2y3z0000abcd1234efgh",
  status_url: `${base}${IMPORT_API_PATH}cmb1x2y3z0000abcd1234efgh/`,
  message: "Received. Events wait in the T County Connect review queue; nothing is published until an administrator approves it.",
  summary: { submitted: 3, queued: 3, new_events: 2, duplicates: 1, possible_duplicates: 0, changed: 0, canceled: 0, needs_info: 1, invalid: 0 },
  results: [
    { index: 0, item_id: "cmb1x2y3z0001abcd", external_id: "dover-parade-2026", title: "Dover Holiday Parade", flag: "duplicate", status: "queued", errors: [], warnings: [], duplicate_of: { type: "event", id: "cm9evt000", title: "Dover Holiday Parade", start: "2026-12-12T23:00:00.000Z", kind: "duplicate", reasons: ["Same name", "Same date and time", "Same venue"] } },
    { index: 1, item_id: "cmb1x2y3z0002abcd", external_id: "sugarcreek-quilt-2027", title: "Winter Quilt Show", flag: "ready", status: "queued", errors: [], warnings: [], duplicate_of: null },
    { index: 2, item_id: "cmb1x2y3z0003abcd", external_id: "np-library-storytime", title: "Saturday Story Time", flag: "needs_info", status: "queued", errors: [], warnings: ["Missing: venue or address."], duplicate_of: null },
  ],
});

export const EXAMPLE_ERRORS = [
  { status: 401, body: { api_version: IMPORT_API_VERSION, ok: false, error: { code: "invalid_key", message: "The API key isn't valid." } } },
  { status: 400, body: { api_version: IMPORT_API_VERSION, ok: false, error: { code: "invalid_request", message: "Expected an array of events, or an object with an “events” array.", details: ["Expected an array of events, or an object with an “events” array."] } } },
  { status: 409, body: { api_version: IMPORT_API_VERSION, ok: false, error: { code: "idempotency_conflict", message: "This Idempotency-Key was already used with a different request body. Use a new key for new data.", batch_id: "cmb1x2y3z0000abcd1234efgh" } } },
  { status: 429, body: { api_version: IMPORT_API_VERSION, ok: false, error: { code: "rate_limited", message: `Rate limit reached (${API_RATE.perMinute} imports per minute, ${API_RATE.perHour} per hour). Wait and retry.` } } },
];

export const ERROR_CODES: [number, string, string][] = [
  [400, "invalid_request", "Body isn't valid JSON, has no events array, is empty or has more than the maximum events."],
  [400, "invalid_idempotency_key", "Idempotency-Key uses characters other than letters, numbers and _ . : - or is too long."],
  [401, "missing_key / invalid_key / revoked_key", "No key, an unknown key or a revoked key. Don't retry with the same key."],
  [404, "not_found", "Batch status: no batch with that ID for this key."],
  [409, "idempotency_conflict", "The Idempotency-Key was used before with a different body."],
  [409, "request_in_progress", "The same Idempotency-Key is still being processed. Retry after a few seconds."],
  [413, "payload_too_large", `Body over ${MAX_IMPORT_BYTES} bytes.`],
  [415, "unsupported_media_type", "Content-Type isn't application/json."],
  [429, "rate_limited", "Too many requests. Honor the Retry-After header (seconds)."],
  [500, "server_error", "Nothing was queued; safe to retry with the same Idempotency-Key."],
];

export function importDocsMarkdown(c: DocsContext): string {
  const url = `${c.baseUrl}${IMPORT_API_PATH}`;
  const fields = IMPORT_FIELDS.filter((f) => !f.csvOnly);
  const row = (f: (typeof IMPORT_FIELDS)[number]) => `| \`${f.key}\` | ${f.required ? "**required**" : f.key === "start_time" ? "required unless all_day" : "optional"} | ${f.type}${f.values ? ` (${f.values.join(", ")})` : ""} | ${f.help.replace(/\|/g, "\\|")} |`;
  return `# T County Connect — Event Import API (v${IMPORT_API_VERSION})

Use this to send community events in and around Tuscarawas County, Ohio to T County Connect.
**Every event goes to a human review queue. Nothing you send is published automatically.**

## Endpoint and authentication

- Submit events: \`POST ${url}\`
- Field list, categories and communities: \`GET ${url}\`
- Status of a submitted batch: \`GET ${url}{batch_id}/\`
- Auth: header \`Authorization: Bearer <API key>\` (keys look like \`tcc_ev_xxxxxxxx_…\`). Keep the key secret; never put it in web pages or front-end code.
- Content-Type: \`application/json\`. Optional header \`Idempotency-Key: <unique string>\` (recommended — retries with the same key and same body return the original result instead of queuing twice).
- Limits: up to ${MAX_EVENTS_PER_IMPORT} events and ${MAX_IMPORT_BYTES} bytes per request; ${API_RATE.perMinute} imports per minute and ${API_RATE.perHour} per hour per key.
- Times: Eastern Time (America/New_York) wall-clock. Send dates as YYYY-MM-DD and times as HH:MM (24-hour) or "6:30 PM".

## Rules for the data

- Only send facts stated by the source. Never guess or invent dates, times, prices, addresses or organizers. Leave a field out when it's unknown.
- Always send \`source_url\` (the page you read) and \`last_verified\` (the date you checked it).
- Send \`external_id\` — a stable ID per event (the same event must always get the same ID) so re-imports are recognized.
- Send a canceled event again with \`"status": "canceled"\` (same external_id/source_url) so reviewers can take it down. Use \`"postponed"\` when the source says so.
- \`image_url\` is only kept for reviewers; images are not downloaded or published without permission.
- \`business\` and \`organization\` must name records already listed on T County Connect; nothing is created from them.
- Community: one of the communities below, or "Outside of T County" with the real \`city\` and \`state\`${c.outsideAccepted ? "" : " (outside-the-county events are currently turned off and will be flagged)"}.

## Fields (JSON keys = CSV columns)

| Field | Required | Type | Notes |
|---|---|---|---|
${fields.map(row).join("\n")}

CSV only: \`recurrence_frequency\`, \`recurrence_interval\`, \`recurrence_until\`, \`recurrence_count\` replace the \`recurrence\` object.

## Categories

${c.categories.length ? c.categories.map((x) => `- ${x.name} (\`${x.slug}\`)`).join("\n") : "- (none yet)"}

## Communities

${c.communities.join(", ")}, Outside of T County

## Example request

\`\`\`bash
curl -X POST "${url}" \\
  -H "Authorization: Bearer $TCC_EVENT_IMPORT_KEY" \\
  -H "Content-Type: application/json" \\
  -H "Idempotency-Key: scan-2026-12-05" \\
  --data @events.json
\`\`\`

\`events.json\`:

\`\`\`json
${JSON.stringify(EXAMPLE_REQUEST, null, 2)}
\`\`\`

## Example success response (201 Created; 200 with "idempotent_replay": true on a retry)

\`\`\`json
${JSON.stringify(EXAMPLE_SUCCESS(c.baseUrl), null, 2)}
\`\`\`

Each result's \`flag\`: ${Object.entries(IMPORT_FLAGS).map(([k, v]) => `\`${k}\` (${v.help})`).join("; ")}
Events with \`status: "invalid"\` are queued for a reviewer to fix — correct the data and send them again (with a new Idempotency-Key).

## Errors

${ERROR_CODES.map(([s, code, why]) => `- **${s} ${code}** — ${why}`).join("\n")}

\`\`\`json
${JSON.stringify(EXAMPLE_ERRORS[0].body, null, 2)}
\`\`\`

## JSON Schema

\`\`\`json
${JSON.stringify(importJsonSchema(url), null, 2)}
\`\`\`

## CSV template

\`\`\`csv
${csvTemplate().trim()}
\`\`\`

## API keys

An administrator creates a key in Admin → Events → Import → API keys (the full key is shown once) and revokes it there. A revoked key gets 401 revoked_key.
`;
}
