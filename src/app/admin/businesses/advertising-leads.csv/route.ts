import { requireStaff } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { advertisingLeadsCsv, getAdvertisingLeads } from "@/lib/advertising-interest";

export const dynamic = "force-dynamic";

/** Businesses interested in advertising & sponsorship (staff only): name, contact, email, phone, category. */
export async function GET() {
  const user = await requireStaff();
  const rows = await getAdvertisingLeads();
  await audit(user.id, "business.advertising_leads_export", "Business", undefined, { count: rows.length });
  const date = new Date().toISOString().slice(0, 10);
  return new Response(advertisingLeadsCsv(rows), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="t-county-connect-advertising-leads-${date}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
