import { requireStaff } from "@/lib/auth";
import { PageHeader, Card } from "@/components/admin/page-header";
import { ActionForm, Submit } from "@/components/admin/action-form";
import { getDiningSettings } from "@/lib/dining/settings";
import { DiningNav } from "../_components/nav";
import { saveSettingsAction } from "../actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Dining Guide settings" };

function Num({ name, label, value, step = 1, help }: { name: string; label: string; value: number; step?: number; help?: string }) {
  return <label className="text-sm"><span className="label">{label}</span><input type="number" name={name} defaultValue={value} step={step} className="input" />{help && <span className="help block">{help}</span>}</label>;
}

export default async function DiningSettingsPage() {
  const user = await requireStaff();
  const s = await getDiningSettings();
  const ro = user.role !== "ADMIN";
  return (
    <>
      <PageHeader title="Dining Guide settings" description="Credentials (APIFY_TOKEN) live only in the server environment and are never shown here or sent to visitors." />
      <DiningNav active="settings" />
      <ActionForm action={saveSettingsAction} className="space-y-4">
        <fieldset disabled={ro} className="space-y-4">
          <Card title="Accuracy">
            <div className="grid gap-3 sm:grid-cols-3">
              <Num name="hoursMaxAgeDays" label="Hours count as verified for (days)" value={s.hoursMaxAgeDays} help="Older hours are treated as unknown." />
              <Num name="reverifyDays" label="Re-verify recurring offers every (days)" value={s.reverifyDays} help="Default 30. Each offer can override." />
              <Num name="defaultRadiusMiles" label="Default “near me” radius (miles)" value={s.defaultRadiusMiles} />
            </div>
          </Card>
          <Card title="Imports">
            <div className="grid gap-3 sm:grid-cols-3">
              <Num name="minRating" label="Minimum Google rating to import" value={s.minRating} step={0.1} help="Ratings are used only here and never shown publicly." />
              <Num name="minReviewsForRating" label="…applied only with at least this many reviews" value={s.minReviewsForRating} help="New places with fewer reviews are kept." />
              <Num name="maxRunDollars" label="Per-run spending limit ($)" value={s.maxRunCostCents / 100} step={0.01} />
              <Num name="costPerPlaceCents" label="Apify cost per place (cents)" value={s.costPerPlaceCents} step={0.01} help="Check Apify's current price for the Google Maps scraper." />
              <Num name="costPerDetailCents" label="Apify cost per detail page (cents)" value={s.costPerDetailCents} step={0.01} />
              <label className="text-sm"><span className="label">Refresh schedule</span>
                <select name="refreshSchedule" defaultValue={s.refreshSchedule} className="input"><option value="off">Off</option><option value="monthly">Monthly</option><option value="quarterly">Every 3 months</option></select>
                <span className="help block">Prepares a refresh run and emails you; it still waits for your approval of the cost.</span>
              </label>
            </div>
            <label className="mt-3 block text-sm"><span className="label">Default search terms (one per line)</span><textarea name="searchTerms" rows={6} className="input" defaultValue={s.searchTerms.join("\n")} /></label>
          </Card>
        </fieldset>
        {!ro && <Submit className="btn-primary">Save settings</Submit>}
      </ActionForm>
    </>
  );
}
