"use client";
import { useRef, useState, useTransition } from "react";
import { CommunityField } from "@/components/public/community-field";
import { isCommunityError, readCommunity } from "@/lib/outside-county";
import dynamic from "next/dynamic";
import { Loader2, MapPin } from "lucide-react";
import { ActionForm, Submit } from "@/components/admin/action-form";
import { PhotoManager } from "@/components/admin/photo-manager";
import { ADMISSIONS, ADMISSION_LABEL, CATEGORIES, CATEGORY_LABEL, PERMISSION_LABEL, PERMISSION_STATUSES } from "@/lib/lights/shared";
import { geocodeAction, saveDisplayAction } from "../../actions";
import { LightHoursEditor } from "@/components/lights/hours-editor";
import type { LightSchedule } from "@/lib/lights/schedule";

const PinPicker = dynamic(() => import("@/components/lights/map").then((m) => m.PinPicker), { ssr: false, loading: () => <div className="h-72 animate-pulse rounded-xl bg-slate-100" /> });

export type DisplayFormValues = {
  id: string | null; name: string; category: string; community: string; outsideCounty: boolean; state: string | null; address: string; description: string; hours: string; schedule: LightSchedule | null; startDate: string; endDate: string;
  admission: string; admissionDetails: string; radioFrequency: string; website: string; permissionStatus: string; adminNotes: string; season: number;
  photos: string[]; latitude: number | null; longitude: number | null; featured: boolean; status: string;
};

export function DisplayForm({ v }: { v: DisplayFormValues }) {
  const [lat, setLat] = useState(v.latitude);
  const [lng, setLng] = useState(v.longitude);
  const [manual, setManual] = useState(false);
  const [address, setAddress] = useState(v.address);
  const [lookup, setLookup] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const formEl = useRef<HTMLFormElement | null>(null);
  const find = () => start(async () => {
    setLookup(null);
    // The community picker's current choice (a T County community, or Outside of T County with town + state).
    const fd = formEl.current ? new FormData(formEl.current) : new FormData();
    const place = readCommunity((k) => String(fd.get(k) ?? ""), { allowOutside: true });
    if (!place || isCommunityError(place)) { setLookup(place?.error ?? "Choose the community first."); return; }
    const r = await geocodeAction(address, place.community, place.state);
    if (r) { setLat(r.lat); setLng(r.lng); setManual(false); setLookup("Found. Drag the pin to fine-tune it."); }
    else setLookup("That address wasn't found. Click the map to place the pin.");
  });
  const label = "label";
  return (
    <ActionForm action={saveDisplayAction} className="space-y-5" warnUnsaved formRef={formEl}>
      {v.id && <input type="hidden" name="id" value={v.id} />}
      <input type="hidden" name="latitude" value={lat ?? ""} />
      <input type="hidden" name="longitude" value={lng ?? ""} />
      <input type="hidden" name="pinManual" value={manual ? "1" : "0"} />
      <input type="hidden" name="geocode" value={manual ? "0" : "1"} />
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block sm:col-span-2"><span className={label}>Display name</span><input name="name" required defaultValue={v.name} className="input" /></label>
        <label className="block"><span className={label}>Display type</span>
          <select name="category" defaultValue={v.category} className="input">{CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY_LABEL[c]}</option>)}</select></label>
        <label className="block"><span className={label}>Season (year)</span><input name="season" type="number" min={2020} max={2200} defaultValue={v.season} className="input" /></label>
        <CommunityField className="sm:col-span-2" allowOutside defaultValue={{ community: v.community, outsideCounty: v.outsideCounty, state: v.state }} />
        <label className="block sm:col-span-2"><span className={label}>Street address</span><input name="address" required value={address} onChange={(e) => setAddress(e.target.value)} className="input" /></label>
      </div>
      <div>
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <span className={label}>Map pin</span>
          <button type="button" onClick={find} disabled={pending || !address} className="btn-secondary btn-sm" data-testid="geocode">{pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <MapPin className="h-4 w-4" />} Look up address</button>
          <span className="text-xs text-slate-500" data-testid="pin-coords">{lat != null && lng != null ? `${lat.toFixed(5)}, ${lng.toFixed(5)}` : "No pin yet"}</span>
        </div>
        <PinPicker lat={lat} lng={lng} onChange={(a, b) => { setLat(a); setLng(b); setManual(true); }} />
        <p className="help">{lookup ?? "Click the map or drag the pin to put it exactly where visitors should go (e.g. the best viewing spot on the street). A pin you place by hand is never moved by an address lookup."}</p>
      </div>
      <label className="block"><span className={label}>Description</span><textarea name="description" required defaultValue={v.description} rows={5} className="input" /></label>
      <div><span className={label}>Photos</span><PhotoManager name="photos" defaultValue={v.photos.map((url) => ({ url, alt: "", caption: "" }))} /><p className="help">The first photo is the cover. Use the arrows to reorder.</p></div>
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="sm:col-span-3"><span className={label}>Operating hours</span><LightHoursEditor name="schedule" defaultValue={v.schedule} season={v.season} />
          <p className="help">Visitors see “Lights On Now” and similar labels based on this schedule (Eastern time). Leave it as “Not sure yet” if the hours aren’t known; those displays still appear on the map.</p></div>
        <label className="block sm:col-span-3"><span className={label}>Hours note (optional)</span><input name="hours" defaultValue={v.hours} className="input" maxLength={120} placeholder="e.g. Music starts on the hour" /></label>
        <label className="block"><span className={label}>Season starts</span><input name="startDate" type="date" defaultValue={v.startDate} className="input" /></label>
        <label className="block"><span className={label}>Season ends</span><input name="endDate" type="date" defaultValue={v.endDate} className="input" /></label>
        <label className="block"><span className={label}>FM radio</span><input name="radioFrequency" defaultValue={v.radioFrequency} className="input" placeholder="88.5 FM" /></label>
        <label className="block"><span className={label}>Admission</span><select name="admission" defaultValue={v.admission} className="input">{ADMISSIONS.map((a) => <option key={a} value={a}>{ADMISSION_LABEL[a]}</option>)}</select></label>
        <label className="block sm:col-span-2"><span className={label}>Cost details</span><input name="admissionDetails" defaultValue={v.admissionDetails} className="input" placeholder="$10 per car" /></label>
        <label className="block sm:col-span-3"><span className={label}>Website (optional)</span><input name="website" type="url" defaultValue={v.website} className="input" placeholder="https://" /></label>
      </div>
      <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
        <label className="block"><span className={label}>Permission & verification</span>
          <select name="permissionStatus" defaultValue={v.permissionStatus} className="input" data-testid="permission-status">{PERMISSION_STATUSES.map((p) => <option key={p} value={p}>{PERMISSION_LABEL[p]}</option>)}</select></label>
        <p className="help">Private homes nominated by someone else can only be published after the owner’s permission is confirmed (or the display is publicly advertised).</p>
        <label className="mt-3 block"><span className={label}>Private admin notes</span><textarea name="adminNotes" defaultValue={v.adminNotes} rows={2} className="input" /></label>
        <label className="mt-3 flex items-center gap-2 text-sm"><input type="checkbox" name="featured" defaultChecked={v.featured} className="h-4 w-4" /> Featured (shown first, with a gold pin)</label>
      </div>
      <div className="flex flex-wrap gap-2">
        <Submit name="intent" value="save" className="btn-secondary">Save</Submit>
        <Submit name="intent" value="publish" className="btn-primary" data-testid="save-publish">{v.status === "published" ? "Save (published)" : "Save and publish"}</Submit>
      </div>
    </ActionForm>
  );
}
