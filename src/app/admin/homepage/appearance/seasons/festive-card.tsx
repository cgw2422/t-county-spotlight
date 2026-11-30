"use client";
import { Card } from "@/components/admin/page-header";
import { monthName, type MonthDay } from "@/lib/month-day";
import {
  DEFAULT_FOOTER_MESSAGE, DEFAULT_PROMO, DEFAULT_WINDOWS, ELEMENT_HELP, ELEMENT_LABEL, ELEMENTS, festiveStatus, HOLIDAY_LABEL, INTENSITIES, INTENSITY_HELP,
  INTENSITY_LABEL, safeHref, SUBTLE_SKIPS, THEME_REGISTRY, type FestiveConfig, type FestivePromo, type Holiday,
} from "@/lib/festive";
import { cn } from "@/lib/utils";

const DAYS_IN_MONTH = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

function MonthDayPicker({ label, value, onChange, testid }: { label: string; value: MonthDay; onChange: (v: MonthDay) => void; testid: string }) {
  return (
    <fieldset className="rounded-lg border border-slate-200 p-3">
      <legend className="px-1 text-sm font-semibold text-slate-900">{label}</legend>
      <div className="flex gap-2">
        <select aria-label={`${label} month`} className="input" value={value.month} data-testid={`${testid}-month`}
          onChange={(e) => { const month = Number(e.target.value); onChange({ month, day: Math.min(value.day, DAYS_IN_MONTH[month - 1]) }); }}>
          {Array.from({ length: 12 }, (_, i) => <option key={i} value={i + 1}>{monthName(i + 1)}</option>)}
        </select>
        <select aria-label={`${label} day`} className="input w-24" value={value.day} data-testid={`${testid}-day`} onChange={(e) => onChange({ ...value, day: Number(e.target.value) })}>
          {Array.from({ length: DAYS_IN_MONTH[value.month - 1] }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}
        </select>
      </div>
    </fieldset>
  );
}

/** Holiday decorations (Christmas first): on/off, schedule with manual override, intensity, each decoration and the promo text. */
export function FestiveCard({ value: f, onChange }: { value: FestiveConfig; onChange: (p: Partial<FestiveConfig>) => void }) {
  const setPromo = (p: Partial<FestivePromo>) => onChange({ promo: { ...f.promo, ...p } });
  const hrefErr = (v: string, required: boolean) => (!v ? (required ? "Enter a link." : null) : safeHref(v) ? null : "Use a site path like /lights/ or a full https:// link.");
  const ctaErr = hrefErr(f.promo.ctaHref, true);
  const secErr = hrefErr(f.promo.secondaryHref, false);
  const holidays = THEME_REGISTRY.filter((t) => t.kind === "holiday");
  const text = "input";
  return (
    <Card title="Holiday decorations" description="Sitewide decorations for a holiday, on top of (or instead of) the seasonal colors. When off or past the end date, every decoration disappears and the normal site returns automatically. Logo files, layouts and content are never changed.">
      <div className="space-y-5" data-testid="festive-card">
        <label className="flex min-h-11 items-center gap-3 text-sm font-semibold text-slate-900">
          <input type="checkbox" checked={f.enabled} onChange={(e) => onChange({ enabled: e.target.checked })} className="h-5 w-5 accent-brand-600" data-testid="festive-enabled" />
          Enable holiday decorations
        </label>
        <p className="-mt-3 text-sm text-slate-500" data-testid="festive-status">Draft: {festiveStatus(f)}.</p>

        <fieldset disabled={!f.enabled} className="space-y-5 disabled:opacity-60">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block"><span className="label">Theme</span>
              <select className="input" value={f.theme} data-testid="festive-theme"
                onChange={(e) => { const t = e.target.value as Holiday; onChange({ theme: t, start: DEFAULT_WINDOWS[t].start, end: DEFAULT_WINDOWS[t].end }); }}>
                {holidays.map((t) => <option key={t.key} value={t.key} disabled={!t.available}>{t.label}{t.available ? "" : " (coming later)"}</option>)}
              </select>
              <span className="help">Christmas is ready now. The other holidays are planned; spring, summer, fall and winter colors are set above.</span>
            </label>
            <fieldset>
              <legend className="label">When it shows</legend>
              {([["scheduled", "Automatic by the dates below"], ["on", "On now (ignore the dates)"], ["off", "Off (ignore the dates)"]] as const).map(([m, l]) => (
                <label key={m} className="flex min-h-9 items-center gap-2 text-sm text-slate-700">
                  <input type="radio" name="_festive_mode" checked={f.mode === m} onChange={() => onChange({ mode: m })} className="h-4 w-4 accent-brand-600" data-testid={`festive-mode-${m}`} /> {l}
                </label>
              ))}
            </fieldset>
          </div>

          <div className={cn("grid gap-3 sm:grid-cols-2", f.mode !== "scheduled" && "opacity-60")}>
            <MonthDayPicker label="Starts" value={f.start} onChange={(start) => onChange({ start })} testid="festive-start" />
            <MonthDayPicker label="Ends (last day)" value={f.end} onChange={(end) => onChange({ end })} testid="festive-end" />
            <p className="help sm:col-span-2">Repeats every year (Eastern time). An end date before the start date runs past New Year, like Nov 20 – Jan 6.</p>
          </div>

          <fieldset>
            <legend className="label">Decoration level</legend>
            <div className="grid gap-2 sm:grid-cols-3">
              {INTENSITIES.map((i) => (
                <label key={i} className={cn("flex cursor-pointer flex-col gap-1 rounded-xl border p-3 text-sm", f.intensity === i ? "border-navy-900 bg-slate-50 ring-2 ring-navy-900/10" : "border-slate-200")}>
                  <span className="flex items-center gap-2 font-semibold text-slate-900">
                    <input type="radio" name="_festive_intensity" checked={f.intensity === i} onChange={() => onChange({ intensity: i })} className="h-4 w-4 accent-brand-600" data-testid={`festive-intensity-${i}`} />
                    {INTENSITY_LABEL[i]}{i === "festive" && <span className="text-xs font-normal text-slate-500">(default)</span>}
                  </span>
                  <span className="text-slate-500">{INTENSITY_HELP[i]}</span>
                </label>
              ))}
            </div>
          </fieldset>

          <fieldset>
            <legend className="label">Decorations</legend>
            <ul className="grid gap-x-4 gap-y-1 sm:grid-cols-2">
              {ELEMENTS.map((e) => {
                const skipped = f.intensity === "subtle" && SUBTLE_SKIPS.includes(e);
                const needsStrand = e === "twinkle" && !f.elements.lightStrand;
                return (
                  <li key={e}>
                    <label className="flex items-start gap-2 py-1.5 text-sm">
                      <input type="checkbox" checked={f.elements[e]} onChange={(ev) => onChange({ elements: { ...f.elements, [e]: ev.target.checked } })} className="mt-0.5 h-4 w-4 accent-brand-600" data-testid={`festive-el-${e}`} />
                      <span><span className="font-medium text-slate-900">{ELEMENT_LABEL[e]}</span>
                        <span className="block text-xs text-slate-500">{ELEMENT_HELP[e]}{skipped ? " Not shown at the Subtle level." : ""}{needsStrand ? " Needs the light strand." : ""}</span></span>
                    </label>
                  </li>
                );
              })}
            </ul>
          </fieldset>

          <fieldset className="space-y-3">
            <legend className="label">Homepage promotion</legend>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block"><span className="text-sm font-medium text-slate-700">Small heading</span><input className={text} maxLength={60} value={f.promo.eyebrow} onChange={(e) => setPromo({ eyebrow: e.target.value })} placeholder={DEFAULT_PROMO.eyebrow} /></label>
              <label className="block"><span className="text-sm font-medium text-slate-700">Title</span><input className={text} maxLength={90} value={f.promo.title} onChange={(e) => setPromo({ title: e.target.value })} placeholder={DEFAULT_PROMO.title} data-testid="festive-promo-title" /></label>
              <label className="block sm:col-span-2"><span className="text-sm font-medium text-slate-700">Text</span><textarea className={text} rows={2} maxLength={240} value={f.promo.text} onChange={(e) => setPromo({ text: e.target.value })} placeholder={DEFAULT_PROMO.text} /></label>
              <label className="block"><span className="text-sm font-medium text-slate-700">Button text</span><input className={text} maxLength={40} value={f.promo.ctaLabel} onChange={(e) => setPromo({ ctaLabel: e.target.value })} /></label>
              <label className="block"><span className="text-sm font-medium text-slate-700">Button link</span><input className={text} value={f.promo.ctaHref} onChange={(e) => setPromo({ ctaHref: e.target.value })} placeholder="/lights/" aria-invalid={!!ctaErr} />{ctaErr && <span className="text-xs text-red-700">{ctaErr}</span>}</label>
              <label className="block"><span className="text-sm font-medium text-slate-700">Second link text (optional)</span><input className={text} maxLength={40} value={f.promo.secondaryLabel} onChange={(e) => setPromo({ secondaryLabel: e.target.value })} /></label>
              <label className="block"><span className="text-sm font-medium text-slate-700">Second link</span><input className={text} value={f.promo.secondaryHref} onChange={(e) => setPromo({ secondaryHref: e.target.value })} placeholder="/lights/submit/" aria-invalid={!!secErr} />{secErr && <span className="text-xs text-red-700">{secErr}</span>}</label>
            </div>
            <p className="help">Upcoming Christmas events and articles appear beside it automatically, from existing events and articles with Christmas or holiday words in their titles.</p>
          </fieldset>

          <label className="block"><span className="label">Footer message</span>
            <input className="input" maxLength={80} value={f.footerMessage} onChange={(e) => onChange({ footerMessage: e.target.value })} placeholder={DEFAULT_FOOTER_MESSAGE} data-testid="festive-footer-message" /></label>
          <p className="help -mt-3">Shown while {HOLIDAY_LABEL[f.theme]} decorations are on.</p>
        </fieldset>
      </div>
    </Card>
  );
}
