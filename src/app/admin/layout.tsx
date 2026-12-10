import { getBrandAssetUrls } from "@/lib/brand-assets";
import type { Metadata } from "next";
import { requireStaff } from "@/lib/auth";
import { db } from "@/lib/db";
import { getSettings } from "@/lib/settings";
import { AdminShell } from "@/components/admin/shell";
import { Toaster } from "@/components/admin/toast";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: { default: "Admin", template: "%s · Admin" }, robots: { index: false, follow: false } };

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await requireStaff();
  const brand = await getBrandAssetUrls();
  const [settings, applications, events, specials, updates, articles, jobs, organizations] = await Promise.all([
    getSettings(),
    db.businessApplication.count({ where: { status: "PENDING" } }),
    db.event.count({ where: { status: "PENDING", deletedAt: null } }),
    db.promotion.count({ where: { status: "PENDING", deletedAt: null, diningCategory: null } }),
    db.businessUpdate.count({ where: { status: "PENDING" } }),
    db.article.count({ where: { status: "PENDING", deletedAt: null } }),
    db.job.count({ where: { status: "PENDING", deletedAt: null } }),
    Promise.all([db.organization.count({ where: { status: "PENDING", deletedAt: null } }), db.organizationClaim.count({ where: { status: "PENDING" } })]).then(([o, c]) => o + c),
  ]);
  const garageSales = await db.garageSale.count({ where: { status: "PENDING" } });
  const eventImports = await db.eventImportItem.count({ where: { status: "PENDING" } });
  const suggestions = await db.communitySuggestion.count({ where: { status: "PENDING" } });
  // Dining Guide: offers waiting for approval, import candidates, public suggestions and offer reports.
  const dining = await Promise.all([
    db.promotion.count({ where: { status: "PENDING", deletedAt: null, diningCategory: { not: null } } }),
    db.diningImportCandidate.count({ where: { status: "pending" } }),
    db.diningSubmission.count({ where: { status: "open" } }),
    db.diningReport.count({ where: { status: "open" } }),
  ]).then((n) => n.reduce((a, b) => a + b, 0));
  // New "Recommend a Business" submissions awaiting review (own badge; not part of the submissions queue).
  const businessLeads = await db.businessLead.count({ where: { status: "NEW" } });
  // Community submissions queue badge: everything awaiting review (see /admin/submissions/).
  const submissions = applications + events + specials + updates + articles + jobs + organizations + garageSales + suggestions;
  return (
    <AdminShell
      user={{ name: user.name, email: user.email, role: user.role }}
      isAdmin={user.role === "ADMIN"}
      siteName={settings.siteName}
      logoUrl={brand.logoWhiteSmall}
      logoOnDark
      counts={{ dining, applications, events, eventImports, specials, updates, articles, jobs, organizations, submissions, garageSales, suggestions, businessLeads }}
    >
      {children}
      <Toaster />
    </AdminShell>
  );
}
