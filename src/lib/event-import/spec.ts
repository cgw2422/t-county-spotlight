/**
 * Event importer: the field list, flags and examples shared by the import service, the API, the admin screens and
 * the documentation page. Pure data, safe for client components. One definition = docs, CSV template and parser
 * can never drift apart.
 */

export const IMPORT_API_VERSION = "1";
export const IMPORT_API_PATH = "/api/v1/events/import/";
/** Most events accepted in one CSV/JSON file or API request. */
export const MAX_EVENTS_PER_IMPORT = 200;
/** Largest API request body / uploaded file. */
export const MAX_IMPORT_BYTES = 1_000_000;
/** API rate limits per key. */
export const API_RATE = { perMinute: 10, perHour: 120 } as const;

export type FieldType = "text" | "longtext" | "date" | "time" | "boolean" | "url" | "number" | "enum" | "object";

export type ImportField = {
  /** JSON key and CSV column. */
  key: string;
  label: string;
  type: FieldType;
  required?: boolean;
  /** How it lands on the calendar (docs). */
  help: string;
  example?: string;
  values?: readonly string[];
  /** Other accepted names (JSON keys or CSV headers, compared case-insensitively ignoring spaces/dashes). */
  aliases?: readonly string[];
  /** Not a CSV column (JSON/API only). */
  jsonOnly?: boolean;
  /** CSV only (flattened JSON object). */
  csvOnly?: boolean;
};

export const EVENT_STATUSES = ["scheduled", "canceled", "postponed"] as const;
export const RECURRENCE_FREQUENCIES = ["daily", "weekly", "monthly"] as const;

