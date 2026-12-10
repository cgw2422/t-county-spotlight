"use client";
import { useActionState } from "react";
import Link from "next/link";
import { CheckCircle2, Loader2 } from "lucide-react";
import { FormMessage } from "@/components/ui/form-message";
import { suggestDining } from "../actions";
import { GUIDE_PATH } from "@/lib/dining/shared";

const KINDS = [
  ["restaurant", "A restaurant we're missing"],
  ["kids_eat_free", "A Kids Eat Free offer"],
  ["special", "A special or deal"],
  ["hours", "Hours are wrong"],
  ["info", "Other information"],
] as const;

function Err({ name, state }: { name: string; state: Awaited<ReturnType<typeof suggestDining>> }) {
  const m = state?.fieldErrors?.[name];
  return m ? <p className="mt-1 text-sm text-red-600">{m}</p> : null;
}

export function SuggestForm({ stamp, kind, business, communities }: { stamp: { t: string; sig: string }; kind: string; business: { id: string; name: string } | null; communities: string[] }) {
  const [state, action, pending] = useActionState(suggestDining, null);
  if (state?.ok) {
    return (
      <div role="status" className="card p-8 text-center" data-testid="suggest-done">
        <CheckCircle2 className="mx-auto h-12 w-12 text-hillside-600" aria-hidden />
        <p className="mt-3 text-slate-700">{state.message}</p>
        <Link href={GUIDE_PATH} className="btn-primary mt-6">Back to the Dining Guide</Link>
      </div>
    );
  }
  return (
    <form action={action} className="card space-y-4 p-5 sm:p-8" data-testid="suggest-form">
      <input type="hidden" name="t" value={stamp.t} /><input type="hidden" name="sig" value={stamp.sig} />
      {business && <input type="hidden" name="businessId" value={business.id} />}
      <div className="hidden" aria-hidden><label>Website <input name="website_url" tabIndex={-1} autoComplete="off" /></label></div>
      <fieldset>
        <legend className="label">What are you telling us about?</legend>
        <div className="mt-1 grid gap-2 sm:grid-cols-2">
          {KINDS.map(([v, l]) => (
            <label key={v} className="flex min-h-11 items-center gap-2 rounded-xl border border-slate-200 px-3 has-[:checked]:border-navy-900 has-[:checked]:bg-slate-50">
              <input type="radio" name="kind" value={v} defaultChecked={v === kind} className="h-4 w-4" /> <span className="text-sm">{l}</span>
            </label>
          ))}
        </div>
        <Err name="kind" state={state} />
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="restaurantName">Restaurant</label>
          <input id="restaurantName" name="restaurantName" className="input" required maxLength={140} defaultValue={business?.name ?? ""} readOnly={!!business} />
          <Err name="restaurantName" state={state} />
        </div>
        <div>
          <label className="label" htmlFor="community">Community</label>
          <input id="community" name="community" className="input" list="dining-communities" maxLength={80} placeholder="e.g. Dover" />
          <datalist id="dining-communities">{communities.map((c) => <option key={c} value={c} />)}</datalist>
        </div>
      </div>
      <div>
        <label className="label" htmlFor="details">Details</label>
        <textarea id="details" name="details" className="input min-h-32" required maxLength={3000} placeholder="For a Kids Eat Free offer: which days and times, ages, whether an adult meal is needed, dine-in only, and so on." />
        <Err name="details" state={state} />
      </div>
      <div>
        <label className="label" htmlFor="sourceUrl">Where did you see it? (optional link)</label>
        <input id="sourceUrl" name="sourceUrl" type="url" className="input" maxLength={500} placeholder="The restaurant's website or social media post" />
        <p className="help">Offers are only added after our team confirms them with the restaurant or its official website or social media.</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div><label className="label" htmlFor="name">Your name (optional)</label><input id="name" name="name" className="input" maxLength={120} autoComplete="name" /></div>
        <div>
          <label className="label" htmlFor="email">Email (optional)</label>
          <input id="email" name="email" type="email" className="input" maxLength={200} autoComplete="email" />
          <p className="help">Only if we may ask a follow-up question. Kept private.</p>
          <Err name="email" state={state} />
        </div>
      </div>
      <FormMessage state={state?.ok ? null : state} />
      <button className="btn-primary" disabled={pending}>{pending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />} Send to our team</button>
    </form>
  );
}
