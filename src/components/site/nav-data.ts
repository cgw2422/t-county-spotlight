import { db } from "@/lib/db";
import { lightsSeasonActive } from "@/lib/lights/shared";

export type NavItem = { label: string; href: string; newTab?: boolean };

export const DEFAULT_HEADER_NAV: NavItem[] = [
  { label: "Home", href: "/" },
  { label: "Businesses", href: "/businesses" },
  { label: "Events", href: "/events" },
  { label: "Specials", href: "/specials" },
  { label: "Things to Do", href: "/things-to-do" },
  { label: "Jobs", href: "/jobs" },
  { label: "Articles", href: "/articles" },
];

export const DEFAULT_FOOTER_NAV: NavItem[] = [
  { label: "About", href: "/about" },
  { label: "List Your Business", href: "/list-your-business" },
  { label: "Get Listed", href: "/add-your-business" },
  { label: "Recommend a Business", href: "/recommend-a-business" },
  { label: "Submit an Event", href: "/events/submit" },
  { label: "Newsletter", href: "/subscribe" },
  { label: "Contact", href: "/contact" },
];

/** Phone menu fallback: the header links plus the newsletter signup (grouped under "Community"). */
export const DEFAULT_MOBILE_NAV: NavItem[] = [...DEFAULT_HEADER_NAV, { label: "Newsletter", href: "/subscribe" }];

export async function getMenu(location: "HEADER" | "FOOTER" | "MOBILE"): Promise<NavItem[]> {
  // Christmas decorations with "Seasonal navigation links" on also add the link (e.g. if the admin starts the
  // theme before Nov 1); the Nov 1 – Jan 10 window keeps working on its own either way.
  const { getRequestFestive } = await import("@/lib/seasonal-theme"); // lazy: keeps withSeasonalLinks importable in scripts
  const festive = await getRequestFestive().catch(() => null);
  return withSeasonalLinks(location, await getMenuItems(location), new Date(), !!(festive?.theme === "christmas" && festive.on.navLinks));
}

async function getMenuItems(location: "HEADER" | "FOOTER" | "MOBILE"): Promise<NavItem[]> {
  try {
    const items = await db.menuItem.findMany({ where: { location, isVisible: true, parentId: null }, orderBy: { sortOrder: "asc" } });
    if (items.length) return items.map((i) => ({ label: i.label, href: i.href, newTab: i.openInNewTab }));
  } catch {}
  if (location === "FOOTER") return DEFAULT_FOOTER_NAV;
  if (location === "MOBILE") return DEFAULT_MOBILE_NAV;
  return DEFAULT_HEADER_NAV;
}

export const CHRISTMAS_LIGHTS_LINK: NavItem = { label: "Christmas Lights", href: "/lights/" };

/**
 * Seasonal links added in code (no menu edit needed, gone after the season): Christmas Lights right after
 * "Things to Do" in the header and phone menus from Nov 1 to Jan 10 (the footer's Explore column lists the header
 * links, so it appears there too). Skipped when a menu already links to /lights/.
 */
export function withSeasonalLinks(location: "HEADER" | "FOOTER" | "MOBILE", items: NavItem[], now = new Date(), force = false): NavItem[] {
  if (location === "FOOTER" || !(force || lightsSeasonActive(now))) return items;
  if (items.some((i) => i.href.replace(/\/$/, "") === "/lights")) return items;
  const at = items.findIndex((i) => i.href.replace(/\/$/, "") === "/things-to-do");
  const out = [...items];
  out.splice(at >= 0 ? at + 1 : out.length, 0, CHRISTMAS_LIGHTS_LINK);
  return out;
}
