"use client";
import { useMemo, useState } from "react";
import { ActionForm, Submit, type FormAction } from "@/components/admin/action-form";

/** Prepares a discovery run and shows its upper-bound cost before anything is created or charged. */
export function DiscoveryForm({ action, communities, defaults }: {
  action: FormAction; communities: string[]; defaults: { terms: string[]; perPlace: number; perDetail: number; maxRun: number };
}) {
  const [mode, setMode] = useState<"county" | "communities">("county");
  const [picked, setPicked] = useState<string[]>([]);
  const [terms, setTerms] = useState(defaults.terms.join("\n"));
  const [max, setMax] = useState(120);
  const est = useMemo(() => {
    const t = terms.split(/\n|,/).map((x) => x.trim()).filter(Boolean).length;
    const places = t * (mode === "county" ? 1 : Math.max(1, picked.length)) * max;
    return { places, dollars: Math.ceil(places * (defaults.perPlace + defaults.perDetail)) / 100 };
  }, [terms, mode, picked, max, defaults]);
  return (
    <ActionForm action={action} className="space-y-3">
      <div className="flex flex-wrap gap-4 text-sm">
        <label className="flex min-h-10 items-center gap-2"><input type="radio" name="mode" value="county" checked={mode === "county"} onChange={() => setMode("county")} /> Whole county map area</label>
        <label className="flex min-h-10 items-center gap-2"><input type="radio" name="mode" value="communities" checked={mode === "communities"} onChange={() => setMode("communities")} /> Chosen communities</label>
      </div>
      {mode === "communities" && (
        <div className="grid max-h-48 grid-cols-2 gap-1 overflow-y-auto rounded-xl border border-slate-200 p-2 sm:grid-cols-3">
          {communities.map((c) => (
            <label key={c} className="flex min-h-9 items-center gap-2 text-sm"><input type="checkbox" name="communities" value={c} checked={picked.includes(c)} onChange={(e) => setPicked((p) => (e.target.checked ? [...p, c] : p.filter((x) => x !== c)))} /> {c}</label>
          ))}
        </div>
      )}
      <label className="block text-sm"><span className="label">Search terms (one per line)</span><textarea name="searchTerms" rows={5} className="input" value={terms} onChange={(e) => setTerms(e.target.value)} /></label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm"><span className="label">Most places per search</span><input type="number" name="maxPerSearch" min={1} max={500} className="input" value={max} onChange={(e) => setMax(Math.max(1, Math.min(500, Number(e.target.value) || 1)))} /></label>
        <label className="text-sm"><span className="label">Label (optional)</span><input name="label" className="input" maxLength={120} placeholder="First county-wide discovery" /></label>
      </div>
      <div className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900 ring-1 ring-amber-200" data-testid="estimate">
        Up to <strong>{est.places.toLocaleString()}</strong> places · estimated at most <strong>${est.dollars.toFixed(2)}</strong>
        {est.dollars * 100 > defaults.maxRun && <span className="block font-semibold text-red-700">Above the per-run limit (${(defaults.maxRun / 100).toFixed(2)}); lower the places per search or raise the limit in settings.</span>}
        <span className="block text-xs">Duplicates across searches are free to skip but still counted in this upper bound. Nothing is charged yet.</span>
      </div>
      <Submit className="btn-primary">Prepare run (no charge)</Submit>
    </ActionForm>
  );
}
