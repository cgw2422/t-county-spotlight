import { requireStaff } from "@/lib/auth";
import { excludeAdminsEnabled, scanHistoricalAdminAnalytics } from "@/lib/analytics-exclusion";
import { PageHeader, Card } from "@/components/admin/page-header";
import { ActionForm, Submit } from "@/components/admin/action-form";
import { ActionButton } from "@/components/admin/action-button";
import { deleteHistoricalAdminAction, setExcludeAdminsAction } from "../actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Analytics settings", robots: { index: false, follow: false } };

const n = (v: number) => v.toLocaleString("en-US");
const TYPE_LABEL: Record<string, string> = {
  view_business: "Business profile views", view_event: "Event page views", view_article: "Article views", view_promotion: "Special views",
  click_website: "Website clicks", click_phone: "Phone clicks", click_directions: "Directions clicks", search: "Searches", visit: "Daily visits",
  returning_member: "Signed-in visits", view_lights: "Christmas Lights map views", view_light_display: "Light display views", save: "Saves",
};

export default async function AnalyticsSettingsPage() {
  const user = await requireStaff();
  const canEdit = user.role === "ADMIN";
  const [on, scan] = await Promise.all([excludeAdminsEnabled(), scanHistoricalAdminAnalytics()]);
  const total = scan.engagementEvents + scan.sponsorVisits;
  return (
    <>
      <PageHeader title="Analytics settings" back={{ href: "/admin/analytics/", label: "Community analytics" }}
        description="Keep website analytics, advertising and sponsorship reports to genuine audience activity." />
      <div className="grid gap-6 xl:grid-cols-2">
        <Card title="Exclude Administrator Activity From Analytics">
          <div className="space-y-3 text-sm text-slate-700">
            <p>While this is on, anything done by someone signed in as an administrator or editor is never recorded in website analytics: page and listing views, article, event and resource views, Christmas Lights views, sponsor and ad impressions and clicks, searches, visits, saves and signups. It works on any device or network (it follows the sign-in, not the IP address) and stops as soon as they sign out. Admin dashboard pages are never counted. Audit, security and error logs are not affected.</p>
            {canEdit ? (
              <ActionForm action={setExcludeAdminsAction} className="space-y-3">
                <label className="flex min-h-11 items-center gap-3 font-semibold text-slate-900">
                  <input type="checkbox" name="enabled" defaultChecked={on} className="h-5 w-5 accent-brand-600" data-testid="exclude-admins" />
                  Exclude administrator activity from analytics (recommended)
                </label>
                <Submit className="btn-primary">Save</Submit>
              </ActionForm>
            ) : <p className="font-semibold">{on ? "On" : "Off"} · only administrators can change this.</p>}
          </div>
        </Card>

        <Card title="Earlier administrator activity">
          <div className="space-y-3 text-sm text-slate-700" data-testid="admin-history">
            <p>Analytics records never stored who did something. The only earlier records that can be tied to an administrator are ones made from the <strong>same network address and the exact same browser</strong> as an administrator’s or editor’s saved sign-in, on a day that sign-in was active. Nothing else is guessed.</p>
            <p className="font-semibold text-navy-900" data-testid="admin-history-count">
              {total ? `${n(scan.engagementEvents)} analytics record${scan.engagementEvents === 1 ? "" : "s"} and ${n(scan.sponsorVisits)} sponsorship visitor record${scan.sponsorVisits === 1 ? "" : "s"} match.` : "No earlier records can be tied to an administrator."}
            </p>
            {scan.byType.length > 0 && (
              <ul className="grid gap-x-4 sm:grid-cols-2">
                {scan.byType.slice(0, 12).map((r) => <li key={r.type} className="flex justify-between gap-3 border-b border-slate-100 py-1"><span>{TYPE_LABEL[r.type] ?? r.type.replace(/_/g, " ")}</span><span className="tabular-nums">{n(r.count)}</span></li>)}
              </ul>
            )}
            {canEdit && total > 0 && (
              <ActionButton action={deleteHistoricalAdminAction} fields={{ expected: String(total) }} reloadOnSuccess className="btn-danger" title="Remove these records"
                confirm={{ title: `Permanently remove ${n(total)} records?`, body: "They are deleted for good and every report recalculates without them. Visitor records that don't match an administrator sign-in are kept.", confirmLabel: "Remove permanently", danger: true }}>
                Remove these records
              </ActionButton>
            )}
            <div className="rounded-lg bg-slate-50 p-3 text-xs text-slate-600">
              <p className="font-semibold text-slate-700">Limitations</p>
              <ul className="mt-1 list-disc space-y-1 pl-4">
                <li>Signing out deletes a sign-in, so activity from sign-ins that have ended can’t be identified ({n(scan.sessions)} administrator sign-in{scan.sessions === 1 ? " is" : "s are"} on file now).</li>
                <li>A sign-in remembers only the network and browser it started on. Activity from another network that day, or after a browser update, isn’t matched.</li>
                <li>Someone else on the same network using an identical browser on the same day would match too; that’s rare but possible, so review the count first.</li>
                <li>Sponsorship page views, impressions and clicks are kept as daily totals with no visitor information, so earlier administrator views can’t be taken out of them. Unique visitor counts can.</li>
              </ul>
            </div>
          </div>
        </Card>
      </div>
    </>
  );
}
