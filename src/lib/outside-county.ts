/**
 * "Outside of T County": one reusable option for listings just beyond Tuscarawas County.
 * Pure (safe on server and client).
 *
 * It is NOT a town. A record outside the county keeps its real town in the section's usual town/community field,
 * sets `outsideCounty = true` and stores the state, so listings read "Canton, OH". There is no community landing
 * page for it, and community pages / My T County never include outside records.
 *
 * Each section opts in separately (Admin → Communities → Outside of T County). The business directory and
 * specials/promotions stay local and can't be switched on.
 */
import { COMMUNITIES } from "@/lib/my-t-county-shared";

export const OUTSIDE_COUNTY = "outside";
export const OUTSIDE_COUNTY_LABEL = "Outside of T County";
/** Select value for a Tuscarawas County community that isn't in the list. */
export const OTHER_COMMUNITY = "__other";

export type OutsideSection = "lights" | "events" | "businesses" | "specials";
export const OUTSIDE_SECTIONS: { key: OutsideSection; label: string; help: string; default: boolean; locked?: boolean }[] = [
  { key: "lights", label: "Christmas Lights guide", help: "Displays in surrounding areas can be submitted and appear on the map.", default: true },
  { key: "events", label: "Events", help: "Events just outside the county can be submitted and listed (always marked with their real town and state).", default: false },
  { key: "businesses", label: "Business directory", help: "Kept local: only Tuscarawas County businesses can be listed.", default: false, locked: true },
  { key: "specials", label: "Specials & promotions", help: "Kept local: only Tuscarawas County businesses.", default: false, locked: true },
];
export type OutsideSettings = Record<OutsideSection, boolean>;
export const DEFAULT_OUTSIDE_SETTINGS = Object.fromEntries(OUTSIDE_SECTIONS.map((s) => [s.key, s.default])) as OutsideSettings;
export function normalizeOutsideSettings(v: unknown): OutsideSettings {
  const o = v && typeof v === "object" ? (v as Record<string, unknown>) : {};
  return Object.fromEntries(OUTSIDE_SECTIONS.map((s) => [s.key, s.locked ? false : typeof o[s.key] === "boolean" ? (o[s.key] as boolean) : s.default])) as OutsideSettings;
}

/** US states (postal code + name). Ohio first: most "surrounding areas" are in Ohio. */
export const US_STATES: [string, string][] = [
  ["OH", "Ohio"], ["PA", "Pennsylvania"], ["WV", "West Virginia"], ["AL", "Alabama"], ["AK", "Alaska"], ["AZ", "Arizona"], ["AR", "Arkansas"],
  ["CA", "California"], ["CO", "Colorado"], ["CT", "Connecticut"], ["DE", "Delaware"], ["DC", "District of Columbia"], ["FL", "Florida"],
  ["GA", "Georgia"], ["HI", "Hawaii"], ["ID", "Idaho"], ["IL", "Illinois"], ["IN", "Indiana"], ["IA", "Iowa"], ["KS", "Kansas"],
  ["KY", "Kentucky"], ["LA", "Louisiana"], ["ME", "Maine"], ["MD", "Maryland"], ["MA", "Massachusetts"], ["MI", "Michigan"],
  ["MN", "Minnesota"], ["MS", "Mississippi"], ["MO", "Missouri"], ["MT", "Montana"], ["NE", "Nebraska"], ["NV", "Nevada"],
  ["NH", "New Hampshire"], ["NJ", "New Jersey"], ["NM", "New Mexico"], ["NY", "New York"], ["NC", "North Carolina"], ["ND", "North Dakota"],
  ["OK", "Oklahoma"], ["OR", "Oregon"], ["RI", "Rhode Island"], ["SC", "South Carolina"], ["SD", "South Dakota"], ["TN", "Tennessee"],
  ["TX", "Texas"], ["UT", "Utah"], ["VT", "Vermont"], ["VA", "Virginia"], ["WA", "Washington"], ["WI", "Wisconsin"], ["WY", "Wyoming"],
];
const STATE_CODES = new Set(US_STATES.map(([c]) => c));
export const isStateCode = (v: unknown): v is string => typeof v === "string" && STATE_CODES.has(v);
export const stateName = (code: string | null | undefined) => US_STATES.find(([c]) => c === code)?.[1] ?? code ?? "";

/** Community choices in order: main towns, the other T County communities, then (optionally) Outside of T County last. */
export function communityChoices({ outside = false } = {}): { value: string; label: string }[] {
  const list = COMMUNITIES.map((c) => ({ value: c.name, label: c.name }));
  return outside ? [...list, { value: OUTSIDE_COUNTY, label: OUTSIDE_COUNTY_LABEL }] : list;
}

/** How a place is shown: "Dover" inside the county, "Canton, OH" outside. Never "Outside of T County". */
export function placeLabel(p: { community?: string | null; city?: string | null; outsideCounty?: boolean | null; state?: string | null }): string {
  const town = (p.community ?? p.city ?? "").trim();
  if (!p.outsideCounty) return town;
  return p.state ? `${town}, ${p.state}` : town;
}

/** The T County community a record belongs to (null for outside records, so "Dover, DE" never counts as Dover). */
export const communityCity = (r: { city?: string | null; outsideCounty?: boolean | null }) => (r.outsideCounty ? null : r.city ?? null);

export type CommunityValue = { community: string; outsideCounty: boolean; state: string | null };
export type CommunityError = { error: string; field: string };

/**
 * Reads the community picker's fields (see src/components/public/community-field.tsx). `name` is the base field
 * name: `${name}` (choice), `${name}Other` (other T County community), `${name}OutsideCity`, `${name}State`.
 * `allowOutside` comes from the section's setting; `clean` sanitizes free text.
 */
export function readCommunity(get: (k: string) => string, { name = "community", allowOutside, required = true, clean = (s: string) => s.trim() }: { name?: string; allowOutside: boolean; required?: boolean; clean?: (s: string) => string }): CommunityValue | CommunityError | null {
  const choice = get(name).trim();
  if (choice === OUTSIDE_COUNTY) {
    if (!allowOutside) return { error: "This section only lists places in Tuscarawas County.", field: name };
    const city = clean(get(`${name}OutsideCity`)).slice(0, 80);
    const state = get(`${name}State`).trim().toUpperCase();
    if (city.length < 2) return { error: "Enter the city or town where it is.", field: `${name}OutsideCity` };
    if (!isStateCode(state)) return { error: "Choose the state.", field: `${name}State` };
    return { community: city, outsideCounty: true, state };
  }
  const raw = choice === OTHER_COMMUNITY ? clean(get(`${name}Other`)).slice(0, 80) : choice;
  if (!raw) return required ? { error: "Choose the community.", field: name } : null;
  if (raw.length < 2) return { error: "Enter the community name.", field: choice === OTHER_COMMUNITY ? `${name}Other` : name };
  return { community: raw, outsideCounty: false, state: null };
}
export const isCommunityError = (v: unknown): v is CommunityError => !!v && typeof v === "object" && "error" in v;
