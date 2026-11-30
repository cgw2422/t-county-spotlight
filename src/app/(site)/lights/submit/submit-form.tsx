"use client";
import { useActionState, useState } from "react";
import Link from "next/link";
import { CheckCircle2, Loader2 } from "lucide-react";
import { FormMessage, type ActionState } from "@/components/ui/form-message";
import { ResidentPhotoField } from "@/components/public/resident-photo-field";
import { ADMISSIONS, ADMISSION_LABEL, CATEGORIES, CATEGORY_EMOJI, CATEGORY_LABEL, RELATIONSHIPS, RELATIONSHIP_LABEL } from "@/lib/lights/shared";
import { submitLightDisplay } from "../actions";
import { LightHoursEditor } from "@/components/lights/hours-editor";

function Err({ state, name }: { state: ActionState; name: string }) {
  const m = state?.fieldErrors?.[name];
  return m ? <p id={`${name}-err`} className="mt-1 text-sm text-red-600">{m}</p> : null;
}

export function LightSubmitForm({ communities, stamp, season }: { communities: string[]; stamp: { t: string; sig: string }; season: number }) {
  const [state, action, pending] = useActionState(submitLightDisplay, null);
  const [relationship, setRelationship] = useState("");
  const [category, setCategory] = useState("");
  const [admission, setAdmission] = useState("free");
  const inv = (n: string) => (state?.fieldErrors?.[n] ? { "aria-invalid": true, "aria-describedby": `${n}-err` } : {});
  if (state?.ok) {
    return (
      <div role="status" className="card p-8 text-center" data-testid="submit-done">
        <CheckCircle2 className="mx-auto h-12 w-12 text-hillside-600" aria-hidden />
        <h2 className="mt-4 font-display text-2xl font-semibold text-navy-900">Thank you!</h2>
        <p className="mx-auto mt-2 max-w-md text-slate-600">{state.message}</p>
        <Link href="/lights/" className="btn-primary mt-6">Back to the lights map</Link>
      </div>
    );
  }
  const label = "label";
  return (
    <form action={action} className="card space-y-5 p-5 sm:p-8" noValidate data-testid="lights-submit-form">
      <input type="hidden" name="t" value={stamp.t} /><input type="hidden" name="sig" value={stamp.sig} />
      <div className="hidden" aria-hidden><label>Website <input name="website_url" tabIndex={-1} autoComplete="off" /></label></div>
      <fieldset>
        <legend className={label}>How are you connected to this display? <span className="text-red-600">*</span></legend>
        <div className="mt-1 grid gap-2">
          {RELATIONSHIPS.map((r) => (
            <label key={r} className="flex min-h-11 items-center gap-3 rounded-xl border border-slate-200 px-3 py-2 has-[:checked]:border-navy-900 has-[:checked]:bg-slate-50">
              <input type="radio" name="relationship" value={r} required checked={relationship === r} onChange={() => setRelationship(r)} className="h-4 w-4" />
              <span className="text-sm text-slate-800">{RELATIONSHIP_LABEL[r]}</span>
            </label>
          ))}
        </div>
        <Err state={state} name="relationship" />
        {relationship === "nominating" && (
          <p className="mt-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">Thanks for spreading the cheer! If this is a private home, we’ll only list it after we confirm the owner is happy to be included.</p>
        )}
      </fieldset>
      <div>
        <label className={label} htmlFor="name">Display name <span className="text-red-600">*</span></label>
        <input id="name" name="name" className="input" required maxLength={120} placeholder="e.g. Candy Cane Lane Light Show" {...inv("name")} />
        <p className="help">Please don’t use a family’s name. Describe the display instead.</p>
        <Err state={state} name="name" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className={label} htmlFor="address">Street address <span className="text-red-600">*</span></label>
          <input id="address" name="address" className="input" required maxLength={200} autoComplete="street-address" {...inv("address")} />
          <Err state={state} name="address" />
        </div>
        <div>
          <label className={label} htmlFor="community">Community <span className="text-red-600">*</span></label>
          <input id="community" name="community" className="input" required list="lights-communities" maxLength={80} placeholder="Dover, New Philadelphia…" {...inv("community")} />
          <datalist id="lights-communities">{communities.map((c) => <option key={c} value={c} />)}</datalist>
          <Err state={state} name="community" />
        </div>
      </div>
      <fieldset>
        <legend className={label}>Display type <span className="text-red-600">*</span></legend>
        <div className="mt-1 grid grid-cols-1 gap-2 sm:grid-cols-2">
          {CATEGORIES.map((c) => (
            <label key={c} className="flex min-h-11 items-center gap-3 rounded-xl border border-slate-200 px-3 py-2 has-[:checked]:border-navy-900 has-[:checked]:bg-slate-50">
              <input type="radio" name="category" value={c} required checked={category === c} onChange={() => setCategory(c)} className="h-4 w-4" />
              <span className="text-sm text-slate-800">{CATEGORY_EMOJI[c]} {CATEGORY_LABEL[c]}</span>
            </label>
          ))}
        </div>
        <Err state={state} name="category" />
      </fieldset>
      <div>
        <label className={label} htmlFor="description">Description <span className="text-red-600">*</span></label>
        <textarea id="description" name="description" className="input min-h-28" required maxLength={2000} placeholder="What makes it special? Music, inflatables, a walk-through path…" {...inv("description")} />
        <Err state={state} name="description" />
      </div>
      <ResidentPhotoField initial={[]} purpose="lights" max={4} help="Up to 4 photos (optional). Photos taken from the street are best." />
      <Err state={state} name="photos" />
      <fieldset>
        <legend className={label}>When are the lights on?</legend>
        <p className="help mb-2 mt-0">Pick the times and tap “Every day”, or choose “Not sure yet”. You can set different hours for some days, past midnight, and holidays.</p>
        <LightHoursEditor name="schedule" season={season} simple />
        <Err state={state} name="schedule" />
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="sm:col-span-3">
          <label className={label} htmlFor="hours">Anything else about the hours? (optional)</label>
          <input id="hours" name="hours" className="input" maxLength={120} placeholder="e.g. Music show every half hour" />
        </div>
        <div><label className={label} htmlFor="startDate">First night (optional)</label><input id="startDate" name="startDate" type="date" className="input" /></div>
        <div><label className={label} htmlFor="endDate">Last night (optional)</label><input id="endDate" name="endDate" type="date" className="input" {...inv("endDate")} /><Err state={state} name="endDate" /></div>
        <div><label className={label} htmlFor="radioFrequency">FM radio station</label><input id="radioFrequency" name="radioFrequency" className="input" maxLength={40} placeholder="e.g. 88.5 FM" /></div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className={label} htmlFor="admission">Admission</label>
          <select id="admission" name="admission" className="input" value={admission} onChange={(e) => setAdmission(e.target.value)}>
            {ADMISSIONS.map((a) => <option key={a} value={a}>{ADMISSION_LABEL[a]}</option>)}
          </select>
        </div>
        {admission !== "free" && <div><label className={label} htmlFor="admissionDetails">Cost details</label><input id="admissionDetails" name="admissionDetails" className="input" maxLength={200} placeholder="$10 per car" /></div>}
      </div>
      <div>
        <label className={label} htmlFor="website">Website or event page (optional)</label>
        <input id="website" name="website" type="url" className="input" maxLength={500} placeholder="https://" />
      </div>
      <div>
        <label className={label} htmlFor="email">Your email <span className="text-red-600">*</span></label>
        <input id="email" name="email" type="email" className="input" required maxLength={200} autoComplete="email" {...inv("email")} />
        <p className="help">Private: only our team sees it, in case we have a question. It’s never shown on the site.</p>
        <Err state={state} name="email" />
      </div>
      <label className="flex items-start gap-3 text-sm text-slate-700">
        <input type="checkbox" name="consent" className="mt-1 h-4 w-4" required />
        <span>The details are accurate to the best of my knowledge and don’t include anyone’s name, phone number or email.</span>
      </label>
      <Err state={state} name="consent" />
      <FormMessage state={state?.ok ? null : state} />
      <button type="submit" disabled={pending} className="btn-primary w-full sm:w-auto" data-testid="lights-submit">{pending ? <Loader2 className="h-4 w-4 animate-spin" /> : null} Submit for review</button>
    </form>
  );
}
