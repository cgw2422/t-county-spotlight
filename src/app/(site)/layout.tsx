import { SiteHeader } from "@/components/site/site-header";
import { SiteFooter } from "@/components/site/site-footer";
import { BottomNav } from "@/components/site/bottom-nav";
import { InstallPrompt } from "@/components/site/install-prompt";
import { GuestSavesSync } from "@/components/saved/guest-saves-sync";
import { UsageSignals } from "@/components/site/usage-signals";
import { GuestPrefsMerge } from "@/components/my-t-county/guest-prefs-merge";
import Link from "next/link";
import { getCurrentUser } from "@/lib/auth";
import { getRequestFestive } from "@/lib/seasonal-theme";
import { fxAttr, HOLIDAY_LABEL } from "@/lib/festive";

export default async function SiteLayout({ children }: { children: React.ReactNode }) {
  const [user, festive] = await Promise.all([getCurrentUser(), getRequestFestive()]);
  // Holiday decorations hang off these attributes (globals.css). The wrapper is display: contents, so the
  // layout is identical with or without it; the admin dashboard is outside this layout and never decorated.
  return (
    <div className="contents" data-festive={festive?.theme} data-festive-intensity={festive?.intensity} data-festive-fx={festive ? fxAttr(festive) : undefined}>
      {festive?.preview && (
        <div role="status" data-testid="festive-preview-banner" className="relative z-[60] flex flex-wrap items-center justify-center gap-x-3 gap-y-1 bg-sunset-500 px-4 py-2 text-center text-sm font-semibold text-navy-900">
          <span>Previewing {HOLIDAY_LABEL[festive.theme]} decorations (draft) — not published</span>
          <Link href="/admin/homepage/appearance/seasons/" className="underline" target="_top">Seasonal themes</Link>
        </div>
      )}
      <SiteHeader />
      <main id="main" className="min-h-[60vh]">{children}</main>
      <SiteFooter />
      <InstallPrompt />
      <BottomNav />
      <GuestSavesSync userId={user?.id ?? null} />
      {/* Guest My T County preferences join the account right after sign-in or registration, on any page. */}
      {user && <GuestPrefsMerge userId={user.id} />}
      <UsageSignals signedIn={!!user} />
    </div>
  );
}
