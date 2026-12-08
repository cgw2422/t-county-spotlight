"use client";
import { useActionState, useState } from "react";
import { Copy, Check, Loader2 } from "lucide-react";
import { createImportKey, type KeyState } from "../actions";

export function CreateKeyForm() {
  const [state, action, pending] = useActionState(createImportKey, null as KeyState);
  const [copied, setCopied] = useState(false);
  return (
    <form action={action} className="space-y-3">
      <div>
        <label htmlFor="key-name" className="label">Name</label>
        <input id="key-name" name="name" className="input" maxLength={80} required placeholder="e.g. Weekly AI event scan" />
      </div>
      <button className="btn-primary w-full" disabled={pending}>{pending && <Loader2 className="h-4 w-4 animate-spin" />} Create API key</button>
      {state?.error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{state.error}</p>}
      {state?.key && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3" data-testid="new-key">
          <p className="text-sm font-semibold text-emerald-900">{state.message}</p>
          <code className="mt-2 block break-all rounded bg-white p-2 font-mono text-xs text-slate-900" data-testid="new-key-value">{state.key}</code>
          <button type="button" className="btn-secondary btn-sm mt-2" onClick={() => { navigator.clipboard?.writeText(state.key!).then(() => setCopied(true)).catch(() => {}); }}>
            {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />} {copied ? "Copied" : "Copy key"}
          </button>
        </div>
      )}
    </form>
  );
}
