"use client";
import { useState } from "react";
import dynamic from "next/dynamic";
import { List, Map as MapIcon } from "lucide-react";
import type { PublicRestaurant } from "@/lib/dining/server";
import { RestaurantActions, RestaurantCard } from "@/components/dining/restaurant-card";
import { cn } from "@/lib/utils";

const DiningMap = dynamic(() => import("@/components/lights/map").then((m) => m.LightsMap), { ssr: false, loading: () => <div className="h-[60vh] w-full animate-pulse rounded-2xl bg-slate-100" /> });

/** List / map toggle for Explore Restaurants. The map uses free OpenStreetMap tiles (no API costs). */
export function ExploreView({ items, fitKey }: { items: PublicRestaurant[]; fitKey: string }) {
  const [mode, setMode] = useState<"list" | "map">("list");
  const [selected, setSelected] = useState<string | null>(null);
  const points = items.filter((r) => r.lat != null && r.lng != null).map((r) => ({ id: r.id, lat: r.lat!, lng: r.lng!, name: r.name, emoji: "🍽️" }));
  const sel = items.find((r) => r.id === selected) ?? null;
  return (
    <div className="space-y-4">
      <div className="inline-flex rounded-xl bg-slate-100 p-1" role="group" aria-label="View">
        {([["list", "List", List], ["map", "Map", MapIcon]] as const).map(([k, l, Icon]) => (
          <button key={k} type="button" aria-pressed={mode === k} onClick={() => setMode(k)} data-testid={`view-${k}`}
            className={cn("inline-flex min-h-11 items-center gap-1.5 rounded-lg px-4 text-sm font-semibold", mode === k ? "bg-white text-navy-900 shadow-sm" : "text-slate-600")}>
            <Icon className="h-4 w-4" aria-hidden /> {l}
          </button>
        ))}
      </div>
      {mode === "list" ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" data-testid="explore-list">
          {items.map((r) => <RestaurantCard key={r.id} r={r} />)}
        </div>
      ) : (
        <div className="space-y-3">
          <DiningMap points={points} selectedId={selected} onSelect={setSelected} fitKey={`${fitKey}-${points.length}`} label="Map of restaurants" />
          {points.length < items.length && <p className="text-sm text-slate-500">{items.length - points.length} restaurant{items.length - points.length === 1 ? " doesn't" : "s don't"} have a map location yet.</p>}
          {sel ? (
            <div className="card space-y-3 p-4" data-testid="map-selection">
              <p className="font-display text-lg font-bold text-navy-900">{sel.name}</p>
              <p className="text-sm text-slate-600">{[sel.cuisines.join(" · "), sel.city, sel.hoursLabel].filter(Boolean).join(" · ")}</p>
              <RestaurantActions r={sel} size="sm" />
            </div>
          ) : <p className="text-sm text-slate-500">Tap a pin to see the restaurant.</p>}
        </div>
      )}
    </div>
  );
}