export const IMPORT_FIELDS: ImportField[] = [
  { key: "external_id", label: "External ID", type: "text", help: "Your own stable ID for this event (e.g. from the source site). Lets re-imports be recognized as the same event.", example: "visit-tusc-2291", aliases: ["id", "source_id", "uid"] },
  { key: "title", label: "Event name", type: "text", required: true, help: "The event's name as the organizer writes it. 3–200 characters.", example: "Dover Holiday Parade", aliases: ["name", "event_name", "event"] },
  { key: "short_description", label: "Short description", type: "text", help: "One or two sentences. Used as the event description when no full description is sent.", example: "Floats, bands and Santa on Factory Street.", aliases: ["summary", "excerpt"] },
  { key: "description", label: "Full description", type: "longtext", help: "Plain text (blank lines separate paragraphs) or simple HTML. Up to 20,000 characters. Scripts and styles are removed.", example: "Line-up starts at 5:30 PM…", aliases: ["full_description", "details", "body"] },
  { key: "start_date", label: "Start date", type: "date", required: true, help: "YYYY-MM-DD (MM/DD/YYYY is also read). Eastern Time.", example: "2026-12-12", aliases: ["date", "startdate"] },
  { key: "start_time", label: "Start time", type: "time", help: "Required unless all_day is true. 24-hour HH:MM or 12-hour like 6:30 PM. Eastern Time (America/New_York).", example: "18:00", aliases: ["time", "starttime"] },
  { key: "end_date", label: "End date", type: "date", help: "For events that run past the start day. Defaults to the start date when only end_time is given.", example: "2026-12-12", aliases: ["enddate"] },
  { key: "end_time", label: "End time", type: "time", help: "Eastern Time. Must be after the start.", example: "20:00", aliases: ["endtime"] },
  { key: "all_day", label: "All day", type: "boolean", help: "true/false (yes/no, 1/0). All-day events don't need times.", example: "false", aliases: ["allday", "is_all_day"] },
  { key: "venue", label: "Venue / location name", type: "text", help: "Place name, e.g. a park, church or hall.", example: "Downtown Dover", aliases: ["location", "location_name", "place"] },
  { key: "address", label: "Street address", type: "text", help: "Street address only (city, state and ZIP have their own fields).", example: "Factory St & 3rd St", aliases: ["street", "street_address"] },
  { key: "city", label: "City / town", type: "text", help: "The town. For Tuscarawas County events this is matched to the community list.", example: "Dover", aliases: ["town"] },
  { key: "state", label: "State", type: "text", help: "Two-letter code or state name. Defaults to OH for Tuscarawas County communities.", example: "OH" },
  { key: "zip", label: "ZIP code", type: "text", help: "5-digit ZIP (or ZIP+4).", example: "44622", aliases: ["zip_code", "postal_code", "zipcode"] },
  { key: "community", label: "Community", type: "text", help: "A Tuscarawas County community from the list below, or “Outside of T County” (then city and state are required). When blank, the city is used.", example: "Dover", aliases: ["community_name"] },
  { key: "category", label: "Category", type: "text", help: "An event category name or slug from the list below. Unknown categories are left for an admin to pick.", example: "Festivals & Fairs", aliases: ["category_name", "type"] },
  { key: "organizer", label: "Organizer", type: "text", help: "Who is putting on the event.", example: "Dover Chamber of Commerce", aliases: ["host", "organizer_name"] },
  { key: "business", label: "Associated business", type: "text", help: "Name or site slug of a business already listed on T County Connect. Never creates a business; unmatched names are left for an admin.", example: "Dover Hardware", aliases: ["business_name", "business_slug"] },
  { key: "organization", label: "Associated church or nonprofit", type: "text", help: "Name or site slug of a church or nonprofit already listed. Never creates one.", example: "First Presbyterian Church of Dover", aliases: ["organization_name", "church", "nonprofit", "organization_slug"] },
  { key: "is_free", label: "Free", type: "boolean", help: "true when admission is free; false when it costs money. Leave out when unknown.", example: "true", aliases: ["free"] },
  { key: "admission_price", label: "Admission price", type: "text", help: "Price as text, e.g. “$5 adults, kids free”. Implies is_free = false unless it says free.", example: "$5", aliases: ["price", "cost", "admission"] },
  { key: "official_url", label: "Official event URL", type: "url", help: "The organizer's page for the event. Shown as “Event website”.", example: "https://www.example.org/parade", aliases: ["url", "website", "event_url"] },
  { key: "ticket_url", label: "Registration / ticket URL", type: "url", help: "Where to buy tickets or register.", example: "https://tickets.example.org/parade", aliases: ["registration_url", "tickets_url", "register_url"] },
  { key: "source_url", label: "Original source URL", type: "url", help: "The page the details were taken from. Admin-only; used to spot re-imports and changes.", example: "https://www.example.org/calendar/parade", aliases: ["source", "source_link"] },
  { key: "image_url", label: "Image URL", type: "url", help: "Kept for the reviewer only. Images are never downloaded or published unless an admin confirms permission to use them.", example: "https://www.example.org/parade.jpg", aliases: ["image", "photo_url"] },
  { key: "status", label: "Event status", type: "enum", values: EVENT_STATUSES, help: "scheduled (default), canceled or postponed. Canceled events are matched against the calendar for an admin to unpublish.", example: "scheduled", aliases: ["event_status"] },
  { key: "recurrence", label: "Recurrence", type: "object", jsonOnly: true, help: "Repeating events: { \"frequency\": \"daily|weekly|monthly\", \"interval\": 1, \"until\": \"YYYY-MM-DD\", \"count\": n }. Weekly repeats on the start date's weekday; monthly on the same date.", example: "{\"frequency\":\"weekly\",\"interval\":1,\"until\":\"2027-03-27\"}" },
  { key: "recurrence_frequency", label: "Repeats", type: "enum", values: RECURRENCE_FREQUENCIES, csvOnly: true, help: "CSV version of recurrence.frequency.", example: "weekly", aliases: ["frequency", "repeats"] },
  { key: "recurrence_interval", label: "Repeat every", type: "number", csvOnly: true, help: "CSV version of recurrence.interval (1 = every week, 2 = every other week…). Default 1.", example: "1", aliases: ["interval"] },
  { key: "recurrence_until", label: "Repeat until", type: "date", csvOnly: true, help: "CSV version of recurrence.until (last date, YYYY-MM-DD).", example: "2027-03-27", aliases: ["until", "repeat_until"] },
  { key: "recurrence_count", label: "Number of times", type: "number", csvOnly: true, help: "CSV version of recurrence.count (alternative to until).", example: "", aliases: ["count"] },
  { key: "recurrence_notes", label: "Recurrence notes", type: "text", help: "Free-text schedule when it doesn't fit the pattern above (e.g. “first and third Saturdays”). Shown to the reviewer.", example: "", aliases: ["schedule_notes", "recurring_info"] },
  { key: "last_verified", label: "Date last verified", type: "date", help: "When the details were last checked against the source (YYYY-MM-DD).", example: "2026-12-01", aliases: ["last_verified_at", "verified", "date_last_verified"] },
];

