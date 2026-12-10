import { requireStaff } from "@/lib/auth";
import { PageHeader, Card, Notice } from "@/components/admin/page-header";
import { newsletterSections, restaurantBlurb, sectionHtml, sectionText } from "@/lib/dining/newsletter";
import { loadRestaurants } from "@/lib/dining/server";
import { spGet, type SP } from "../../_lib/list";
import { DiningNav } from "../_components/nav";
import { CopyBox } from "./copy-box";

export const dynamic = "force-dynamic";
export const metadata = { title: "Dining Guide newsletter copy" };

export default async function DiningNewsletter({ searchParams }: { searchParams: Promise<SP> }) {
  await requireStaff();
  const sp = await searchParams;
  const pick = spGet(sp, "restaurant");
  const [sections, rows] = await Promise.all([newsletterSections(), loadRestaurants({ fresh: true })]);
  const blurb = pick ? await restaurantBlurb(pick) : null;
  return (
    <>
      <PageHeader title="Newsletter copy" description="Ready-to-paste sections built only from verified, active offers. Nothing here sends, schedules or publishes anything." />
      <DiningNav active="newsletter" />
      <Notice tone="info">Paste these into an issue (built-in newsletter or beehiiv). Each listing links to the restaurant&apos;s profile. <a href="/admin/dining/newsletter/offers.csv" className="font-semibold underline">Download all current verified offers (CSV)</a></Notice>
      <div className="mt-4 grid gap-4 xl:grid-cols-2">
        {sections.map((s) => (
          <Card key={s.key} title={`${s.title} (${s.items.length})`}>
            <div className="space-y-3">
              <CopyBox label="Plain text" text={sectionText(s)} />
              {s.items.length > 0 && <CopyBox label="HTML" text={sectionHtml(s)} rows={6} />}
            </div>
          </Card>
        ))}
        <Card title="Restaurant of the Week / Local Restaurant Spotlight" description="Facts from the listing and its verified offers. Add your own words before sending; nothing here is invented.">
          <form method="get" className="flex flex-wrap items-end gap-2">
            <label className="min-w-0 flex-1 text-sm"><span className="label">Restaurant</span>
              <select name="restaurant" defaultValue={pick} className="input"><option value="">Choose…</option>{rows.map((r) => <option key={r.id} value={r.id}>{r.name}{r.city ? ` (${r.city})` : ""}</option>)}</select>
            </label>
            <button className="btn-secondary">Build</button>
          </form>
          {blurb && <div className="mt-3"><CopyBox label="Facts to start from" text={blurb} /></div>}
        </Card>
      </div>
    </>
  );
}
