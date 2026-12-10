"use client";
import { useEffect, useRef, useState } from "react";
import { CalendarX2, Copy, Moon, Plus, Trash2 } from "lucide-react";
import { DAY_NAMES } from "@/components/public/hours";
import { cn } from "@/lib/utils";
import {
  EDIT_ORDER, MAX_PERIODS, MAX_SPECIAL, WEEKDAYS, WEEKEND, emptySchedule, pastMidnight,
  type DayHours, type DayKey, type DayStatus, type LightSchedule, type Period, type SpecialDate,
} from "@/lib/lights/schedule";

type Props = {
  /** Hidden input name carrying the schedule JSON. */
  name: string;
  defaultValue?: LightSchedule | null;
  /** Christmas season year (quick buttons for Christmas Eve / Day). */
  season: number;
  /** Public form: starts with one "every night" choice; details tucked away. */
  simple?: boolean;
  /** "restaurant": opening-hours wording, restaurant holidays, an "Open 24 hours" fill and no weather notice. */
  variant?: "lights" | "restaurant";
};

const input = "input w-full min-w-0 px-1.5 sm:px-2";

/**
 * Display hours editor (public submission form and admin), modeled on the business hours editor: per-day
 * hours with closed / unknown, several time periods a day, hours past midnight, copy to other days, quick fills,
 * special dates (Christmas Eve, Christmas Day…) and a weather notice. Stored as JSON in a hidden input.
 */