export const CSV_COLUMNS = IMPORT_FIELDS.filter((f) => !f.jsonOnly).map((f) => f.key);

/** Review flags, most serious first. */
export const IMPORT_FLAGS = {
  invalid: { label: "Validation errors", short: "Invalid", tone: "red", help: "Required information is missing or wrong. Fix it before approving." },
  canceled: { label: "Canceled", short: "Canceled", tone: "red", help: "The source says this event is canceled." },
  duplicate: { label: "Duplicate", short: "Duplicate", tone: "amber", help: "Already on the calendar or in the queue with the same details." },
  update: { label: "Changed details", short: "Changed", tone: "blue", help: "Looks like an event already on the calendar with a new date, time or details." },
  possible_duplicate: { label: "Possible duplicate", short: "Possible dup.", tone: "amber", help: "Similar to an existing or queued event. Check before approving." },
  needs_info: { label: "Missing information", short: "Needs info", tone: "gray", help: "Can be approved, but recommended details are missing." },
  ready: { label: "Ready", short: "Ready", tone: "green", help: "Valid, no duplicates found." },
} as const;
export type ImportFlag = keyof typeof IMPORT_FLAGS;
export const FLAG_ORDER = Object.keys(IMPORT_FLAGS) as ImportFlag[];
export const isImportFlag = (v: unknown): v is ImportFlag => typeof v === "string" && v in IMPORT_FLAGS;

/** Three example events (used by the docs page, the downloadable JSON example and the CSV template). */
export const EXAMPLE_EVENTS: Record<string, unknown>[] = [
  {
    external_id: "dover-parade-2026",
    title: "Dover Holiday Parade",
    short_description: "Floats, marching bands and Santa on Factory Street.",
    description: "The annual parade steps off at 6 PM.\n\nBring a canned food donation for the local food pantry.",
    start_date: "2026-12-12",
    start_time: "18:00",
    end_time: "19:30",
    venue: "Downtown Dover",
    address: "Factory St & W 3rd St",
    city: "Dover",
    state: "OH",
    zip: "44622",
    community: "Dover",
    category: "Festivals & Fairs",
    organizer: "Dover Chamber of Commerce",
    is_free: true,
    official_url: "https://www.example.org/dover-parade",
    source_url: "https://www.example.org/calendar/dover-parade",
    last_verified: "2026-12-01",
  },
  {
    external_id: "sugarcreek-quilt-2027",
    title: "Winter Quilt Show",
    short_description: "Hand-made quilts from local Amish and Mennonite quilters.",
    start_date: "2027-01-16",
    end_date: "2027-01-17",
    all_day: true,
    venue: "Sugarcreek Village Hall",
    address: "410 S Broadway St",
    city: "Sugarcreek",
    state: "OH",
    zip: "44681",
    category: "Arts & Culture",
    organizer: "Sugarcreek Quilters Guild",
    organization: "Sugarcreek Quilters Guild",
    is_free: false,
    admission_price: "$5, children under 12 free",
    ticket_url: "https://www.example.org/quilt-show/tickets",
    source_url: "https://www.example.org/quilt-show",
    last_verified: "2026-12-05",
  },
  {
    external_id: "np-library-storytime",
    title: "Saturday Story Time",
    description: "Stories, songs and a craft for kids ages 3–7.",
    start_date: "2027-01-09",
    start_time: "10:30 AM",
    end_time: "11:15 AM",
    venue: "Tuscarawas County Public Library",
    address: "121 Fair Ave NW",
    city: "New Philadelphia",
    state: "OH",
    zip: "44663",
    category: "Family & Kids",
    organizer: "Tuscarawas County Public Library",
    is_free: true,
    recurrence: { frequency: "weekly", interval: 1, until: "2027-03-27" },
    source_url: "https://www.example.org/library/story-time",
    status: "scheduled",
  },
];

