/**
 * Festive (holiday) themes: a decoration layer on top of the seasonal color themes in ./seasons.ts.
 * Pure — safe on server, client and in unit tests.
 *
 * Stored inside the same `seasonalThemes` setting (draft → publish → preview) as `config.festive`. When the
 * festive theme is off or outside its dates, nothing about it renders: the root layout sets no
 * `data-festive` attribute, so every decoration, color and animation disappears with no code change.
 *
 * Registry: all twelve themes the site may eventually use. The four seasons are the existing color themes;
 * Christmas is the first holiday with decorations. The other holidays are listed (so dates and settings have a
 * home) but are not selectable until their decorations exist.
 */
import { formatMonthDay, isValidMonthDay, nyMonthDay, type MonthDay } from "./month-day";

export const HOLIDAYS = ["christmas", "new_years", "valentines", "easter", "memorial_day", "fourth_of_july", "halloween", "thanksgiving"] as const;
export type Holiday = (typeof HOLIDAYS)[number];
export const isHoliday = (v: unknown): v is Holiday => typeof v === "string" && (HOLIDAYS as readonly string[]).includes(v);

export type ThemeInfo = { key: string; label: string; kind: "holiday" | "season"; available: boolean; note?: string };
/** Every seasonal theme, in calendar order of first use. `available` = decorations implemented. */
export const THEME_REGISTRY: ThemeInfo[] = [
  { key: "new_years", label: "New Year's", kind: "holiday", available: false },
  { key: "valentines", label: "Valentine's Day", kind: "holiday", available: false },
  { key: "easter", label: "Easter", kind: "holiday", available: false, note: "Easter's date moves each year; set the dates each spring." },
  { key: "memorial_day", label: "Memorial Day", kind: "holiday", available: false },
  { key: "fourth_of_july", label: "Fourth of July", kind: "holiday", available: false },
  { key: "halloween", label: "Halloween", kind: "holiday", available: false },
  { key: "thanksgiving", label: "Thanksgiving", kind: "holiday", available: false },
  { key: "christmas", label: "Christmas", kind: "holiday", available: true },
  { key: "spring", label: "Spring", kind: "season", available: true },
  { key: "summer", label: "Summer", kind: "season", available: true },
  { key: "fall", label: "Fall", kind: "season", available: true },
  { key: "winter", label: "Winter", kind: "season", available: true },
];
export const HOLIDAY_LABEL = Object.fromEntries(THEME_REGISTRY.filter((t) => t.kind === "holiday").map((t) => [t.key, t.label])) as Record<Holiday, string>;
export const holidayAvailable = (h: Holiday) => THEME_REGISTRY.some((t) => t.key === h && t.available);

/** Default yearly window per holiday (start/end inclusive; may wrap past New Year). */
export const DEFAULT_WINDOWS: Record<Holiday, { start: MonthDay; end: MonthDay }> = {
  christmas: { start: { month: 11, day: 20 }, end: { month: 1, day: 6 } },
  new_years: { start: { month: 12, day: 30 }, end: { month: 1, day: 2 } },
  valentines: { start: { month: 2, day: 1 }, end: { month: 2, day: 14 } },
  easter: { start: { month: 3, day: 25 }, end: { month: 4, day: 21 } },
  memorial_day: { start: { month: 5, day: 20 }, end: { month: 5, day: 31 } },
  fourth_of_july: { start: { month: 6, day: 25 }, end: { month: 7, day: 5 } },
  halloween: { start: { month: 10, day: 1 }, end: { month: 10, day: 31 } },
  thanksgiving: { start: { month: 11, day: 15 }, end: { month: 11, day: 30 } },
};

export const INTENSITIES = ["subtle", "festive", "full"] as const;
export type Intensity = (typeof INTENSITIES)[number];
export const INTENSITY_LABEL: Record<Intensity, string> = { subtle: "Subtle", festive: "Festive", full: "Full" };
export const INTENSITY_HELP: Record<Intensity, string> = {
  subtle: "Light strand, logo accent, accent colors and the footer message. No snow; decorations stay small.",
  festive: "Everything you turn on below, at a comfortable size. Recommended.",
  full: "Bigger garland and ornaments and a little more snow.",
};

