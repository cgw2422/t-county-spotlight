"use client";
import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { Check, Plus, Route } from "lucide-react";
import { cn } from "@/lib/utils";
import { LOCAL_TOUR_KEY } from "@/lib/lights/shared";
import type { MapPoint } from "./map";

/** Add to / remove from the tour kept on this device (same tour as the guide's My Tour). */
export function AddToTourButton({ id, season }: { id: string; season: number }) {
  const [inTour, setInTour] = useState<boolean | null>(null);
  const read = () => { try { const t = JSON.parse(localStorage.getItem(LOCAL_TOUR_KEY) || "null"); return t?.season === season ? (t.stops as string[]) : []; } catch { return []; } };
  useEffect(() => { setInTour(read().includes(id)); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps, react-hooks/set-state-in-effect
  const toggle = () => {
    const stops = read();
    const next = stops.includes(id) ? stops.filter((x) => x !== id) : [...stops, id];
    try { localStorage.setItem(LOCAL_TOUR_KEY, JSON.stringify({ season, stops: next })); } catch {}
    setInTour(next.includes(id));
  };
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <button type="button" onClick={toggle} aria-pressed={!!inTour} data-testid="detail-tour-toggle"
        className={cn("inline-flex min-h-11 items-center gap-1.5 rounded-full px-4 text-sm font-semibold", inTour ? "bg-red-600 text-white" : "bg-navy-900 text-white")}>
        {inTour ? <Check className="h-4 w-4" /> : <Plus className="h-4 w-4" />} {inTour ? "On my tour" : "Add to my tour"}
      </button>
      {inTour && <Link href="/lights/" className="inline-flex items-center gap-1 text-sm font-semibold text-brand-700 underline"><Route className="h-4 w-4" /> View my tour</Link>}
    </span>
  );
}

const LightsMap = dynamic(() => import("./map").then((m) => m.LightsMap), { ssr: false, loading: () => <div className="h-64 w-full animate-pulse rounded-2xl bg-slate-100" /> });
export function SingleMap({ point }: { point: MapPoint }) {
  return <LightsMap points={[point]} selectedId={point.id} fitKey={point.id} className="h-64" />;
}