export const EXAMPLE_REQUEST = { source: { name: "Weekly AI event scan", url: "https://www.example.org/calendar", notes: "Collected 2026-12-05" }, events: EXAMPLE_EVENTS };

/** CSV template: the header plus the three example rows (recurrence flattened to the recurrence_* columns). */
export function csvTemplate(): string {
  const cell = (v: unknown) => {
    const s = v == null ? "" : String(v);
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const rows = EXAMPLE_EVENTS.map((e) => {
    const r = (e.recurrence ?? {}) as Record<string, unknown>;
    const flat: Record<string, unknown> = { ...e, recurrence_frequency: r.frequency, recurrence_interval: r.interval, recurrence_until: r.until, recurrence_count: r.count };
    return CSV_COLUMNS.map((k) => cell(flat[k])).join(",");
  });
  return [CSV_COLUMNS.join(","), ...rows].join("\r\n") + "\r\n";
}

/** Canonical key for an incoming JSON key or CSV header ("Start Date" → start_date; aliases → canonical). */
const KEY_INDEX = new Map<string, string>();
const squash = (k: string) => k.trim().toLowerCase().replace(/[\s\-.]+/g, "_").replace(/[^a-z0-9_]/g, "");
for (const f of IMPORT_FIELDS) {
  KEY_INDEX.set(squash(f.key), f.key);
  KEY_INDEX.set(squash(f.key).replace(/_/g, ""), f.key);
  for (const a of f.aliases ?? []) { KEY_INDEX.set(squash(a), f.key); KEY_INDEX.set(squash(a).replace(/_/g, ""), f.key); }
}
export function canonicalKey(k: string): string | null {
  const s = squash(k);
  return KEY_INDEX.get(s) ?? KEY_INDEX.get(s.replace(/_/g, "")) ?? null;
}

/** JSON Schema (draft 2020-12) of an API request body — generated from IMPORT_FIELDS. */
export function importJsonSchema(apiUrl: string) {
  const prop = (f: ImportField): Record<string, unknown> => {
    const base = { description: f.help };
    switch (f.type) {
      case "boolean": return { ...base, type: ["boolean", "string"], examples: [true] };
      case "date": return { ...base, type: "string", examples: [f.example], pattern: "^\\d{4}-\\d{2}-\\d{2}$" };
      case "time": return { ...base, type: "string", examples: ["18:00", "6:30 PM"] };
      case "url": return { ...base, type: "string", format: "uri", maxLength: 2000 };
      case "enum": return { ...base, type: "string", enum: f.values };
      case "object": return {
        ...base, type: "object", additionalProperties: false,
        properties: { frequency: { type: "string", enum: RECURRENCE_FREQUENCIES }, interval: { type: "integer", minimum: 1, maximum: 52, default: 1 }, until: { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$" }, count: { type: "integer", minimum: 1, maximum: 500 } },
        required: ["frequency"],
      };
      default: return { ...base, type: "string", ...(f.key === "title" ? { minLength: 3, maxLength: 200 } : f.type === "longtext" ? { maxLength: 20000 } : { maxLength: 500 }) };
    }
  };
  const fields = IMPORT_FIELDS.filter((f) => !f.csvOnly);
  return {
    $schema: "https://json-schema.org/draft/2020-12/schema",
    $id: `${apiUrl}#schema-v${IMPORT_API_VERSION}`,
    title: "T County Connect event import request (v1)",
    type: "object",
    required: ["events"],
    properties: {
      source: { type: "object", description: "Where this batch came from (shown in the import history).", properties: { name: { type: "string", maxLength: 150 }, url: { type: "string", format: "uri" }, notes: { type: "string", maxLength: 1000 } } },
      events: {
        type: "array", minItems: 1, maxItems: MAX_EVENTS_PER_IMPORT,
        items: {
          type: "object",
          required: fields.filter((f) => f.required).map((f) => f.key),
          properties: Object.fromEntries(fields.map((f) => [f.key, prop(f)])),
          description: "start_time is required unless all_day is true. Unknown fields are ignored and reported.",
        },
      },
    },
  };
}