export function LightHoursEditor({ name, defaultValue, season, simple = false, variant = "lights" }: Props) {
  const rest = variant === "restaurant";
  const W = rest
    ? { on: "Open", from: "opens at", to: "closes at", past: "Past midnight (closes the next morning)", that: "Hours that day" }
    : { on: "Lights on", from: "on from", to: "off at", past: "Past midnight (off the next morning)", that: "Lights that day" };
  const [s, setS] = useState<LightSchedule>(() => defaultValue ?? emptySchedule());
  const known = s.days.some((d) => d.status !== "unknown") || s.special.length > 0;
  const [mode, setMode] = useState<"set" | "unknown">(known ? "set" : "unknown");
  const [quick, setQuick] = useState<Period>(() => s.days.find((d) => d.status === "open")?.periods[0] ?? { open: "17:00", close: "22:00" });
  const [byDay, setByDay] = useState(!simple || (known && new Set(s.days.map((d) => JSON.stringify([d.status, d.periods]))).size > 1));
  const [showSpecial, setShowSpecial] = useState(!simple || s.special.length > 0);
  const hidden = useRef<HTMLInputElement>(null);
  const value = mode === "unknown" ? { ...emptySchedule(), weatherDependent: s.weatherDependent } : s;
  const json = JSON.stringify(value);
  const last = useRef(json);
  useEffect(() => {
    if (json === last.current) return;
    last.current = json;
    hidden.current?.dispatchEvent(new Event("input", { bubbles: true })); // marks admin forms as changed
  }, [json]);

  const setDay = (day: DayKey, patch: Partial<DayHours>) => setS((x) => ({ ...x, days: x.days.map((d) => (d.day === day ? { ...d, ...patch } : d)) }));
  const applyTo = (days: DayKey[], src: { status: DayStatus; periods: Period[] }) =>
    setS((x) => ({ ...x, days: x.days.map((d) => (days.includes(d.day) ? { ...d, status: src.status, periods: src.periods.map((p) => ({ ...p })) } : d)) }));
  const applyQuick = (days: DayKey[]) => { setMode("set"); applyTo(days, { status: "open", periods: [quick] }); };
  const setSpecial = (i: number, patch: Partial<SpecialDate>) => setS((x) => ({ ...x, special: x.special.map((sp, j) => (j === i ? { ...sp, ...patch } : sp)) }));
  const addSpecial = (date: string, status: "open" | "closed" = "closed", note?: string) => {
    setShowSpecial(true); setMode("set");
    setS((x) => (x.special.some((sp) => sp.date === date) || x.special.length >= MAX_SPECIAL ? x : { ...x, special: [...x.special, { date, status, periods: status === "open" ? [{ ...quick }] : [], ...(note ? { note } : {}) }] }));
  };

  const periodsField = (periods: Period[], onChange: (p: Period[]) => void, label: string) => (
    <div className="space-y-1.5">
      {periods.map((p, i) => (
        <div key={i} className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)_auto] items-center gap-1.5">
          <input type="time" aria-label={`${label} ${W.from}`} className={input} value={p.open} onChange={(e) => onChange(periods.map((x, j) => (j === i ? { ...x, open: e.target.value } : x)))} />
          <span className="text-slate-400">–</span>
          <input type="time" aria-label={`${label} ${W.to}`} className={input} value={p.close} onChange={(e) => onChange(periods.map((x, j) => (j === i ? { ...x, close: e.target.value } : x)))} />
          {periods.length > 1 ? <button type="button" onClick={() => onChange(periods.filter((_, j) => j !== i))} className="grid h-9 w-9 place-items-center rounded-full text-slate-500 hover:bg-slate-100" aria-label={`Remove ${label} time ${i + 1}`}><Trash2 className="h-4 w-4" /></button> : <span className="w-9" />}
          {p.open && p.close && pastMidnight(p) && <span className="col-span-4 flex items-center gap-1 text-xs text-navy-700"><Moon className="h-3.5 w-3.5" /> {W.past}</span>}
        </div>
      ))}
      {periods.length < MAX_PERIODS && <button type="button" onClick={() => onChange([...periods, { open: "", close: "" }])} className="inline-flex min-h-8 items-center gap-1 text-xs font-semibold text-brand-700 hover:underline"><Plus className="h-3.5 w-3.5" /> Add another time</button>}
    </div>
  );

  return (
    <div className="space-y-3" data-testid="hours-editor">
      <input ref={hidden} type="hidden" name={name} value={json} />
      <div className="grid gap-2 sm:grid-cols-2">
        <label className={cn("flex min-h-11 items-center gap-2 rounded-xl border px-3 text-sm", mode === "set" ? "border-navy-900 bg-slate-50" : "border-slate-200")}>
          <input type="radio" checked={mode === "set"} onChange={() => setMode("set")} className="h-4 w-4" data-testid="hours-mode-set" /> I know the hours
        </label>
        <label className={cn("flex min-h-11 items-center gap-2 rounded-xl border px-3 text-sm", mode === "unknown" ? "border-navy-900 bg-slate-50" : "border-slate-200")}>
          <input type="radio" checked={mode === "unknown"} onChange={() => setMode("unknown")} className="h-4 w-4" data-testid="hours-mode-unknown" /> Not sure yet
        </label>
      </div>

      {mode === "set" && (
        <>
          <div className="rounded-xl border border-slate-200 p-3">
            <p className="text-sm font-semibold text-slate-800">{W.on}</p>
            <div className="mt-2 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-1.5">
              <input type="time" aria-label={rest ? "Opens at" : "Lights on from"} className={input} value={quick.open} onChange={(e) => setQuick((q) => ({ ...q, open: e.target.value }))} data-testid="quick-open" />
              <span className="text-slate-400">–</span>
              <input type="time" aria-label={rest ? "Closes at" : "Lights off at"} className={input} value={quick.close} onChange={(e) => setQuick((q) => ({ ...q, close: e.target.value }))} data-testid="quick-close" />
            </div>
            <div className="mt-2 flex flex-wrap gap-2">
              <button type="button" onClick={() => applyQuick(EDIT_ORDER)} className="btn-secondary btn-sm" data-testid="quick-every-day">Every day</button>
              <button type="button" onClick={() => applyQuick(WEEKDAYS)} className="btn-secondary btn-sm">Weekdays (Mon–Fri)</button>
              <button type="button" onClick={() => applyQuick(WEEKEND)} className="btn-secondary btn-sm">Weekends (Sat–Sun)</button>
              {rest && <button type="button" onClick={() => { setMode("set"); applyTo(EDIT_ORDER, { status: "open", periods: [{ open: "00:00", close: "23:59" }] }); }} className="btn-secondary btn-sm" data-testid="quick-24h">Open 24 hours</button>}
            </div>
            {simple && !byDay && <button type="button" onClick={() => setByDay(true)} className="mt-2 text-sm font-semibold text-brand-700 underline" data-testid="hours-by-day">Different hours on some days?</button>}
          </div>

          {byDay && (
            <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200" data-testid="hours-days">
              {s.days.map((d) => (
                <li key={d.day} className="space-y-2 px-3 py-2.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="w-24 text-sm font-semibold text-slate-800">{DAY_NAMES[d.day]}</span>
                    <select aria-label={`${DAY_NAMES[d.day]} status`} className="input w-auto min-w-0 py-1.5 text-sm" value={d.status} data-testid={`day-status-${d.day}`}
                      onChange={(e) => { const st = e.target.value as DayStatus; setDay(d.day, { status: st, periods: st === "open" ? (d.periods.length ? d.periods : [{ ...quick }]) : [] }); }}>
                      <option value="open">{W.on}</option><option value="closed">Closed</option><option value="unknown">Not sure</option>
                    </select>
                    <select aria-label={`Copy ${DAY_NAMES[d.day]} to`} className="input ml-auto w-auto min-w-0 py-1.5 text-xs" value=""
                      onChange={(e) => { const v = e.target.value; if (!v) return; applyTo(v === "all" ? EDIT_ORDER : v === "weekdays" ? WEEKDAYS : v === "weekend" ? WEEKEND : [v as DayKey], d); e.target.value = ""; }}>
                      <option value="">Copy to…</option><option value="all">All days</option><option value="weekdays">Weekdays</option><option value="weekend">Weekends</option>
                      {EDIT_ORDER.filter((x) => x !== d.day).map((x) => <option key={x} value={x}>{DAY_NAMES[x]}</option>)}
                    </select>
                  </div>
                  {d.status === "open" && periodsField(d.periods.length ? d.periods : [{ open: "", close: "" }], (p) => setDay(d.day, { periods: p }), DAY_NAMES[d.day])}
                </li>
              ))}
            </ul>
          )}

          <div className="rounded-xl border border-slate-200 p-3">
            <div className="flex flex-wrap items-center gap-2">
              <CalendarX2 className="h-4 w-4 text-slate-500" />
              <span className="text-sm font-semibold text-slate-800">Special hours or closures</span>
              {rest
                ? restaurantHolidays(season).map((h) => <button key={h.date} type="button" onClick={() => addSpecial(h.date, "closed", h.name)} className="btn-ghost btn-sm">+ {h.name}</button>)
                : <>
                  <button type="button" onClick={() => addSpecial(`${season}-12-24`, "open", "Christmas Eve")} className="btn-ghost btn-sm">+ Christmas Eve</button>
                  <button type="button" onClick={() => addSpecial(`${season}-12-25`, "open", "Christmas Day")} className="btn-ghost btn-sm">+ Christmas Day</button>
                </>}
              {!showSpecial && <button type="button" onClick={() => setShowSpecial(true)} className="btn-ghost btn-sm">+ Another date</button>}
            </div>
            {showSpecial && (
              <ul className="mt-2 space-y-2" data-testid="special-dates">
                {s.special.map((sp, i) => (
                  <li key={i} className="space-y-2 rounded-lg bg-slate-50 p-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <input type="date" aria-label="Date" className="input w-auto py-1.5 text-sm" value={sp.date} onChange={(e) => setSpecial(i, { date: e.target.value })} />
                      <select aria-label={W.that} className="input w-auto py-1.5 text-sm" value={sp.status} onChange={(e) => setSpecial(i, { status: e.target.value as "open" | "closed", periods: e.target.value === "open" ? (sp.periods.length ? sp.periods : [{ ...quick }]) : [] })}>
                        <option value="open">Special hours</option><option value="closed">Closed</option>
                      </select>
                      <input aria-label="Note" className="input min-w-0 flex-1 py-1.5 text-sm" placeholder="Note (optional)" maxLength={120} value={sp.note ?? ""} onChange={(e) => setSpecial(i, { note: e.target.value })} />
                      <button type="button" onClick={() => setS((x) => ({ ...x, special: x.special.filter((_, j) => j !== i) }))} className="grid h-9 w-9 place-items-center rounded-full text-slate-500 hover:bg-white" aria-label="Remove date"><Trash2 className="h-4 w-4" /></button>
                    </div>
                    {sp.status === "open" && periodsField(sp.periods.length ? sp.periods : [{ open: "", close: "" }], (p) => setSpecial(i, { periods: p }), sp.note || sp.date)}
                  </li>
                ))}
                {s.special.length < MAX_SPECIAL && <li><button type="button" onClick={() => addSpecial(rest ? nextFreeDate(s.special) : `${season}-12-${String(Math.min(31, 26 + s.special.length)).padStart(2, "0")}`)} className="inline-flex min-h-8 items-center gap-1 text-xs font-semibold text-brand-700 hover:underline"><Copy className="h-3.5 w-3.5" /> Add a date</button></li>}
              </ul>
            )}
          </div>
        </>
      )}
      {!rest && <label className="flex items-start gap-2 text-sm text-slate-700">
        <input type="checkbox" className="mt-0.5 h-4 w-4" checked={s.weatherDependent} onChange={(e) => setS((x) => ({ ...x, weatherDependent: e.target.checked }))} data-testid="weather-dependent" />
        <span>Weather may affect whether the lights are on (high winds, heavy rain or snow)</span>
      </label>}
    </div>
  );
}

const iso = (d: Date) => d.toISOString().slice(0, 10);
/** Thanksgiving (4th Thursday of November) and the winter holidays, for quick "closed" special dates. */
function restaurantHolidays(year: number) {
  const nov1 = new Date(Date.UTC(year, 10, 1));
  const thanksgiving = new Date(Date.UTC(year, 10, 1 + ((4 - nov1.getUTCDay() + 7) % 7) + 21));
  return [
    { date: iso(thanksgiving), name: "Thanksgiving" },
    { date: `${year}-12-24`, name: "Christmas Eve" },
    { date: `${year}-12-25`, name: "Christmas Day" },
    { date: `${year}-12-31`, name: "New Year's Eve" },
    { date: `${year + 1}-01-01`, name: "New Year's Day" },
  ];
}
function nextFreeDate(special: SpecialDate[]) {
  const taken = new Set(special.map((x) => x.date));
  const d = new Date();
  for (let i = 0; i < 400; i++) { const k = iso(new Date(d.getTime() + i * 86400_000)); if (!taken.has(k)) return k; }
  return iso(d);
}