/** Individual decorations (every one can be switched off). Order = admin order. */
export const ELEMENTS = [
  "lightStrand", "twinkle", "logoAccent", "snowfall", "accentColors", "dividers", "heroDecor", "footerDecor", "footerMessage", "homePromo", "navLinks",
] as const;
export type Element = (typeof ELEMENTS)[number];
export const ELEMENT_LABEL: Record<Element, string> = {
  lightStrand: "Sitewide Christmas light strand",
  twinkle: "Animated Christmas lights",
  logoAccent: "Festive logo accent",
  snowfall: "Snowfall animation",
  accentColors: "Seasonal accent colors",
  dividers: "Decorative section dividers",
  heroDecor: "Festive hero decorations",
  footerDecor: "Christmas footer decorations",
  footerMessage: "Christmas footer message",
  homePromo: "Homepage Christmas promotion",
  navLinks: "Seasonal navigation links",
};
export const ELEMENT_HELP: Record<Element, string> = {
  lightStrand: "Colored bulbs along the top of the site header (same strand as the Christmas Lights map).",
  twinkle: "A slow glow on the bulbs. Never flashes; off for visitors who prefer reduced motion.",
  logoAccent: "A small Santa hat over the header logo. The logo file itself is never changed.",
  snowfall: "Gentle snow in the homepage hero and footer. Off for visitors who prefer reduced motion.",
  accentColors: "Christmas red, evergreen and warm gold accents on links, eyebrows and highlights.",
  dividers: "Evergreen garland dividers between homepage sections.",
  heroDecor: "Garland and hanging ornaments in the homepage hero.",
  footerDecor: "Garland and snow along the top of the footer.",
  footerMessage: "The footer message below.",
  homePromo: "A Christmas Lights banner near the top of the homepage (explore the map, submit a display).",
  navLinks: "Christmas Lights link in the main navigation and footer.",
};
/** Elements that are left out at the Subtle level even when switched on. */
export const SUBTLE_SKIPS: Element[] = ["snowfall", "heroDecor", "dividers"];

export type FestivePromo = { eyebrow: string; title: string; text: string; ctaLabel: string; ctaHref: string; secondaryLabel: string; secondaryHref: string };
export type FestiveMode = "scheduled" | "on" | "off";
export type FestiveConfig = {
  enabled: boolean;
  theme: Holiday;
  /** scheduled = by the dates below; on/off = manual override of the schedule */
  mode: FestiveMode;
  start: MonthDay;
  end: MonthDay;
  intensity: Intensity;
  elements: Record<Element, boolean>;
  promo: FestivePromo;
  footerMessage: string;
};

export const DEFAULT_PROMO: FestivePromo = {
  eyebrow: "T County Christmas Lights",
  title: "Find the best Christmas lights in T County",
  text: "Explore the interactive map of light displays in Tuscarawas County and surrounding areas, plan a driving tour and vote for your favorites.",
  ctaLabel: "Explore the Lights Map",
  ctaHref: "/lights/",
  secondaryLabel: "Submit a display",
  secondaryHref: "/lights/submit/",
};
/** The first default promo text (saved with earlier settings): replaced by the current default. */
const LEGACY_PROMO_TEXT = "Explore the interactive map of light displays across Tuscarawas County, plan a driving tour and vote for your favorites.";
export const DEFAULT_FOOTER_MESSAGE = "Merry Christmas from T County Connect";

export const DEFAULT_FESTIVE: FestiveConfig = {
  enabled: false,
  theme: "christmas",
  mode: "scheduled",
  start: DEFAULT_WINDOWS.christmas.start,
  end: DEFAULT_WINDOWS.christmas.end,
  intensity: "festive",
  elements: Object.fromEntries(ELEMENTS.map((e) => [e, true])) as Record<Element, boolean>,
  promo: DEFAULT_PROMO,
  footerMessage: DEFAULT_FOOTER_MESSAGE,
};

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const str = (v: unknown, max: number, def: string) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : def);

