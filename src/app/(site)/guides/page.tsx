import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/public/page-header";
import { buildMetadata } from "@/components/public/seo";
import { liveGuides } from "@/lib/guides";

export async function generateMetadata(): Promise<Metadata> {
  return buildMetadata({ title: "T County Guides", description: "Free, interactive guides to Tuscarawas County: where to eat, Kids Eat Free, local dining deals and more.", path: "/guides/" });
}

export default function GuidesPage() {
  const guides = liveGuides();
  return (
    <>
      <PageHeader eyebrow="T County Connect" title="Guides" subtitle="Free, interactive guides to getting the most out of Tuscarawas County." crumbs={[{ label: "Guides" }]} />
      <div className="container-page py-8">
        <div className="grid gap-4 sm:grid-cols-2">
          {guides.map((g) => (
            <Link key={g.slug} href={g.path} className="card flex gap-4 p-6 transition hover:shadow-md">
              <span className="text-5xl" aria-hidden>{g.emoji}</span>
              <div>
                <h2 className="font-display text-2xl font-bold text-navy-900">{g.name}</h2>
                <p className="mt-1 text-slate-600">{g.summary}</p>
                <span className="mt-3 inline-block text-sm font-bold text-hillside-700">Open the guide →</span>
              </div>
            </Link>
          ))}
        </div>
      </div>
    </>
  );
}
