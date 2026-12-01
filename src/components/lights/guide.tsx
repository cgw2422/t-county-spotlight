"use client";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import {
  ArrowDown, ArrowUp, Car, Check, ChevronRight, Heart, List, LocateFixed, Map as MapIcon, Navigation, Plus, Radio, Route, Search, Share2, SlidersHorizontal, Sparkles, Trash2, Trophy, X,
} from "lucide-react";
import { SmartImage } from "@/components/ui/smart-image";
import { SaveButton } from "@/components/public/save-button";
import { sendTrack } from "@/components/public/track";
import { cn } from "@/lib/utils";
import { getMemberSavedState, useLocalSaved } from "@/lib/saved-local";
import {
  ADMISSION_LABEL, CATEGORIES, CATEGORY_EMOJI, CATEGORY_LABEL, CATEGORY_SHORT, LOCAL_DEVICE_KEY, LOCAL_LOVED_KEY, LOCAL_TOUR_KEY,
  appleDirections, appleTourLink, formatDateRange, googleDirections, googleTourLinks, lightHref, optimizeRoute, routeLengthKm, tourShareUrl,
  type LatLng, type PublicDisplay,
} from "@/lib/lights/shared";
import type { MapPoint } from "./map";
import { OUTSIDE_COUNTY, OUTSIDE_COUNTY_LABEL } from "@/lib/outside-county";
import { LightSchedulePanel, LightStatusBadge, useNyClock } from "./schedule-view";
import { momentFromLocal, operatingTonight, scheduleIsEmpty, scheduledAt, type NyMoment } from "@/lib/lights/schedule";

const LightsMap = dynamic(() => import("./map").then((m) => m.LightsMap), { ssr: false, loading: () => <div className="h-[60vh] w-full animate-pulse rounded-2xl bg-slate-100" /> });

// ───────────── device storage helpers (all wrapped: storage can be unavailable) ─────────────

const store = {
  get<T>(k: string, fallback: T): T { try { const v = localStorage.getItem(k); return v ? (JSON.parse(v) as T) : fallback; } catch { return fallback; } },
  set(k: string, v: unknown) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
};
function deviceId() {
  let id = store.get<string | null>(LOCAL_DEVICE_KEY, null);
  if (!id) {
    id = typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
    store.set(LOCAL_DEVICE_KEY, id);
  }
  return id;
}
const noop = () => () => {};
const useHydrated = () => useSyncExternalStore(noop, () => true, () => false);

// ───────────── love button ─────────────

export function LoveButton({ id, initialCount, compact = false, className }: { id: string; initialCount: number; compact?: boolean; className?: string }) {
  const hydrated = useHydrated();
  const [loved, setLoved] = useState<boolean | null>(null);
  const [count, setCount] = useState(initialCount);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isLoved = loved ?? (hydrated && store.get<string[]>(LOCAL_LOVED_KEY, []).includes(id));
  async function toggle() {
    if (busy) return;
    const next = !isLoved;
    setBusy(true); setError(null); setLoved(next); setCount((c) => Math.max(0, c + (next ? 1 : -1)));
    try {
      const r = await fetch("/api/lights/love/", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ displayId: id, love: next, deviceId: deviceId() }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "Couldn't save your vote.");
      setCount(j.count);
      const set = new Set(store.get<string[]>(LOCAL_LOVED_KEY, []));
      if (next) set.add(id); else set.delete(id);
      store.set(LOCAL_LOVED_KEY, [...set]);
    } catch (e) {
      setLoved(!next); setCount((c) => Math.max(0, c + (next ? -1 : 1))); setError((e as Error).message);
    } finally { setBusy(false); }
  }
  return (
    <span className={cn("inline-flex flex-col", className)}>
      <button type="button" onClick={toggle} aria-pressed={isLoved} disabled={busy} data-testid="love-button"
        className={cn("inline-flex min-h-10 items-center gap-1.5 rounded-full border px-3 text-sm font-semibold transition", isLoved ? "border-red-200 bg-red-50 text-red-700" : "border-slate-200 bg-white text-slate-700 hover:border-red-200 hover:text-red-700")}
        aria-label={isLoved ? `Remove your love (${count})` : `Love this display (${count})`}>
        <Heart className={cn("h-4 w-4", isLoved && "fill-current")} /> {compact ? count : <>{isLoved ? "Loved" : "Love it"} · {count}</>}
      </button>
      {error && <span role="alert" className="mt-1 text-xs text-red-700">{error}</span>}
    </span>
  );
}

// ───────────── share ─────────────

