import type { Metadata } from "next";
import Link from "next/link";
import { buildMetadata } from "@/components/public/seo";
import { Breadcrumbs } from "@/components/public/breadcrumbs";
import { formStamp } from "@/lib/garage-sales";
import { outsideAllowed } from "@/lib/outside-county-server";
import { getLightsSettings } from "@/lib/lights/server";
import { LightSubmitForm } from "./submit-form";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  return buildMetadata({ title: "Submit a Christmas Light Display", description: "Share your Christmas light display or nominate a favorite in Tuscarawas County and surrounding areas. No account needed; every submission is reviewed.", path: "/lights/submit/" });
}

export default async function SubmitLightsPage() {
  const [s, allowOutside] = await Promise.all([getLightsSettings(), outsideAllowed("lights")]);
  return (
    <div className="container-page max-w-3xl py-8 sm:py-12">
      <Breadcrumbs items={[{ label: "Christmas Lights", href: "/lights/" }, { label: "Submit a display" }]} />
      <h1 className="mt-4 font-display text-3xl font-bold text-navy-900 sm:text-4xl">Submit a Christmas light display</h1>
      <p className="mt-3 text-slate-600">Share your own display or nominate one you love, in Tuscarawas County or just beyond it. No account needed. Our team reviews every submission before it appears on the map, and we only list private homes with the owner’s OK. We never show homeowner names, emails or phone numbers.</p>
      <div className="mt-8">
        {s.submissionsOpen ? <LightSubmitForm allowOutside={allowOutside} stamp={formStamp()} season={s.season} /> : (
          <div className="card p-8 text-center text-slate-600">Submissions are closed for the {s.season} season. Thank you! <Link href="/lights/" className="font-semibold text-brand-700 underline">See the map</Link></div>
        )}
      </div>
    </div>
  );
}
