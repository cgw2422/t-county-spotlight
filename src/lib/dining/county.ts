/**
 * Is a restaurant physically in Tuscarawas County? Checked from its coordinates, never from its mailing address
 * (several post offices serve addresses across the county line).
 *
 * Boundary: US Census Bureau cartographic boundary for Tuscarawas County, Ohio (GEOID 39157), generalized. Because
 * it is generalized, points within BORDER_KM of the line are reported as "border" and need a person to confirm.
 */
export const COUNTY_BOUNDARY: [number, number][] = [
  [-81.649199, 40.635106], [-81.317739, 40.651579], [-81.321659, 40.566648], [-81.264744, 40.565042],
  [-81.269951, 40.433486], [-81.275319, 40.303434], [-81.334601, 40.304316], [-81.338057, 40.214253],
  [-81.622683, 40.221308], [-81.61603, 40.368118], [-81.712288, 40.370804], [-81.709132, 40.444775],
  [-81.669654, 40.443866], [-81.649199, 40.635106],
];
export const BORDER_KM = 1.5;
/** Rough center, for "anywhere in the county" map views. */
export const COUNTY_CENTER = { lat: 40.44, lng: -81.47 };

export type CountyCheck = "inside" | "border" | "outside" | "unknown";
export const COUNTY_CHECK_LABEL: Record<CountyCheck, string> = {
  inside: "Inside Tuscarawas County (by map location)",
  border: "Near the county line: confirm manually",
  outside: "Outside Tuscarawas County",
  unknown: "Location not checked (no map coordinates)",
};

function inside(lng: number, lat: number, ring: [number, number][]) {
  let c = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if ((yi > lat) !== (yj > lat) && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}

/** Shortest distance from a point to the boundary, in km (equirectangular; fine at county scale). */
function edgeKm(lng: number, lat: number, ring: [number, number][]) {
  const kx = 111.32 * Math.cos((lat * Math.PI) / 180), ky = 110.57;
  let best = Infinity;
  for (let i = 0; i < ring.length - 1; i++) {
    const ax = (ring[i][0] - lng) * kx, ay = (ring[i][1] - lat) * ky, bx = (ring[i + 1][0] - lng) * kx, by = (ring[i + 1][1] - lat) * ky;
    const dx = bx - ax, dy = by - ay, len = dx * dx + dy * dy;
    const t = len ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len)) : 0;
    best = Math.min(best, Math.hypot(ax + t * dx, ay + t * dy));
  }
  return best;
}

export function countyCheck(lat: number | null | undefined, lng: number | null | undefined): CountyCheck {
  if (typeof lat !== "number" || typeof lng !== "number" || !Number.isFinite(lat) || !Number.isFinite(lng)) return "unknown";
  const near = edgeKm(lng, lat, COUNTY_BOUNDARY) <= BORDER_KM;
  if (near) return "border";
  return inside(lng, lat, COUNTY_BOUNDARY) ? "inside" : "outside";
}

/** Great-circle distance in miles. */
export function milesBetween(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const R = 3958.8, toR = (d: number) => (d * Math.PI) / 180;
  const dLat = toR(b.lat - a.lat), dLng = toR(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toR(a.lat)) * Math.cos(toR(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