/** Internal paths ("/lights/") or http(s) URLs only. */
export function safeHref(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const t = v.trim();
  if (!t) return null;
  if (t.startsWith("/") && !t.startsWith("//") && !/[\s<>"]/.test(t) && t.length <= 300) return t;
  try { const u = new URL(t); return /^https?:$/.test(u.protocol) && t.length <= 500 ? u.toString() : null; } catch { return null; }
}

const md = (v: unknown, def: MonthDay): MonthDay => {
  const o = obj(v);
  const x = { month: Number(o.month), day: Number(o.day) };
  return isValidMonthDay(x) ? x : def;
};

export function normalizeFestive(v: unknown): FestiveConfig {
  const c = obj(v);
  const theme = isHoliday(c.theme) && holidayAvailable(c.theme) ? c.theme : DEFAULT_FESTIVE.theme;
  const el = obj(c.elements);
  const p = obj(c.promo);
  const href = (x: unknown, def: string) => (x === "" ? "" : safeHref(x) ?? def);
  return {
    enabled: c.enabled === true,
    theme,
    mode: c.mode === "on" || c.mode === "off" ? c.mode : "scheduled",
    start: md(c.start, DEFAULT_WINDOWS[theme].start),
    end: md(c.end, DEFAULT_WINDOWS[theme].end),
    intensity: (INTENSITIES as readonly string[]).includes(c.intensity as string) ? (c.intensity as Intensity) : "festive",
    elements: Object.fromEntries(ELEMENTS.map((e) => [e, el[e] !== false])) as Record<Element, boolean>,
    promo: {
      eyebrow: str(p.eyebrow, 60, DEFAULT_PROMO.eyebrow),
      title: str(p.title, 90, DEFAULT_PROMO.title),
      text: p.text === LEGACY_PROMO_TEXT ? DEFAULT_PROMO.text : str(p.text, 240, DEFAULT_PROMO.text),
      ctaLabel: str(p.ctaLabel, 40, DEFAULT_PROMO.ctaLabel),
      ctaHref: href(p.ctaHref, DEFAULT_PROMO.ctaHref) || DEFAULT_PROMO.ctaHref,
      secondaryLabel: typeof p.secondaryLabel === "string" ? p.secondaryLabel.trim().slice(0, 40) : DEFAULT_PROMO.secondaryLabel,
      secondaryHref: href(p.secondaryHref, DEFAULT_PROMO.secondaryHref),
    },
    footerMessage: str(c.footerMessage, 80, DEFAULT_FOOTER_MESSAGE),
  };
}

/** Is `now` (New York calendar day) inside the yearly window? Handles windows that wrap past New Year. */
export function inWindow(start: MonthDay, end: MonthDay, now: Date = new Date()) {
  const k = (x: MonthDay) => x.month * 100 + x.day;
  const t = k(nyMonthDay(now));
  return k(start) <= k(end) ? t >= k(start) && t <= k(end) : t >= k(start) || t <= k(end);
}

export const windowText = (c: Pick<FestiveConfig, "start" | "end">) => `${formatMonthDay(c.start)} – ${formatMonthDay(c.end)}`;

/** What the site should render for this config right now. */
export type ActiveFestive = {
  theme: Holiday;
  intensity: Intensity;
  /** effective elements (Subtle drops the bigger pieces) */
  on: Record<Element, boolean>;
  promo: FestivePromo;
  footerMessage: string;
};

export function activeFestive(config: FestiveConfig | null | undefined, now: Date = new Date(), force = false): ActiveFestive | null {
  if (!config) return null;
  if (!force) {
    if (!config.enabled || config.mode === "off") return null;
    if (config.mode === "scheduled" && !inWindow(config.start, config.end, now)) return null;
  }
  if (!holidayAvailable(config.theme)) return null;
  const on = { ...config.elements };
  if (config.intensity === "subtle") for (const e of SUBTLE_SKIPS) on[e] = false;
  if (!on.lightStrand) on.twinkle = false;
  return { theme: config.theme, intensity: config.intensity, on, promo: config.promo, footerMessage: config.footerMessage };
}

/** Plain-language status line for the admin. */
export function festiveStatus(c: FestiveConfig, now: Date = new Date()): string {
  const label = HOLIDAY_LABEL[c.theme];
  if (!c.enabled) return `${label} decorations off`;
  if (c.mode === "on") return `${label} decorations on (manual override)`;
  if (c.mode === "off") return `${label} decorations off (manual override)`;
  return inWindow(c.start, c.end, now) ? `${label} decorations on (scheduled ${windowText(c)})` : `${label} decorations scheduled for ${windowText(c)}; off today`;
}

/** Space-separated element list for `<html data-festive-fx>` (CSS hooks). */
export const fxAttr = (f: ActiveFestive) => ELEMENTS.filter((e) => f.on[e]).join(" ");
