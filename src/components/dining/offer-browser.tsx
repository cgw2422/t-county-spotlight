"use client";
import { useMemo, useState } from "react";
import { LocateFixed } from "lucide-react";
import type { OfferWithRestaurant } from "@/lib/dining/server";
import { OfferCard } from "./offer-card";

const R = 3958.8;
function miles(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const t = (d: number) => (d * Math.PI) / 180;
  const h = Math.sin(t(b.lat - a.lat) / 2) ** 2 + Math.cos(t(a.lat)) * Math.cos(t(b.lat)) * Math.sin(t(b.lng - a.lng) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/**
 * Offer grid with an optional "near me" distance filter. The location is asked for only when the visitor turns
 * it on, used in this browser only (never sent to the server), and sorted by distance.
 */
export function OfferBrowser({ items, empty }: { items: OfferWithRestaurant[]; empty: React.ReactNode }) {
  const [me, setMe] = useState<{ lat: number; lng: number } | null>(null);
  const [radius, setRadius] = useState(0);
  const [msg, setMsg] = useState<string | null>(null);

  function locate(r: number) {
    setRadius(r);
    if (!r || me) return;
    if (!("geolocation" in navigator)) { setMsg("Your browser can't share a location."); setRadius(0); return; }
    setMsg("Asking your browser for your location…");
    navigator.geolocation.getCurrentPosition(
      (p) => { setMe({ lat: p.coords.latitude, lng: p.coords.longitude }); setMsg(null); },
      () => { setMsg("Location access was blocked, so we're showing every community."); setRadius(0); },
      { enableHighAccuracy: false, timeout: 10_000, maximumAge: 10 * 60_000 },
    );
  }

  const shown = useMemo(() => {
    if (!radius || !me) return items;
    return items
      .map((i) => ({ ...i, restaurant: { ...i.restaurant, distance: i.restaurant.lat != null && i.restaurant.lng != null ? Math.round(miles(me, { lat: i.restaurant.lat, lng: i.restaurant.lng }) * 10) / 10 : null } }))
      .filter((i) => i.restaurant.distance != null && i.restaurant.distance <= radius)
      .sort((a, b) => a.restaurant.distance! - b.restaurant.distance!);
  }, [items, me, radius]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor="near" className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-700"><LocateFixed className="h-4 w-4" aria-hidden /> Distance</label>
        <select id="near" className="input w-auto" value={radius} onChange={(e) => locate(Number(e.target.value))} data-testid="offer-distance">
          <option value={0}>Any distance</option>
          {[5, 10, 15, 25].map((m) => <option key={m} value={m}>Within {m} miles of me</option>)}
        </select>
        {msg && <p className="text-sm text-slate-500" role="status">{msg}</p>}
      </div>
      {shown.length ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" data-testid="offer-list">
          {shown.map((i) => <OfferCard key={i.offer.id} o={i.offer} r={i.restaurant} />)}
        </div>
      ) : radius && me ? (
        <div className="card p-6 text-center text-slate-600">Nothing within {radius} miles of you. Try a wider distance.</div>
      ) : empty}
    </div>
  );
}
