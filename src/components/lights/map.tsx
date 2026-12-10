"use client";
import { useEffect, useRef } from "react";
import type * as Leaflet from "leaflet";
import "leaflet/dist/leaflet.css";

/**
 * Leaflet map with free OpenStreetMap tiles (no API key or usage fees). NEXT_PUBLIC_MAP_TILE_URL /
 * NEXT_PUBLIC_MAP_TILE_ATTRIBUTION can point it at another tile provider later. Leaflet loads only in the browser.
 */
export const TILE_URL = process.env.NEXT_PUBLIC_MAP_TILE_URL || "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
export const TILE_ATTRIBUTION = process.env.NEXT_PUBLIC_MAP_TILE_ATTRIBUTION || '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';
/** Tuscarawas County */
export const COUNTY_CENTER: [number, number] = [40.44, -81.47];
/** The county's extent (south-west, north-east): the default view when there are no pins to frame. */
export const COUNTY_BOUNDS: [[number, number], [number, number]] = [[40.21, -81.72], [40.67, -81.08]];

export type MapPoint = { id: string; lat: number; lng: number; name: string; emoji: string; featured?: boolean };

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

function pinIcon(L: typeof Leaflet, p: MapPoint, opts: { selected: boolean; stop: number | null }) {
  const cls = ["tcl-pin", p.featured ? "tcl-pin--featured" : "", opts.selected ? "tcl-pin--selected" : "", opts.stop ? "tcl-pin--stop" : ""].join(" ");
  return L.divIcon({
    className: "tcl-pin-wrap",
    html: `<span class="${cls}" aria-hidden="true">${opts.stop ? `<b>${opts.stop}</b>` : `<i>${p.emoji}</i>`}</span>`,
    iconSize: [36, 36], iconAnchor: [18, 34], popupAnchor: [0, -30],
  });
}

/** Displays map: pins (numbered when in the tour), the tour route line, tap a pin to select. */
export function LightsMap({ points, selectedId, tourIds = [], onSelect, className = "h-[60vh]", fitKey, preview = false, label = "Map of Christmas light displays" }: {
  points: MapPoint[]; label?: string; selectedId?: string | null; tourIds?: string[]; onSelect?: (id: string) => void; className?: string; fitKey?: string;
  /** Small preview on phones: dragging and zooming are off so the page scrolls normally over it. */
  preview?: boolean;
}) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<Leaflet.Map | null>(null);
  const lib = useRef<typeof Leaflet | null>(null);
  const layer = useRef<Leaflet.LayerGroup | null>(null);
  const markers = useRef(new Map<string, Leaflet.Marker>());
  const onSelectRef = useRef(onSelect);
  useEffect(() => { onSelectRef.current = onSelect; });
  const ready = useRef<Promise<void> | null>(null);

  useEffect(() => {
    let cancelled = false;
    ready.current = import("leaflet").then((mod) => {
      const L = (mod as unknown as { default?: typeof Leaflet }).default ?? (mod as unknown as typeof Leaflet);
      if (cancelled || !el.current || map.current) return;
      lib.current = L;
      map.current = L.map(el.current, { scrollWheelZoom: false, zoomControl: true, attributionControl: true }).fitBounds(COUNTY_BOUNDS);
      L.tileLayer(TILE_URL, { maxZoom: 19, attribution: TILE_ATTRIBUTION }).addTo(map.current);
      layer.current = L.layerGroup().addTo(map.current);
      // Scroll-zoom only after the visitor taps/clicks the map (page scrolling stays smooth on phones).
      map.current.once("focus click", () => map.current?.scrollWheelZoom.enable());
    });
    const pins = markers.current;
    return () => { cancelled = true; map.current?.remove(); map.current = null; pins.clear(); };
  }, []);

  useEffect(() => {
    let off = false;
    (ready.current ?? Promise.resolve()).then(() => {
      const m = map.current;
      if (off || !m) return;
      for (const h of [m.dragging, m.touchZoom, m.doubleClickZoom, m.boxZoom, m.keyboard]) { if (preview) h.disable(); else h.enable(); }
    });
    return () => { off = true; };
  }, [preview]);

  // Pins and the tour line.
  useEffect(() => {
    let off = false;
    (ready.current ?? Promise.resolve()).then(() => {
      const L = lib.current, m = map.current, g = layer.current;
      if (off || !L || !m || !g) return;
      g.clearLayers();
      markers.current.clear();
      const stopNo = new Map(tourIds.map((id, i) => [id, i + 1]));
      for (const p of points) {
        const mk = L.marker([p.lat, p.lng], { icon: pinIcon(L, p, { selected: p.id === selectedId, stop: stopNo.get(p.id) ?? null }), title: p.name, alt: p.name, keyboard: true, riseOnHover: true, zIndexOffset: p.id === selectedId ? 1000 : stopNo.has(p.id) ? 500 : 0 })
          .bindTooltip(esc(p.name), { direction: "top", offset: [0, -28] })
          .on("click keypress", () => onSelectRef.current?.(p.id));
        mk.addTo(g);
        markers.current.set(p.id, mk);
      }
      const route = tourIds.map((id) => points.find((p) => p.id === id)).filter((p): p is MapPoint => !!p);
      if (route.length > 1) L.polyline(route.map((p) => [p.lat, p.lng]), { color: "#c8102e", weight: 4, opacity: 0.75, dashArray: "8 8" }).addTo(g);
    });
    return () => { off = true; };
  }, [points, tourIds, selectedId]);

  const pointsRef = useRef(points);
  useEffect(() => { pointsRef.current = points; });
  const fit = () => {
    const L = lib.current, m = map.current, pts = pointsRef.current;
    if (!L || !m || !el.current?.clientWidth) return false; // hidden (e.g. behind the List tab): fit once it's shown
    m.invalidateSize();
    // No pins: the whole county. One pin: that street. Several: frame them (never closer than a few blocks).
    if (!pts.length) m.fitBounds(COUNTY_BOUNDS);
    else if (pts.length === 1) m.setView([pts[0].lat, pts[0].lng], 14);
    else m.fitBounds(L.latLngBounds(pts.map((p) => [p.lat, p.lng] as [number, number])), { padding: [36, 36], maxZoom: 13 });
    return true;
  };
  const needsFit = useRef(true);

  // Fit to the visible pins when the filtered set changes.
  useEffect(() => {
    needsFit.current = true;
    (ready.current ?? Promise.resolve()).then(() => { if (fit()) needsFit.current = false; });
  }, [fitKey]);  

  // When the map goes from hidden to shown (or is resized), re-measure and fit if a fit is pending.
  useEffect(() => {
    if (!el.current || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => {
      (ready.current ?? Promise.resolve()).then(() => {
        map.current?.invalidateSize();
        if (needsFit.current && fit()) needsFit.current = false;
      });
    });
    ro.observe(el.current);
    return () => ro.disconnect();
  }, []);  

  // Pan to the selected pin.
  useEffect(() => {
    if (!selectedId) return;
    (ready.current ?? Promise.resolve()).then(() => {
      const p = points.find((x) => x.id === selectedId);
      if (p && map.current) map.current.panTo([p.lat, p.lng], { animate: true });
    });
  }, [selectedId]); // eslint-disable-line react-hooks/exhaustive-deps

  return <div ref={el} className={`tcl-map relative z-0 w-full overflow-hidden rounded-2xl border border-slate-200 bg-slate-100 ${className}`} role="region" aria-label={label} data-testid="lights-map" />;
}

