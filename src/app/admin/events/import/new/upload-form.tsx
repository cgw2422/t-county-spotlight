"use client";
import { useState } from "react";
import { ActionForm, Submit } from "@/components/admin/action-form";
import { TextField } from "@/components/admin/form-field";
import { uploadImport } from "../actions";

export function UploadForm() {
  const [format, setFormat] = useState<"csv" | "json">("csv");
  return (
    <ActionForm action={uploadImport} className="space-y-5">
      <fieldset>
        <legend className="label">File type</legend>
        <div className="mt-1 inline-flex rounded-lg border border-slate-200 p-1" role="radiogroup">
          {(["csv", "json"] as const).map((f) => (
            <label key={f} className={`cursor-pointer rounded-md px-4 py-1.5 text-sm font-semibold ${format === f ? "bg-navy-900 text-white" : "text-slate-700 hover:bg-slate-100"}`}>
              <input type="radio" name="format" value={f} checked={format === f} onChange={() => setFormat(f)} className="sr-only" />
              {f.toUpperCase()}
            </label>
          ))}
        </div>
      </fieldset>
      <div>
        <label htmlFor="import-file" className="label">{format === "csv" ? "CSV file" : "JSON file"}</label>
        <input id="import-file" name="file" type="file" accept={format === "csv" ? ".csv,text/csv" : ".json,application/json"} className="block w-full text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-slate-100 file:px-4 file:py-2 file:font-semibold file:text-slate-800 hover:file:bg-slate-200" />
        <p className="mt-1 text-xs text-slate-500">{format === "csv" ? "First row = column names (see the template). UTF-8." : "An array of events, or { \"source\": {…}, \"events\": […] } — the same format as the API."}</p>
      </div>
      <div>
        <label htmlFor="import-paste" className="label">…or paste {format === "csv" ? "CSV" : "JSON"}</label>
        <textarea id="import-paste" name="pasted" rows={10} className="input font-mono text-xs" spellCheck={false} placeholder={format === "csv" ? "title,start_date,start_time,city\nDover Holiday Parade,2026-12-12,18:00,Dover" : '[{ "title": "Dover Holiday Parade", "start_date": "2026-12-12", "start_time": "18:00", "city": "Dover" }]'} />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField name="sourceName" label="Source name (optional)" placeholder="e.g. Chamber calendar, December" maxLength={150} />
        <TextField name="sourceUrl" type="url" label="Source URL (optional)" placeholder="https://" />
      </div>
      <Submit className="btn-primary" pendingText="Checking events…">Check and send to review queue</Submit>
    </ActionForm>
  );
}
