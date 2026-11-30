import Link from "next/link";
import { ShieldCheck } from "lucide-react";
import { excludeAdminsEnabled } from "@/lib/analytics-exclusion";

/** Small line on analytics dashboards saying whether administrator activity is left out. */
export async function AdminExclusionNotice({ className = "mb-4" }: { className?: string }) {
  const on = await excludeAdminsEnabled();
  return (
    <p className={`flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border px-3 py-2 text-sm ${on ? "border-hillside-200 bg-hillside-50 text-hillside-800" : "border-amber-200 bg-amber-50 text-amber-900"} ${className}`} data-testid="admin-exclusion-notice">
      <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden />
      {on ? "Administrator activity is excluded from website analytics." : "Administrator activity is currently counted in website analytics."}
      <Link href="/admin/analytics/settings/" className="font-semibold underline underline-offset-2">Analytics settings</Link>
    </p>
  );
}