export function ShareButton({ url, title, label = "Share", event, targetId, className }: { url: string; title: string; label?: string; event: "share_lights" | "share_light_display"; targetId?: string; className?: string }) {
  const [msg, setMsg] = useState<string | null>(null);
  async function share() {
    sendTrack(event === "share_light_display" ? { type: event, targetType: "LIGHT_DISPLAY", targetId } : { type: event });
    try {
      if ("share" in navigator) { await navigator.share({ title, url }); return; }
    } catch (e) { if ((e as Error).name === "AbortError") return; }
    try { await navigator.clipboard.writeText(url); setMsg("Link copied"); } catch { setMsg(url); }
    setTimeout(() => setMsg(null), 2500);
  }
  return (
    <span className="relative inline-flex">
      <button type="button" onClick={share} className={cn("inline-flex min-h-10 items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-700 hover:border-slate-300", className)} data-testid="share-button">
        <Share2 className="h-4 w-4" /> {label}
      </button>
      {msg && <span role="status" className="absolute left-0 top-full z-10 mt-1 whitespace-nowrap rounded-lg bg-navy-900 px-2 py-1 text-xs text-white">{msg}</span>}
    </span>
  );
}

// ───────────── tour state ─────────────

type TourState = { season: number; stops: string[] };

function useTour(season: number, initialShared: string[]) {
  const [stops, setStops] = useState<string[]>([]);
  const [member, setMember] = useState<{ signedIn: boolean; saving: boolean; savedAt: string | null; error: string | null }>({ signedIn: false, saving: false, savedAt: null, error: null });
  const loaded = useRef(false);
  useEffect(() => {
    const local = store.get<TourState | null>(LOCAL_TOUR_KEY, null);
    const localStops = local?.season === season ? local.stops : [];
    // A shared tour link (?tour=…) wins over what's on the device.
    setStops(initialShared.length ? initialShared : localStops);
    loaded.current = true;
    fetch("/api/lights/tour/", { cache: "no-store" }).then((r) => r.json()).then((j: { signedIn: boolean; tour?: { stopIds: string[]; updatedAt: string } | null }) => {
      setMember((m) => ({ ...m, signedIn: !!j.signedIn, savedAt: j.tour?.updatedAt ?? null }));
      if (j.signedIn && j.tour?.stopIds.length && !initialShared.length && !localStops.length) setStops(j.tour.stopIds);
    }).catch(() => {});
  }, [season]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (loaded.current) store.set(LOCAL_TOUR_KEY, { season, stops } satisfies TourState); }, [stops, season]);
  const saveToAccount = useCallback(async () => {
    setMember((m) => ({ ...m, saving: true, error: null }));
    try {
      const r = await fetch("/api/lights/tour/", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ stopIds: stops }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "Couldn't save the tour.");
      setMember((m) => ({ ...m, saving: false, savedAt: new Date().toISOString() }));
    } catch (e) { setMember((m) => ({ ...m, saving: false, error: (e as Error).message })); }
  }, [stops]);
  return { stops, setStops, member, saveToAccount };
}

// ───────────── display card ─────────────

function DisplayCard({ d, at, selected, inTour, onTour, onSelect, onShowMap }: {
  d: PublicDisplay; at: NyMoment; selected: boolean; inTour: boolean; onTour: () => void; onSelect: () => void; onShowMap: () => void;
}) {
  const dates = formatDateRange(d.startDate, d.endDate);
  return (
    <article id={`light-${d.id}`} className={cn("card overflow-hidden transition", selected && "ring-2 ring-red-500")} data-testid="light-card" onClick={onSelect}>
      <div className="flex flex-col sm:flex-row">
        <Link href={lightHref(d)} className="relative block aspect-[16/10] w-full shrink-0 bg-gradient-to-br from-navy-900 to-red-900 sm:aspect-auto sm:w-56" aria-label={d.name}>
          {d.photos[0] ? <SmartImage src={d.photos[0]} alt="" fill sizes="(min-width:640px) 224px, 100vw" className="object-cover" />
            : <span className="absolute inset-0 grid place-items-center text-5xl" aria-hidden>{CATEGORY_EMOJI[d.category]}</span>}
          {d.featured && <span className="absolute left-2 top-2 inline-flex items-center gap-1 rounded-full bg-amber-400 px-2 py-0.5 text-xs font-bold text-navy-900"><Sparkles className="h-3 w-3" /> Featured</span>}
        </Link>
        <div className="min-w-0 flex-1 p-4">
          <p className="text-xs font-bold uppercase tracking-wide text-red-700">{CATEGORY_EMOJI[d.category]} {CATEGORY_SHORT[d.category]} · <span data-testid="light-place">{d.place}</span></p>
          <h3 className="mt-1 font-display text-lg font-bold leading-snug text-navy-900"><Link href={lightHref(d)} className="hover:underline">{d.name}</Link></h3>
          <p className="mt-1 text-sm text-slate-600">{d.address}</p>
          <div className="mt-2 flex flex-wrap gap-1.5 text-xs">
            <LightStatusBadge d={d} at={at} />
            <span className={d.admission === "paid" ? "badge-amber" : "badge-green"}>{ADMISSION_LABEL[d.admission]}</span>
            {dates && <span className="badge-gray">{dates}</span>}
            {d.radioFrequency && <span className="badge-blue"><Radio className="h-3 w-3" /> {d.radioFrequency}</span>}
          </div>
          <div onClick={(e) => e.stopPropagation()}><LightSchedulePanel d={d} at={at} compact /></div>
          <p className="mt-2 line-clamp-3 text-sm leading-relaxed text-slate-700">{d.description}</p>
          <div className="mt-3 flex flex-wrap items-center gap-2" onClick={(e) => e.stopPropagation()}>
            <button type="button" onClick={onTour} aria-pressed={inTour} data-testid="tour-toggle"
              className={cn("inline-flex min-h-10 items-center gap-1.5 rounded-full px-3 text-sm font-semibold", inTour ? "bg-red-600 text-white" : "bg-navy-900 text-white hover:bg-navy-800")}>
              {inTour ? <Check className="h-4 w-4" /> : <Plus className="h-4 w-4" />} {inTour ? "On my tour" : "Add to tour"}
            </button>
            <a href={googleDirections(d)} target="_blank" rel="noopener noreferrer" onClick={() => sendTrack({ type: "click_light_directions", targetType: "LIGHT_DISPLAY", targetId: d.id })}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-700"><Navigation className="h-4 w-4" /> Directions</a>
            <LoveButton id={d.id} initialCount={d.loveCount} compact />
            <SaveButton type="LIGHT_DISPLAY" targetId={d.id} compact />
            <button type="button" onClick={onShowMap} className="inline-flex min-h-10 items-center gap-1 rounded-full px-2 text-sm font-semibold text-brand-700 lg:hidden"><MapIcon className="h-4 w-4" /> Map</button>
          </div>
        </div>
      </div>
    </article>
  );
}

