import { canManageOwnership, getOwnedBusinesses, isStaff, requireBusinessAccess } from "@/lib/auth";
import { getBusinessEntitlements } from "@/lib/entitlements";
import { db } from "@/lib/db";
import { businessHref } from "@/lib/links";
import { DashboardShell } from "@/components/dashboard/shell";
import type { DashNavItem } from "@/components/dashboard/nav";

export const dynamic = "force-dynamic";

export default async function BusinessDashboardLayout({ children, params }: { children: React.ReactNode; params: Promise<{ businessId: string }> }) {
  const { businessId } = await params;
  const { user, business, role } = await requireBusinessAccess(businessId);
  const [{ entitlements }, owned, diningEligible] = await Promise.all([
    getBusinessEntitlements(business.id), getOwnedBusinesses(user.id),
    // Dining Guide (free): restaurants already in the guide, or any Food & Dining listing that can join.
    db.business.count({ where: { id: business.id, OR: [{ dining: { isNot: null } }, { categories: { some: { slug: "food-dining" } } }] } }),
  ]);
  // Suspended listings can't be opened (requireBusinessAccess sends them to /dashboard/), so keep them out of the switcher.
  const businesses = owned.filter((b) => b.status !== "SUSPENDED").map((b) => ({ id: b.id, name: b.name }));
  if (isStaff(user) && !businesses.some((b) => b.id === business.id)) businesses.unshift({ id: business.id, name: business.name });
  const root = `/dashboard/${business.id}/`;
  const items: DashNavItem[] = [
    { key: "overview", href: root, label: "Overview" },
    { key: "profile", href: `${root}profile/`, label: "Edit profile" },
    { key: "photos", href: `${root}photos/`, label: "Photos" },
    ...(business.isFoodTruck ? [{ key: "schedule", href: `${root}schedule/`, label: "Food truck schedule" } as DashNavItem] : []),
    ...(diningEligible ? [{ key: "dining", href: `${root}dining/`, label: "Dining Guide" } as DashNavItem] : []),
    { key: "services", href: `${root}services/`, label: "Services & menus", locked: !entitlements.servicesMenus, badge: entitlements.servicesMenus ? undefined : "Premium" },
    { key: "events", href: `${root}events/`, label: "Events", locked: !entitlements.events },
    { key: "specials", href: `${root}specials/`, label: "Specials", locked: !entitlements.promotions },
    { key: "updates", href: `${root}updates/`, label: "Updates", locked: !entitlements.updates },
    // Owner-only (managers don't see these; the pages are guarded server-side too).
    ...(canManageOwnership(role) ? [
      { key: "membership", href: `${root}membership/`, label: "Membership" },
      { key: "invoices", href: `${root}invoices/`, label: "Invoices" },
      { key: "team", href: `${root}team/`, label: "Team & ownership" },
    ] as DashNavItem[] : []),
  ];
  return (
    <DashboardShell
      items={items} root={root} business={{ id: business.id, name: business.name, status: business.status }} businesses={businesses}
      publicHref={business.status === "PUBLISHED" ? businessHref(business) : null} userName={user.name || user.email}
    >
      {children}
    </DashboardShell>
  );
}
