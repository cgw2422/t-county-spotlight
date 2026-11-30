"use client";
import { useActionState } from "react";
import Link from "next/link";
import { CheckCircle2, Loader2 } from "lucide-react";
import { FormMessage, type ActionState } from "@/components/ui/form-message";
import { requestLightChange } from "../actions";

function Err({ state, name }: { state: ActionState; name: string }) {
  const m = state?.fieldErrors?.[name];
  return m ? <p className="mt-1 text-sm text-red-600">{m}</p> : null;
}

export function ReportForm({ display, displayName, initialKind }: { display: string | null; displayName: string | null; initialKind: string }) {
  const [state, action, pending] = useActionState(requestLightChange, null);
  if (state?.ok) {
    return (
      <div role="status" className="card p-8 text-center" data-testid="report-done">
        <CheckCircle2 className="mx-auto h-12 w-12 text-hillside-600" aria-hidden />
        <p className="mt-3 text-slate-700">{state.message}</p>
        <Link href="/lights/" className="btn-primary mt-6">Back to the lights map</Link>
      </div>
    );
  }
  return (
    <form action={action} className="card space-y-4 p-5 sm:p-8" data-testid="report-form">
      {display && <input type="hidden" name="display" value={display} />}
      <div className="hidden" aria-hidden><label>Website <input name="website_url" tabIndex={-1} autoComplete="off" /></label></div>
      {displayName && <p className="rounded-xl bg-slate-50 p-3 text-sm">About: <strong>{displayName}</strong></p>}
      <fieldset>
        <legend className="label">What would you like?</legend>
        <div className="mt-1 grid gap-2 sm:grid-cols-3">
          {[["correction", "Fix something"], ["removal", "Remove my home"], ["other", "Something else"]].map(([v, l]) => (
            <label key={v} className="flex min-h-11 items-center gap-2 rounded-xl border border-slate-200 px-3 has-[:checked]:border-navy-900 has-[:checked]:bg-slate-50">
              <input type="radio" name="kind" value={v} defaultChecked={v === initialKind} className="h-4 w-4" /> <span className="text-sm">{l}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <div>
        <label className="label" htmlFor="message">Details</label>
        <textarea id="message" name="message" className="input min-h-28" required maxLength={2000} placeholder={displayName ? "What should we change?" : "Which display, and what should we change?"} />
        <Err state={state} name="message" />
      </div>
      <div>
        <label className="label" htmlFor="email">Email (optional)</label>
        <input id="email" name="email" type="email" className="input" maxLength={200} />
        <p className="help">Only if you’d like a reply. Kept private.</p>
        <Err state={state} name="email" />
      </div>
      <FormMessage state={state?.ok ? null : state} />
      <button type="submit" className="btn-primary" disabled={pending} data-testid="report-submit">{pending && <Loader2 className="h-4 w-4 animate-spin" />} Send request</button>
    </form>
  );
}