// ───────────── the guide ─────────────

const FILTER_ALL = "";

type When = "" | "now" | "tonight" | "at";

export function LightsGuide({ displays, season, siteUrl, communities, initialTour, newsletter, serverNow }: {
  displays: PublicDisplay[]; season: number; siteUrl: string; communities: string[]; initialTour: string[]; newsletter?: React.ReactNode;
  /** Server time (ISO) so the first render matches; statuses then follow the visitor's clock in New York time. */
  serverNow: string;
}) {
  const now = useNyClock(serverNow);
  const [when, setWhen] = useState<When>("");
  const [atLocal, setAtLocal] = useState("");
  const [confirmedOnly, setConfirmedOnly] = useState(false);
  const [visit, setVisit] = useState("");
  const [view, setView] = useState<"list" | "map">("list");
  const [q, setQ] = useState("");
  const [community, setCommunity] = useState(FILTER_ALL);
  const [category, setCategory] = useState(FILTER_ALL);
  const [admission, setAdmission] = useState(FILTER_ALL);
  const [favOnly, setFavOnly] = useState(false);
  const [sort, setSort] = useState<"featured" | "loved" | "name">("featured");
  const [showFilters, setShowFilters] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [tourOpen, setTourOpen] = useState(false);
  const [startHere, setStartHere] = useState<LatLng | null>(null);
  const [locMsg, setLocMsg] = useState<string | null>(null);
  const byId = useMemo(() => new Map(displays.map((d) => [d.id, d])), [displays]);
  const bySlug = useMemo(() => new Map(displays.map((d) => [d.slug, d])), [displays]);
  const sharedIds = useMemo(() => initialTour.map((s) => bySlug.get(s)?.id).filter((x): x is string => !!x), [initialTour, bySlug]);
  const { stops, setStops, member, saveToAccount } = useTour(season, sharedIds);
  const tourStops = stops.map((id) => byId.get(id)).filter((d): d is PublicDisplay => !!d);

  // Favorites (device + account).
  const local = useLocalSaved();
  const [memberKeys, setMemberKeys] = useState<Set<string>>(new Set());
  useEffect(() => { getMemberSavedState().then((s) => setMemberKeys(s.keys)).catch(() => {}); }, []);
  const favIds = useMemo(() => new Set([...local.filter((e) => e.type === "LIGHT_DISPLAY").map((e) => e.targetId), ...[...memberKeys].filter((k) => k.startsWith("LIGHT_DISPLAY:")).map((k) => k.slice(14))]), [local, memberKeys]);

  useEffect(() => { sendTrack({ type: "view_lights" }); }, []);
  const mapBoxRef = useRef<HTMLDivElement>(null);
  const isDesktop = useSyncExternalStore(
    (cb) => { const mq = window.matchMedia("(min-width: 1024px)"); mq.addEventListener("change", cb); return () => mq.removeEventListener("change", cb); },
    () => window.matchMedia("(min-width: 1024px)").matches,
    () => false,
  );
  useEffect(() => { if (sharedIds.length) setTourOpen(true); }, [sharedIds.length]); // eslint-disable-line react-hooks/set-state-in-effect

  const atMoment = when === "at" ? momentFromLocal(atLocal) : null;
  const filtered = useMemo(() => {
    const t = q.trim().toLowerCase();
    // Time filters use the posted schedule. Displays without confirmed hours stay in (marked "Hours Not Confirmed")
    // unless the visitor asks for confirmed hours only.
    const timeOk = (d: PublicDisplay): boolean | null => {
      if (when === "now") return scheduledAt(d.schedule, d, now);
      if (when === "tonight") return operatingTonight(d.schedule, d, now);
      if (when === "at") return atMoment ? scheduledAt(d.schedule, d, atMoment) : true;
      return scheduleIsEmpty(d.schedule) ? null : true;
    };
    const known = new Map(displays.map((d) => [d.id, timeOk(d)]));
    const list = displays.filter((d) =>
      known.get(d.id) !== false && (!confirmedOnly || known.get(d.id) === true) &&
      // "Outside of T County" matches every display outside the county; a community matches only county displays
      // (so "Dover, DE" never shows up under Dover).
      (!community || (community === OUTSIDE_COUNTY ? d.outsideCounty : !d.outsideCounty && d.community === community)) && (!category || d.category === category)
      && (!admission || (admission === "free" ? d.admission !== "paid" : d.admission === "paid"))
      && (!favOnly || favIds.has(d.id))
      && (!t || `${d.name} ${d.place} ${d.address} ${d.description}`.toLowerCase().includes(t)));
    const cmp: Record<typeof sort, (a: PublicDisplay, b: PublicDisplay) => number> = {
      featured: (a, b) => Number(b.featured) - Number(a.featured) || b.loveCount - a.loveCount || a.name.localeCompare(b.name),
      loved: (a, b) => b.loveCount - a.loveCount || a.name.localeCompare(b.name),
      name: (a, b) => a.name.localeCompare(b.name),
    };
    const timed = when !== "";
    return list.sort((a, b) => (timed ? Number(known.get(b.id) === true) - Number(known.get(a.id) === true) : 0) || cmp[sort](a, b));
  }, [displays, q, community, category, admission, favOnly, favIds, sort, when, now, atMoment?.date, atMoment?.minutes, confirmedOnly]); // eslint-disable-line react-hooks/exhaustive-deps
  const favorites = useMemo(() => [...displays].filter((d) => d.loveCount > 0).sort((a, b) => b.loveCount - a.loveCount || a.name.localeCompare(b.name)).slice(0, 5), [displays]);
  const points: MapPoint[] = useMemo(() => filtered.map((d) => ({ id: d.id, lat: d.lat, lng: d.lng, name: d.name, emoji: CATEGORY_EMOJI[d.category], featured: d.featured })), [filtered]);
  const fitKey = filtered.map((d) => d.id).join(",");
  const active = [community, category, admission, when].filter(Boolean).length + (favOnly ? 1 : 0) + (q ? 1 : 0) + (confirmedOnly ? 1 : 0);
  const clear = () => { setQ(""); setCommunity(FILTER_ALL); setCategory(FILTER_ALL); setAdmission(FILTER_ALL); setFavOnly(false); setWhen(""); setAtLocal(""); setConfirmedOnly(false); };
  const visitAt = momentFromLocal(visit);
  const visitCheck = (d: PublicDisplay) => (visitAt ? scheduledAt(d.schedule, d, visitAt) : undefined);
  const visitProblems = visitAt ? tourStops.filter((d) => visitCheck(d) === false).length : 0;
  const toggleTour = (id: string) => setStops((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  const move = (i: number, dir: -1 | 1) => setStops((s) => { const n = [...s]; const j = i + dir; if (j < 0 || j >= n.length) return s; [n[i], n[j]] = [n[j], n[i]]; return n; });
  const select = (id: string) => {
    setSelected(id);
    if (view === "list") document.getElementById(`light-${id}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
  };
  const optimize = () => setStops(optimizeRoute(tourStops, startHere).map((d) => d.id));
  const locate = () => {
    if (!("geolocation" in navigator)) { setLocMsg("Location isn't available on this device."); return; }
    setLocMsg("Finding your location…");
    navigator.geolocation.getCurrentPosition(
      (p) => { setStartHere({ lat: p.coords.latitude, lng: p.coords.longitude }); setLocMsg("Starting from your location."); },
      () => setLocMsg("Couldn't get your location. The tour starts at the first stop."),
      { enableHighAccuracy: false, timeout: 10_000, maximumAge: 300_000 },
    );
  };
  const googleLinks = googleTourLinks(tourStops, startHere);
  const appleLink = appleTourLink(tourStops, startHere);
  const miles = tourStops.length > 1 || (startHere && tourStops.length) ? routeLengthKm(tourStops, startHere) * 0.621371 : 0;
  const shareTour = tourStops.length ? tourShareUrl(siteUrl, tourStops.map((d) => d.slug)) : `${siteUrl}/lights/`;
  const selectedDisplay = selected ? byId.get(selected) : null;

  const select_ = "input min-h-11 py-2 text-sm";
  const listColumn = (
    <div className="space-y-4" data-testid="lights-list">
      {filtered.length === 0 && (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-slate-600">
          {displays.length ? <>No displays match these filters. <button type="button" className="font-semibold text-brand-700 underline" onClick={clear}>Clear filters</button></> : "Displays for this season are coming soon. Know one? Submit it below!"}
        </div>
      )}
      {filtered.map((d, i) => (
        <div key={d.id} className="space-y-4">
          <DisplayCard d={d} at={now} selected={selected === d.id} inTour={stops.includes(d.id)} onTour={() => toggleTour(d.id)} onSelect={() => setSelected(d.id)} onShowMap={() => { setSelected(d.id); showFullMap(); }} />
          {i === 5 && newsletter && <div data-testid="lights-newsletter">{newsletter}</div>}
        </div>
      ))}
      {filtered.length > 0 && filtered.length <= 5 && newsletter && <div data-testid="lights-newsletter">{newsletter}</div>}
    </div>
  );

  if (!displays.length) {
    // Nothing approved yet: a short note instead of an empty map, filters and list.
    return (
      <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-5 py-8 text-center" data-testid="lights-empty">
        <p className="font-display text-xl font-bold text-navy-900">Displays for this season are coming soon</p>
        <p className="mx-auto mt-2 max-w-md text-slate-600">We’re adding light displays as they’re approved. Know one worth a drive? Share it and it could be one of the first on the map.</p>
        <Link href="/lights/submit/" className="btn-primary mt-4">Submit a display</Link>
      </div>
    );
  }

  const few = filtered.length <= 2;
  // Full map on phones: scroll it to just below the sticky search/filter bar so its top (zoom buttons) shows.
  const showFullMap = () => {
    setView("map");
    requestAnimationFrame(() => {
      const box = mapBoxRef.current, bar = document.querySelector('[data-testid="lights-controls"]');
      if (!box) return;
      const top = box.getBoundingClientRect().top + window.scrollY - (bar ? bar.getBoundingClientRect().height + 64 + 8 : 160);
      window.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
    });
  };
  return (
    <div className={cn("pb-20", tourStops.length || tourOpen ? "lg:pb-28" : "lg:pb-4")}>
      {/* Community favorites */}
      {favorites.length > 0 && (
        <section className="mb-8" aria-labelledby="fav-heading" data-testid="community-favorites">
          <h2 id="fav-heading" className="flex items-center gap-2 font-display text-2xl font-bold text-navy-900"><Trophy className="h-6 w-6 text-amber-500" /> Community favorites</h2>
          <p className="mt-1 text-sm text-slate-600">Ranked by your loves. Tap the heart on any display to vote.</p>
          <ol className="mt-3 flex snap-x gap-3 overflow-x-auto pb-2 [scrollbar-width:thin]">
            {favorites.map((d, i) => (
              <li key={d.id} className="w-64 shrink-0 snap-start">
                <Link href={lightHref(d)} className="card flex h-full items-center gap-3 p-3 hover:shadow-md">
                  <span className={cn("grid h-10 w-10 shrink-0 place-items-center rounded-full font-display text-lg font-bold", i === 0 ? "bg-amber-400 text-navy-900" : "bg-slate-100 text-navy-900")}>{i + 1}</span>
                  <span className="min-w-0"><span className="block truncate font-semibold text-navy-900">{d.name}</span><span className="flex items-center gap-1 text-xs text-slate-500"><Heart className="h-3 w-3 fill-red-500 text-red-500" /> {d.loveCount} · {d.place}</span></span>
                </Link>
              </li>
            ))}
          </ol>
        </section>
      )}

      {/* Controls */}
      <div className="sticky top-16 z-20 -mx-4 mb-4 border-b border-slate-200 bg-white/95 px-4 py-3 backdrop-blur sm:mx-0 sm:rounded-2xl sm:border" data-testid="lights-controls">
        <div className="flex items-center gap-2">
          <label className="relative min-w-0 flex-1">
            <span className="sr-only">Search displays</span>
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search displays or towns" className="input min-h-11 pl-9 text-sm" data-testid="lights-search" />
          </label>
          <button type="button" onClick={() => setTourOpen((v) => !v)} aria-expanded={tourOpen} className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl bg-red-600 px-3 text-sm font-semibold text-white" data-testid="tour-open-top">
            <Route className="h-4 w-4" /><span className="hidden sm:inline">My Tour</span>{tourStops.length ? ` ${tourStops.length}` : ""}
          </button>
          <button type="button" onClick={() => setShowFilters((v) => !v)} aria-expanded={showFilters} className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-slate-300 px-3 text-sm font-semibold text-navy-900 lg:hidden" data-testid="filters-toggle">
            <SlidersHorizontal className="h-4 w-4" /><span className="sr-only sm:not-sr-only">Filters</span>{active ? ` (${active})` : ""}
          </button>
        </div>
        <div className={cn("mt-3 grid-cols-2 gap-2 sm:grid-cols-4 lg:grid", showFilters ? "grid" : "hidden")} data-testid="lights-filters">
          <select aria-label="When" value={when} onChange={(e) => setWhen(e.target.value as When)} className={select_} data-testid="filter-when">
            <option value="">Any time</option><option value="now">Lights on now</option><option value="tonight">Operating tonight</option><option value="at">Pick a date and time…</option>
          </select>
          {when === "at" && <input type="datetime-local" aria-label="Date and time" value={atLocal} onChange={(e) => setAtLocal(e.target.value)} className={select_} data-testid="filter-at" />}
          <select aria-label="Community" value={community} onChange={(e) => setCommunity(e.target.value)} className={select_} data-testid="filter-community">
            <option value="">All communities</option>{communities.map((c) => <option key={c}>{c}</option>)}
            {displays.some((d) => d.outsideCounty) && <option value={OUTSIDE_COUNTY}>{OUTSIDE_COUNTY_LABEL}</option>}
          </select>
          <select aria-label="Display type" value={category} onChange={(e) => setCategory(e.target.value)} className={select_} data-testid="filter-category">
            <option value="">All display types</option>{CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY_EMOJI[c]} {CATEGORY_LABEL[c]}</option>)}
          </select>
          <select aria-label="Admission" value={admission} onChange={(e) => setAdmission(e.target.value)} className={select_} data-testid="filter-admission">
            <option value="">Free or paid</option><option value="free">Free only</option><option value="paid">Paid admission</option>
          </select>
          <select aria-label="Sort" value={sort} onChange={(e) => setSort(e.target.value as typeof sort)} className={select_}>
            <option value="featured">Featured first</option><option value="loved">Most loved</option><option value="name">A–Z</option>
          </select>
          <label className="col-span-2 inline-flex min-h-11 items-center gap-2 rounded-xl border border-slate-300 px-3 text-sm font-semibold text-navy-900 sm:col-span-1">
            <input type="checkbox" checked={favOnly} onChange={(e) => setFavOnly(e.target.checked)} className="h-4 w-4" data-testid="filter-favorites" /> My favorites
          </label>
          <label className="col-span-2 inline-flex min-h-11 items-center gap-2 rounded-xl border border-slate-300 px-3 text-sm font-semibold text-navy-900 sm:col-span-1">
            <input type="checkbox" checked={confirmedOnly} onChange={(e) => setConfirmedOnly(e.target.checked)} className="h-4 w-4" data-testid="filter-confirmed" /> Confirmed hours only
          </label>
          {active > 0 && <button type="button" onClick={clear} className="min-h-11 text-sm font-semibold text-brand-700 underline">Clear filters</button>}
        </div>
        <div className="mt-2 flex items-center justify-between gap-3">
          <p className="text-xs text-slate-500" aria-live="polite" data-testid="lights-count">{filtered.length} of {displays.length} display{displays.length === 1 ? "" : "s"}{when && !confirmedOnly ? " · includes displays whose hours aren’t confirmed" : ""}</p>
          <div className="flex shrink-0 rounded-full bg-slate-100 p-0.5 text-sm font-semibold lg:hidden" role="group" aria-label="Show as" data-testid="view-switch">
            <button type="button" onClick={() => setView("list")} aria-pressed={view === "list"} className={cn("inline-flex min-h-9 items-center gap-1 rounded-full px-3", view === "list" ? "bg-white text-navy-900 shadow-sm" : "text-slate-600")}><List className="h-4 w-4" /> List</button>
            <button type="button" onClick={showFullMap} aria-pressed={view === "map"} className={cn("inline-flex min-h-9 items-center gap-1 rounded-full px-3", view === "map" ? "bg-white text-navy-900 shadow-sm" : "text-slate-600")} data-testid="view-switch-map"><MapIcon className="h-4 w-4" /> Map</button>
          </div>
        </div>
      </div>


      {/* List + map: side by side on large screens, switchable on phones */}
      {/* Phones: a small map preview sits above the list (tap it, or "Map", for the full map). */}
      <div className="flex flex-col gap-4 lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:gap-6">
        <div className={cn("order-2 lg:order-none", view === "map" && "hidden lg:block")}>{listColumn}</div>
        <div ref={mapBoxRef} className="order-1 lg:order-none">
          <div className="relative lg:sticky lg:top-40">
            {/* The height changes on this wrapper: the map element's own classes must stay fixed (Leaflet adds its own). */}
            <div className={cn("overflow-hidden rounded-2xl", view === "list" ? "h-56 sm:h-72" : "h-[calc(100svh-13rem)] min-h-[360px]", few ? "lg:h-[420px]" : "lg:h-[min(calc(100vh-12rem),680px)]")} data-testid="map-box">
              <LightsMap points={points} selectedId={selected} tourIds={stops} onSelect={select} fitKey={fitKey} preview={view === "list" && !isDesktop} className="h-full" />
            </div>
            {view === "list" && (
              <button type="button" onClick={showFullMap} className="absolute inset-0 z-[500] flex items-end justify-end rounded-2xl p-3 lg:hidden" aria-label="Open the full map" data-testid="map-preview-open">
                <span className="inline-flex min-h-10 items-center gap-1.5 rounded-full bg-navy-900 px-4 text-sm font-semibold text-white shadow-lg"><MapIcon className="h-4 w-4" /> Open full map</span>
              </button>
            )}
            {selectedDisplay && (
              <div className={cn("card mt-3 flex items-center gap-3 p-3", view === "list" && "hidden lg:flex")} data-testid="map-selected">
                <span className="text-2xl" aria-hidden>{CATEGORY_EMOJI[selectedDisplay.category]}</span>
                <span className="min-w-0 flex-1"><Link href={lightHref(selectedDisplay)} className="block truncate font-semibold text-navy-900 hover:underline">{selectedDisplay.name}</Link><span className="block truncate text-xs text-slate-500">{selectedDisplay.address}</span></span>
                <button type="button" onClick={() => toggleTour(selectedDisplay.id)} className={cn("inline-flex min-h-10 shrink-0 items-center gap-1 rounded-full px-3 text-sm font-semibold", stops.includes(selectedDisplay.id) ? "bg-red-600 text-white" : "bg-navy-900 text-white")}>
                  {stops.includes(selectedDisplay.id) ? <Check className="h-4 w-4" /> : <Plus className="h-4 w-4" />} Tour
                </button>
                <Link href={lightHref(selectedDisplay)} className="shrink-0 text-brand-700" aria-label="Details"><ChevronRight className="h-5 w-5" /></Link>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* My Tour: a bar at the bottom of the screen that opens a panel */}
      <div className={cn("pointer-events-none fixed inset-x-0 bottom-[calc(4.5rem+var(--safe-bottom,0px))] z-30 px-3 lg:bottom-4", !tourOpen && !tourStops.length && "lg:hidden")} data-testid="tour-bar">
        <div className="mx-auto max-w-3xl">
          {tourOpen && (
            <section className="pointer-events-auto mb-2 max-h-[65vh] overflow-y-auto rounded-2xl border border-slate-200 bg-white p-4 shadow-2xl" aria-label="My Tour" data-testid="tour-panel">
              <div className="flex items-center justify-between gap-2">
                <h2 className="flex items-center gap-2 font-display text-lg font-bold text-navy-900"><Route className="h-5 w-5 text-red-600" /> My Tour</h2>
                <button type="button" onClick={() => setTourOpen(false)} className="grid h-10 w-10 place-items-center rounded-full hover:bg-slate-100" aria-label="Close tour"><X className="h-5 w-5" /></button>
              </div>
              {!tourStops.length ? (
                <p className="mt-2 text-sm text-slate-600">Tap <strong>Add to tour</strong> on any display to plan your drive. Your tour is saved on this device; no account needed.</p>
              ) : (
                <>
                  <ol className="mt-3 space-y-2" data-testid="tour-stops">
                    {tourStops.map((d, i) => (
                      <li key={d.id} className="flex items-center gap-2 rounded-xl bg-slate-50 p-2">
                        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-red-600 text-sm font-bold text-white">{i + 1}</span>
                        <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold text-navy-900">{d.name}</span><span className="block truncate text-xs text-slate-500">{d.address}</span>
                          {visitCheck(d) === false && <span className="block text-xs font-semibold text-red-700" data-testid="tour-stop-warning">Not scheduled to operate then</span>}
                          {visitCheck(d) === null && <span className="block text-xs font-semibold text-amber-800" data-testid="tour-stop-unconfirmed">Hours not confirmed</span>}
                          {visitCheck(d) === true && <span className="block text-xs text-hillside-700">Scheduled to be on</span>}</span>
                        <a href={appleDirections(d)} target="_blank" rel="noopener noreferrer" className="hidden text-xs font-semibold text-brand-700 sm:inline">Apple</a>
                        <button type="button" onClick={() => move(i, -1)} disabled={i === 0} className="grid h-9 w-9 place-items-center rounded-full hover:bg-white disabled:opacity-30" aria-label={`Move ${d.name} up`}><ArrowUp className="h-4 w-4" /></button>
                        <button type="button" onClick={() => move(i, 1)} disabled={i === tourStops.length - 1} className="grid h-9 w-9 place-items-center rounded-full hover:bg-white disabled:opacity-30" aria-label={`Move ${d.name} down`}><ArrowDown className="h-4 w-4" /></button>
                        <button type="button" onClick={() => toggleTour(d.id)} className="grid h-9 w-9 place-items-center rounded-full text-red-700 hover:bg-white" aria-label={`Remove ${d.name}`}><Trash2 className="h-4 w-4" /></button>
                      </li>
                    ))}
                  </ol>
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <button type="button" onClick={locate} className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-slate-200 px-3 text-sm font-semibold text-navy-900"><LocateFixed className="h-4 w-4" /> Start from my location</button>
                    {tourStops.length > 2 || (startHere && tourStops.length > 1) ? <button type="button" onClick={optimize} className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-slate-200 px-3 text-sm font-semibold text-navy-900" data-testid="tour-optimize"><Sparkles className="h-4 w-4" /> Optimize route</button> : null}
                    {miles > 0 && <span className="text-xs text-slate-500" data-testid="tour-distance">About {miles.toFixed(1)} miles in a straight line</span>}
                  </div>
                  {locMsg && <p className="mt-1 text-xs text-slate-500" role="status">{locMsg}</p>}
                  <label className="mt-3 flex flex-wrap items-center gap-2 text-sm text-slate-700">
                    <span className="font-semibold text-navy-900">Planned visit (optional)</span>
                    <input type="datetime-local" value={visit} onChange={(e) => setVisit(e.target.value)} className="input min-h-10 w-auto py-1.5 text-sm" data-testid="tour-visit" />
                    {visit && <button type="button" onClick={() => setVisit("")} className="text-xs font-semibold text-brand-700 underline">Clear</button>}
                  </label>
                  {visitAt && <p className={cn("mt-1 text-xs", visitProblems ? "font-semibold text-red-700" : "text-slate-500")} role="status" data-testid="tour-visit-summary">
                    {visitProblems ? `${visitProblems} stop${visitProblems === 1 ? " isn’t" : "s aren’t"} scheduled to operate then. ` : ""}Based on posted schedules (Eastern time); lights aren’t guaranteed to be on.</p>}
                  <div className="mt-3 grid gap-2 sm:grid-cols-2">
                    {googleLinks.map((href, i) => (
                      <a key={href} href={href} target="_blank" rel="noopener noreferrer" onClick={() => sendTrack({ type: "light_tour_open" })} className="btn-primary justify-center" data-testid="tour-google">
                        <Car className="h-4 w-4" /> {googleLinks.length > 1 ? `Google Maps: part ${i + 1} of ${googleLinks.length}` : "Open in Google Maps"}
                      </a>
                    ))}
                    {appleLink && <a href={appleLink} target="_blank" rel="noopener noreferrer" onClick={() => sendTrack({ type: "light_tour_open" })} className="btn-secondary justify-center" data-testid="tour-apple"><Navigation className="h-4 w-4" /> Open in Apple Maps</a>}
                  </div>
                  {googleLinks.length > 1 && <p className="mt-1 text-xs text-slate-500">Google Maps takes up to 10 stops per route, so longer tours open in parts.</p>}
                  <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
                    <ShareButton url={shareTour} title="My T County Christmas Lights tour" label="Share tour" event="share_lights" />
                    {member.signedIn ? (
                      <button type="button" onClick={saveToAccount} disabled={member.saving} className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-slate-200 px-3 text-sm font-semibold text-navy-900" data-testid="tour-save-account">
                        <Check className="h-4 w-4" /> {member.saving ? "Saving…" : "Save to my account"}
                      </button>
                    ) : <Link href="/login/?next=/lights/" className="text-sm font-semibold text-brand-700 underline">Sign in to save it to your account</Link>}
                    <button type="button" onClick={() => setStops([])} className="ml-auto text-sm font-semibold text-red-700">Clear tour</button>
                  </div>
                  {member.savedAt && member.signedIn && <p className="mt-1 text-xs text-slate-500" data-testid="tour-saved-note">Saved to your account.</p>}
                  {member.error && <p className="mt-1 text-xs text-red-700" role="alert">{member.error}</p>}
                </>
              )}
            </section>
          )}
          <div className="flex items-center gap-2">
            {/* Phones: the list comes first; one tap switches to the map and back. */}
            <button type="button" onClick={() => (view === "list" ? showFullMap() : setView("list"))} data-testid={view === "list" ? "view-map" : "view-list"}
              className={cn("pointer-events-auto mx-auto flex min-h-12 items-center gap-2 rounded-full bg-navy-900 px-5 font-display text-sm font-bold text-white shadow-xl ring-4 ring-white transition-opacity lg:hidden", view === "list" && "pointer-events-none invisible opacity-0")}>
              {view === "list" ? <><MapIcon className="h-5 w-5" /> Map</> : <><List className="h-5 w-5" /> List</>}
            </button>
            {(tourStops.length > 0 || tourOpen) && (
              <button type="button" onClick={() => setTourOpen((v) => !v)} aria-expanded={tourOpen} data-testid="tour-open"
                className="pointer-events-auto ml-auto flex min-h-12 items-center gap-2 rounded-full bg-red-600 px-5 font-display text-sm font-bold text-white shadow-xl ring-4 ring-white hover:bg-red-700">
                <Route className="h-5 w-5" /> My Tour{tourStops.length ? ` (${tourStops.length})` : ""}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
