"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Clock, Dices, Loader2, LocateFixed, MapPin, RefreshCw, Share2, SlidersHorizontal, Sparkles } from "lucide-react";
import { sendTrack } from "@/components/public/track";
import { OfferDetails } from "@/components/dining/offer-card";
import { RestaurantActions, trackDiningClick } from "@/components/dining/restaurant-card";
import type { PublicRestaurant } from "@/lib/dining/server";
import { FEATURE_FILTERS, MEALS, PRICE_LEVELS, REPICK_MESSAGES, SUGGEST_PATH } from "@/lib/dining/shared";
import { slugify } from "@/lib/utils";
import { cn } from "@/lib/utils";

type When = "now" | "later" | "tomorrow" | "date";
type Empty = { stage: string; message: string; suggestions: string[] };
type Result = { pick: PublicRestaurant | null; count: number; exhausted?: boolean; at: string; empty: Empty | null };

const SEEN_KEY = "tcc-dining-seen";
const readSeen = (sig: string): string[] => {
  try { const v = JSON.parse(sessionStorage.getItem(SEEN_KEY) || "{}"); return Array.isArray(v[sig]) ? v[sig] : []; } catch { return []; }
};
const writeSeen = (sig: string, ids: string[]) => {
  try { const v = JSON.parse(sessionStorage.getItem(SEEN_KEY) || "{}"); sessionStorage.setItem(SEEN_KEY, JSON.stringify({ ...v, [sig]: ids.slice(-300) })); } catch {}
};

const SUGGESTION_LABEL: Record<string, string> = {
  wider_radius: "Search a wider area", anywhere: "Anywhere in T County", any_cuisine: "Any cuisine", any_budget: "Any budget",
  fewer_extras: "Clear the extras", any_meal: "Any meal", other_time: "Try tomorrow instead",
};

function Chip({ active, onClick, children, testid }: { active: boolean; onClick: () => void; children: React.ReactNode; testid?: string }) {
  return (
    <button type="button" aria-pressed={active} onClick={onClick} data-testid={testid}
      className={cn("min-h-11 rounded-full border px-4 text-sm font-semibold transition",
        active ? "border-navy-900 bg-navy-900 text-white" : "border-slate-300 bg-white text-slate-700 hover:border-navy-900")}>
      {children}
    </button>
  );
}

