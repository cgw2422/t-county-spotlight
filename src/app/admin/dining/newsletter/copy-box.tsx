"use client";
import { useState } from "react";
import { Check, Copy } from "lucide-react";

export function CopyBox({ label, text, rows = 8 }: { label: string; text: string; rows?: number }) {
  const [done, setDone] = useState(false);
  return (
    <div>
      <div className="mb-1 flex items-center justify-between gap-2">
        <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</span>
        <button type="button" className="btn-ghost btn-sm" onClick={async () => { try { await navigator.clipboard.writeText(text); setDone(true); setTimeout(() => setDone(false), 1500); } catch { /* ignore */ } }}>
          {done ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />} {done ? "Copied" : "Copy"}
        </button>
      </div>
      <textarea readOnly rows={rows} value={text} className="input font-mono text-xs" onFocus={(e) => e.currentTarget.select()} />
    </div>
  );
}
