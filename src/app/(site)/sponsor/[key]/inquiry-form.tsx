"use client";
import { useActionState } from "react";
import Link from "next/link";
import { CheckCircle2, Loader2 } from "lucide-react";
import { FormMessage, type ActionState } from "@/components/ui/form-message";
import { submitSponsorInquiry } from "../actions";

function Err({ state, name }: { state: ActionState; name: string }) {
  const m = state?.fieldErrors?.[name];
  return m ? <p id={`${name}-err`} className="mt-1 text-sm text-red-600">{m}</p> : null;
}

export function InquiryForm({ resource, levels, stamp, backHref }: { resource: string; levels: { id: string; name: string }[]; stamp: { t: string; sig: string }; backHref: string | null }) {
  const [state, action, pending] = useActionState(submitSponsorInquiry, null);
  const inv = (n: string) => (state?.fieldErrors?.[n] ? { "aria-invalid": true, "aria-describedby": `${n}-err` } : {});
  if (state?.ok) {
    return (
      <div role="status" className="card p-8 text-center" data-testid="inquiry-done">
        <CheckCircle2 className="mx-auto h-12 w-12 text-[#387D14]" aria-hidden />
        <h2 className="mt-4 font-display text-2xl font-bold text-[#0B2340]">Thank you!</h2>
        <p className="mx-auto mt-2 max-w-md text-slate-600">{state.message}</p>
        {backHref && <Link href={backHref} className="btn-primary mt-6">Back</Link>}
      </div>
    );
  }
  return (
    <form action={action} className="card space-y-4 p-5 sm:p-7" noValidate data-testid="inquiry-form">
      <input type="hidden" name="resource" value={resource} />
      <input type="hidden" name="t" value={stamp.t} /><input type="hidden" name="sig" value={stamp.sig} />
      <div className="hidden" aria-hidden><label>Company URL <input name="company_url" tabIndex={-1} autoComplete="off" /></label></div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2"><label className="label" htmlFor="businessName">Business name <span className="text-red-600">*</span></label><input id="businessName" name="businessName" className="input" required maxLength={150} autoComplete="organization" {...inv("businessName")} /><Err state={state} name="businessName" /></div>
        <div><label className="label" htmlFor="contactName">Your name <span className="text-red-600">*</span></label><input id="contactName" name="contactName" className="input" required maxLength={120} autoComplete="name" {...inv("contactName")} /><Err state={state} name="contactName" /></div>
        <div><label className="label" htmlFor="phone">Phone <span className="text-red-600">*</span></label><input id="phone" name="phone" type="tel" className="input" required maxLength={30} autoComplete="tel" {...inv("phone")} /><Err state={state} name="phone" /></div>
        <div className="sm:col-span-2"><label className="label" htmlFor="email">Email <span className="text-red-600">*</span></label><input id="email" name="email" type="email" className="input" required maxLength={200} autoComplete="email" {...inv("email")} /><Err state={state} name="email" /></div>
        <div className="sm:col-span-2"><label className="label" htmlFor="website">Website or Facebook page (optional)</label><input id="website" name="website" className="input" maxLength={300} placeholder="facebook.com/yourbusiness" {...inv("website")} /><Err state={state} name="website" /></div>
        {levels.length > 0 && (
          <div className="sm:col-span-2"><label className="label" htmlFor="levelId">Sponsorship level of interest</label>
            <select id="levelId" name="levelId" className="input" defaultValue=""><option value="">Not sure yet</option>{levels.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select></div>
        )}
        <div className="sm:col-span-2"><label className="label" htmlFor="message">Message (optional)</label><textarea id="message" name="message" className="input min-h-24" maxLength={2000} placeholder="Anything you'd like us to know?" /></div>
      </div>
      <FormMessage state={state?.ok ? null : state} />
      <button type="submit" disabled={pending} className="btn w-full bg-[#FF8508] text-[#0B2340] hover:bg-[#ff9b3a] sm:w-auto" data-testid="inquiry-submit">{pending && <Loader2 className="h-4 w-4 animate-spin" />} Send inquiry</button>
      <p className="text-xs text-slate-500">No account, listing or payment needed. We’ll contact you personally to talk about options. Your contact details stay private.</p>
    </form>
  );
}