export function Picker({ cuisines, communities, defaultMiles, today }: {
  cuisines: { slug: string; label: string }[]; communities: string[]; defaultMiles: number; today: string;
}) {
  const [meal, setMeal] = useState<string>("any");
  const [cuisine, setCuisine] = useState("any");
  const [loc, setLoc] = useState<"any" | "community" | "near">("any");
  const [community, setCommunity] = useState(communities[0] ?? "");
  const [miles, setMiles] = useState(defaultMiles);
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [geoState, setGeoState] = useState<"idle" | "asking" | "denied" | "unsupported">("idle");
  const [when, setWhen] = useState<When>("now");
  const [date, setDate] = useState(today);
  const [time, setTime] = useState("18:00");
  const [budget, setBudget] = useState<number | null>(null);
  const [features, setFeatures] = useState<string[]>([]);
  const [advanced, setAdvanced] = useState(false);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [repicks, setRepicks] = useState(0);
  const [lastMode, setLastMode] = useState<"first" | "again" | "surprise">("first");
  const [shared, setShared] = useState<string | null>(null);
  const resultRef = useRef<HTMLDivElement>(null);
  const formRef = useRef<HTMLDivElement>(null);

  const body = useMemo(() => ({
    meal, cuisine, location: loc, community, miles, ...(loc === "near" && coords ? coords : {}), when, date, time, budget, features,
  }), [meal, cuisine, loc, community, miles, coords, when, date, time, budget, features]);

  // Re-picks never repeat a restaurant until every match has been shown (per set of choices, this browser tab only).
  const sig = (mode: string) => (mode === "surprise" ? "surprise" : JSON.stringify({ ...body, lat: undefined, lng: undefined }));

  function askLocation() {
    if (!("geolocation" in navigator)) { setGeoState("unsupported"); return; }
    setGeoState("asking");
    navigator.geolocation.getCurrentPosition(
      (p) => { setCoords({ lat: Math.round(p.coords.latitude * 100) / 100, lng: Math.round(p.coords.longitude * 100) / 100 }); setGeoState("idle"); },
      () => { setGeoState("denied"); setLoc("any"); },
      { enableHighAccuracy: false, timeout: 10_000, maximumAge: 10 * 60_000 },
    );
  }

  async function pick(mode: "first" | "again" | "surprise", override?: Record<string, unknown>) {
    if (loc === "near" && !coords && mode !== "surprise" && !override) { askLocation(); setError("Allow location access to find restaurants near you, or choose a community."); return; }
    setLoading(true); setError(null); setShared(null);
    const payload = { ...body, ...override, mode };
    const key = mode === "surprise" ? "surprise" : sig(mode);
    const seen = readSeen(key);
    try {
      const res = await fetch("/api/dining/pick/", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...payload, seen }) });
      const data = await res.json().catch(() => ({ error: "Something went wrong. Please try again." }));
      if (!res.ok) { setError(data.error ?? "Something went wrong. Please try again."); setResult(null); return; }
      const r = data as Result;
      // Short, playful "spin" (skipped for visitors who prefer reduced motion).
      if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) await new Promise((ok) => setTimeout(ok, 450));
      setResult(r);
      setLastMode(mode);
      setRepicks(mode === "again" ? (n) => n + 1 : 0);
      if (r.pick) writeSeen(key, r.exhausted ? [r.pick.id] : [...seen, r.pick.id]);
      sendTrack({ type: "dining_pick", targetType: "DINING", targetId: mode });
      if (mode === "first") {
        if (cuisine !== "any") sendTrack({ type: "dining_cuisine", targetType: "DINING", targetId: cuisine });
        sendTrack({ type: "dining_community", targetType: "DINING", targetId: loc === "near" ? "near-me" : loc === "community" ? slugify(community) : "anywhere" });
      }
      requestAnimationFrame(() => resultRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
    } catch {
      setError("We couldn't reach the picker. Check your connection and try again.");
    } finally {
      setLoading(false);
    }
  }

  function applySuggestion(s: string) {
    const o: Record<string, unknown> = {};
    if (s === "wider_radius") { const m = Math.min(50, miles * 2); setMiles(m); o.miles = m; }
    if (s === "anywhere") { setLoc("any"); o.location = "any"; }
    if (s === "any_cuisine") { setCuisine("any"); o.cuisine = "any"; }
    if (s === "any_budget") { setBudget(null); o.budget = null; }
    if (s === "fewer_extras") { setFeatures([]); o.features = []; }
    if (s === "any_meal") { setMeal("any"); o.meal = "any"; }
    if (s === "other_time") { setWhen("tomorrow"); o.when = "tomorrow"; }
    void pick("first", o);
  }

  async function share(r: PublicRestaurant) {
    const url = `${window.location.origin}${r.profileUrl}`;
    const text = `Let's eat at ${r.name}! Found with the T County Dining Guide.`;
    trackDiningClick(r.id, "share");
    try {
      if (navigator.share) { await navigator.share({ title: r.name, text, url }); return; }
      await navigator.clipboard.writeText(`${text} ${url}`);
      setShared("Link copied! Paste it to your group chat.");
    } catch { /* closed the share sheet */ }
  }

  const toggleFeature = (k: string) => setFeatures((f) => (f.includes(k) ? f.filter((x) => x !== k) : [...f, k]));
  const r = result?.pick ?? null;
  const repickMessage = lastMode === "again" && repicks >= 2 ? REPICK_MESSAGES[(repicks - 2) % REPICK_MESSAGES.length] : null;

  // eslint-disable-next-line react-hooks/exhaustive-deps, react-hooks/set-state-in-effect
  useEffect(() => { if (loc === "near" && !coords && geoState === "idle") askLocation(); }, [loc]);

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:items-start">
      <div ref={formRef} className="card space-y-6 p-5 sm:p-6" data-testid="picker-form">
        <fieldset>
          <legend className="font-display text-lg font-bold text-navy-900">What are you hungry for?</legend>
          <div className="mt-3 flex flex-wrap gap-2">
            <Chip active={meal === "any"} onClick={() => setMeal("any")}>Anything</Chip>
            {MEALS.map((m) => <Chip key={m.key} active={meal === m.key} onClick={() => setMeal(m.key)} testid={`meal-${m.key}`}>{m.label}</Chip>)}
          </div>
        </fieldset>

        <div>
          <label htmlFor="cuisine" className="font-display text-lg font-bold text-navy-900">Cuisine</label>
          <select id="cuisine" className="input mt-2" value={cuisine} onChange={(e) => setCuisine(e.target.value)} data-testid="picker-cuisine">
            <option value="any">Surprise me (any cuisine)</option>
            {cuisines.map((c) => <option key={c.slug} value={c.slug}>{c.label}</option>)}
          </select>
        </div>

        <fieldset>
          <legend className="font-display text-lg font-bold text-navy-900">Where?</legend>
          <div className="mt-3 flex flex-wrap gap-2">
            <Chip active={loc === "any"} onClick={() => setLoc("any")}>Anywhere in T County</Chip>
            {!!communities.length && <Chip active={loc === "community"} onClick={() => setLoc("community")} testid="loc-community">A community</Chip>}
            <Chip active={loc === "near"} onClick={() => setLoc("near")} testid="loc-near"><LocateFixed className="mr-1 inline h-4 w-4" aria-hidden />Near me</Chip>
          </div>
          {loc === "community" && (
            <select aria-label="Community" className="input mt-3" value={community} onChange={(e) => setCommunity(e.target.value)} data-testid="picker-community">
              {communities.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          )}
          {loc === "near" && (
            <div className="mt-3 space-y-2">
              <label className="label" htmlFor="miles">Within</label>
              <select id="miles" className="input" value={miles} onChange={(e) => setMiles(Number(e.target.value))}>
                {[3, 5, 10, 15, 25].map((m) => <option key={m} value={m}>{m} miles</option>)}
              </select>
              <p className="help">
                {coords ? "Using your approximate location for this search only. It isn't saved."
                  : geoState === "asking" ? "Asking your browser for your location…"
                  : geoState === "denied" ? "Location access was blocked. Choose a community instead, or allow location access in your browser settings."
                  : geoState === "unsupported" ? "Your browser can't share a location. Choose a community instead."
                  : "We'll ask your browser for your location. It's used for this search only and never saved."}
              </p>
            </div>
          )}
        </fieldset>

        <fieldset>
          <legend className="font-display text-lg font-bold text-navy-900">When?</legend>
          <div className="mt-3 flex flex-wrap gap-2">
            {([["now", "Right now"], ["later", "Later today"], ["tomorrow", "Tomorrow"], ["date", "Pick a day"]] as const).map(([k, l]) => (
              <Chip key={k} active={when === k} onClick={() => setWhen(k)} testid={`when-${k}`}>{l}</Chip>
            ))}
          </div>
          {when !== "now" && (
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              {when === "date" && (
                <div><label className="label" htmlFor="pick-date">Date</label><input id="pick-date" type="date" className="input" min={today} value={date} onChange={(e) => setDate(e.target.value)} /></div>
              )}
              <div><label className="label" htmlFor="pick-time">Time</label><input id="pick-time" type="time" step={900} className="input" value={time} onChange={(e) => setTime(e.target.value)} data-testid="picker-time" /></div>
            </div>
          )}
        </fieldset>

        <fieldset>
          <legend className="font-display text-lg font-bold text-navy-900">Budget</legend>
          <div className="mt-3 flex flex-wrap gap-2">
            <Chip active={budget === null} onClick={() => setBudget(null)}>Any</Chip>
            {PRICE_LEVELS.map((p) => <Chip key={p.level} active={budget === p.level} onClick={() => setBudget(p.level)}>{p.symbol} {p.label}</Chip>)}
          </div>
        </fieldset>

        <div>
          <button type="button" className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-hillside-700" aria-expanded={advanced} onClick={() => setAdvanced((a) => !a)}>
            <SlidersHorizontal className="h-4 w-4" aria-hidden /> {advanced ? "Hide extras" : `More options${features.length ? ` (${features.length})` : ""}`}
          </button>
          {advanced && (
            <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label="Extras">
              {FEATURE_FILTERS.map((f) => <Chip key={f.key} active={features.includes(f.key)} onClick={() => toggleFeature(f.key)} testid={`feature-${f.key}`}>{f.label}</Chip>)}
            </div>
          )}
        </div>

        {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

        <div className="flex flex-col gap-2 sm:flex-row">
          <button type="button" className="btn-accent min-h-12 flex-1 text-base font-bold" onClick={() => pick("first")} disabled={loading} data-testid="pick-button">
            {loading ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden /> : <Dices className="h-5 w-5" aria-hidden />} Pick Where We Eat!
          </button>
          <button type="button" className="btn-secondary min-h-12" onClick={() => pick("surprise")} disabled={loading} data-testid="surprise-button">
            <Sparkles className="h-4 w-4" aria-hidden /> Surprise Me
          </button>
        </div>
        <p className="text-xs text-slate-500">Every matching restaurant has the same chance. Sponsors and paid listings never change what you get.</p>
      </div>

      <div ref={resultRef} aria-live="polite" className="scroll-mt-24">
        {loading && (
          <div className="card flex min-h-64 flex-col items-center justify-center gap-3 p-8 text-center motion-safe:animate-pulse">
            <Dices className="h-12 w-12 text-sunset-500 motion-safe:animate-spin" aria-hidden />
            <p className="font-display text-lg font-bold text-navy-900">Picking somewhere tasty…</p>
          </div>
        )}
        {!loading && !result && (
          <div className="card flex min-h-64 flex-col items-center justify-center gap-3 bg-cream p-8 text-center">
            <span className="text-5xl" aria-hidden>🍔🍕🌮</span>
            <p className="font-display text-xl font-bold text-navy-900">Can’t decide? We’ll pick for you.</p>
            <p className="max-w-sm text-sm text-slate-600">Choose as much or as little as you like, then tap the big orange button. We only suggest places our hours show are open.</p>
          </div>
        )}
        {!loading && result && !r && result.empty && (
          <div className="card space-y-4 p-6" data-testid="picker-empty">
            <span className="text-4xl" aria-hidden>🤔</span>
            <p className="font-display text-xl font-bold text-navy-900">No match this time</p>
            <p className="text-slate-700">{result.empty.message}</p>
            {!!result.empty.suggestions.length && (
              <div className="flex flex-wrap gap-2">
                {result.empty.suggestions.map((s) => <button key={s} type="button" className="btn-secondary btn-sm" onClick={() => applySuggestion(s)}>{SUGGESTION_LABEL[s] ?? s}</button>)}
              </div>
            )}
            <p className="text-sm text-slate-500">Know a place we’re missing? <Link href={SUGGEST_PATH} className="font-semibold text-hillside-700 underline">Suggest a restaurant</Link>.</p>
          </div>
        )}
        {!loading && result && r && (
          <article className="card overflow-hidden" data-testid="picker-result">
            <div className="bg-navy-900 px-5 py-3 text-white">
              <p className="text-sm font-semibold text-sunset-400">{repickMessage ?? (lastMode === "surprise" ? "Surprise! How about…" : "We picked…")}</p>
            </div>
            {r.image && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={r.image.url} alt={r.image.alt} className="h-48 w-full object-cover" style={{ objectPosition: r.image.focus }} />
            )}
            <div className="space-y-4 p-5">
              <div>
                <h2 className="font-display text-2xl font-bold text-navy-900 sm:text-3xl" data-testid="pick-name">{r.name}</h2>
                <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-slate-600">
                  {r.city && <span className="inline-flex items-center gap-1"><MapPin className="h-4 w-4" aria-hidden />{r.city}</span>}
                  {r.distance != null && <span>· about {r.distance} mi away</span>}
                  {r.priceSymbol && <span>· {r.priceSymbol} {r.price}</span>}
                </p>
                {!!r.cuisines.length && <p className="mt-1 font-semibold text-hillside-700">{r.cuisines.join(" · ")}</p>}
              </div>
              {r.hoursLabel && (
                <div className="rounded-xl bg-hillside-50 p-3 text-sm">
                  <p className="flex items-center gap-1.5 font-semibold text-hillside-700"><Clock className="h-4 w-4" aria-hidden /> {result.at}: {r.hoursLabel}</p>
                  <p className="mt-1 text-slate-600">Based on scheduled hours{r.hoursVerified ? ` last verified ${r.hoursVerified}` : ""}, not live status. Holiday hours and surprises happen, so a quick call never hurts.</p>
                </div>
              )}
              {r.summary && <p className="text-slate-700">{r.summary}</p>}
              {!!r.popularItems.length && <p className="text-sm text-slate-600"><span className="font-semibold">Known for:</span> {r.popularItems.join(", ")}</p>}
              {!!r.features.length && <div className="flex flex-wrap gap-1.5">{r.features.map((f) => <span key={f} className="badge-gray">{f}</span>)}</div>}
              {[...r.kids, ...r.specials].map((o) => <div key={o.id} className="rounded-xl border border-orange-200 bg-orange-50/50 p-3"><OfferDetails o={o} /></div>)}
              <RestaurantActions r={r} />
              <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-4">
                <button type="button" className="btn-primary" onClick={() => pick(lastMode === "surprise" ? "surprise" : "again")} data-testid="pick-again"><RefreshCw className="h-4 w-4" aria-hidden /> Pick Again</button>
                <button type="button" className="btn-secondary" onClick={() => formRef.current?.scrollIntoView({ behavior: "smooth" })}><SlidersHorizontal className="h-4 w-4" aria-hidden /> Change Filters</button>
                <button type="button" className="btn-secondary" onClick={() => share(r)}><Share2 className="h-4 w-4" aria-hidden /> Share</button>
              </div>
              {shared && <p role="status" className="text-sm text-hillside-700">{shared}</p>}
              <p className="text-xs text-slate-500">
                {result.count === 1 ? "This is the only match for your choices." : `${result.count} restaurants match.`}
                {result.exhausted ? " You've seen them all, so we're starting over." : ""}
              </p>
            </div>
          </article>
        )}
      </div>
    </div>
  );
}
