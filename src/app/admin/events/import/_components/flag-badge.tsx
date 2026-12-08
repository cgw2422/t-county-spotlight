import { IMPORT_FLAGS, isImportFlag } from "@/lib/event-import/spec";
import { cn } from "@/lib/utils";

const TONE = { red: "badge-red", amber: "badge-amber", blue: "badge-blue", gray: "badge-gray", green: "badge-green" } as const;

export function FlagBadge({ flag, short, className }: { flag: string; short?: boolean; className?: string }) {
  if (!isImportFlag(flag)) return <span className={cn("badge-gray", className)}>{flag}</span>;
  const f = IMPORT_FLAGS[flag];
  return <span className={cn(TONE[f.tone], "whitespace-nowrap", className)} title={f.help} data-flag={flag}>{short ? f.short : f.label}</span>;
}

export function ReviewStatus({ status }: { status: string }) {
  const map: Record<string, [string, string]> = { PENDING: ["badge-amber", "Waiting for review"], APPROVED: ["badge-green", "Approved"], MERGED: ["badge-blue", "Applied to existing"], REJECTED: ["badge-gray", "Rejected"] };
  const [cls, label] = map[status] ?? ["badge-gray", status];
  return <span className={cls}>{label}</span>;
}
