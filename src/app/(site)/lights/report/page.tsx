import type { Metadata } from "next";
import { db } from "@/lib/db";
import { buildMetadata } from "@/components/public/seo";
import { Breadcrumbs } from "@/components/public/breadcrumbs";
import { ReportForm } from "./report-form";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  return buildMetadata({ title: "Christmas Lights: Request a Correction or Removal", description: "Ask us to correct or remove a display from the T County Christmas Lights guide.", path: "/lights/report/", noindex: true });
}

export default async function ReportPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const slug = typeof sp.display === "string" ? sp.display.slice(0, 120) : null;
  const d = slug ? await db.lightDisplay.findFirst({ where: { slug, status: "published" }, select: { slug: true, name: true } }) : null;
  return (
    <div className="container-page max-w-2xl py-8 sm:py-12">
      <Breadcrumbs items={[{ label: "Christmas Lights", href: "/lights/" }, { label: "Correction or removal" }]} />
      <h1 className="mt-4 font-display text-3xl font-bold text-navy-900">Request a correction or removal</h1>
      <p className="mt-3 text-slate-600">Is your home listed and you’d rather it wasn’t, or is something wrong? Tell us and our team will take care of it. Removal requests from homeowners are handled first.</p>
      <div className="mt-6"><ReportForm display={d?.slug ?? null} displayName={d?.name ?? null} initialKind={typeof sp.kind === "string" && ["correction", "removal", "other"].includes(sp.kind) ? sp.kind : "correction"} /></div>
    </div>
  );
}
