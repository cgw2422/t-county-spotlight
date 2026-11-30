import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { HeartHandshake } from "lucide-react";
import { db } from "@/lib/db";
import { buildMetadata } from "@/components/public/seo";
import { formStamp } from "@/lib/garage-sales";
import { ensureSponsorshipSetup, levelAvailability } from "@/lib/sponsorships/server";
import { InquiryForm } from "./inquiry-form";

export const dynamic = "force-dynamic";

async function load(key: string) {
  await ensureSponsorshipSetup();
  return db.sponsorshipResource.findUnique({ where: { key } });
}

export async function generateMetadata({ params }: { params: Promise<{ key: string }> }): Promise<Metadata> {
  const r = await load((await params).key);
  if (!r || !r.enabled) return { title: "Not found", robots: { index: false } };
  return buildMetadata({ title: `Sponsor the ${r.name}`, description: r.ctaDescription ?? undefined, path: `/sponsor/${r.key}/`, noindex: true });
}

/** Sponsorship inquiry for one community resource (prices are never shown publicly). */
export default async function SponsorInquiryPage({ params }: { params: Promise<{ key: string }> }) {
  const r = await load((await params).key);
  if (!r || !r.enabled) notFound();
  const avail = await levelAvailability(r.id);
  const open = avail.filter((l) => l.active && l.open > 0);
  const accepting = r.inquiriesEnabled && open.length > 0;
  return (
    <div className="container-page max-w-2xl py-8 sm:py-12">
      {r.path && <Link href={r.path} className="text-sm font-semibold text-brand-700 hover:underline">← Back to the {r.name}</Link>}
      <div className="mt-4 flex items-start gap-3">
        <HeartHandshake className="mt-1 h-8 w-8 shrink-0 text-[#FF8508]" aria-hidden />
        <div>
          <h1 className="font-display text-3xl font-bold text-[#0B2340]">{r.ctaHeadline || `Sponsor the ${r.name}`}</h1>
          {r.ctaDescription && <p className="mt-2 text-slate-600">{r.ctaDescription}</p>}
          <p className="mt-2 text-sm text-slate-500">Tell us a little about your business and we’ll reach out personally. Sponsorships help keep T County Connect’s community resources free for every resident.</p>
        </div>
      </div>
      <div className="mt-6">
        {accepting
          ? <InquiryForm resource={r.key} levels={open.map((l) => ({ id: l.id, name: l.name }))} stamp={formStamp()} backHref={r.path} />
          : <div className="card p-6 text-slate-600" data-testid="inquiry-closed">All sponsorships for the {r.name} are taken right now. Thank you for your interest! You can still reach us through the <Link href="/list-your-business/" className="text-brand-700 underline">business pages</Link>.</div>}
      </div>
    </div>
  );
}