/** Admin pin placement: drag the pin or click the map. */
export function PinPicker({ lat, lng, onChange, className = "h-72" }: { lat: number | null; lng: number | null; onChange: (lat: number, lng: number) => void; className?: string }) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<Leaflet.Map | null>(null);
  const marker = useRef<Leaflet.Marker | null>(null);
  const lib = useRef<typeof Leaflet | null>(null);
  const cb = useRef(onChange);
  useEffect(() => { cb.current = onChange; });

  useEffect(() => {
    let cancelled = false;
    import("leaflet").then((mod) => {
      const L = (mod as unknown as { default?: typeof Leaflet }).default ?? (mod as unknown as typeof Leaflet);
      if (cancelled || !el.current || map.current) return;
      lib.current = L;
      const start: [number, number] = lat != null && lng != null ? [lat, lng] : COUNTY_CENTER;
      const m = L.map(el.current).setView(start, lat != null ? 16 : 10);
      map.current = m;
      L.tileLayer(TILE_URL, { maxZoom: 19, attribution: TILE_ATTRIBUTION }).addTo(m);
      const icon = L.divIcon({ className: "tcl-pin-wrap", html: '<span class="tcl-pin tcl-pin--selected"><i>📍</i></span>', iconSize: [36, 36], iconAnchor: [18, 34] });
      const place = (p: Leaflet.LatLng) => {
        if (!marker.current) {
          marker.current = L.marker(p, { draggable: true, icon }).addTo(m);
          marker.current.on("dragend", () => { const q = marker.current!.getLatLng(); cb.current(q.lat, q.lng); });
        } else marker.current.setLatLng(p);
      };
      if (lat != null && lng != null) place(L.latLng(lat, lng));
      m.on("click", (e: Leaflet.LeafletMouseEvent) => { place(e.latlng); cb.current(e.latlng.lat, e.latlng.lng); });
    });
    return () => { cancelled = true; map.current?.remove(); map.current = null; marker.current = null; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Follow outside changes (address lookup).
  useEffect(() => {
    const L = lib.current, m = map.current;
    if (!L || !m || lat == null || lng == null) return;
    const p = L.latLng(lat, lng);
    if (marker.current) marker.current.setLatLng(p);
    m.setView(p, Math.max(m.getZoom(), 16));
  }, [lat, lng]);

  return <div ref={el} className={`relative z-0 w-full overflow-hidden rounded-xl border border-slate-300 ${className}`} data-testid="pin-picker" />;
}
