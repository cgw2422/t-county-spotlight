import { LinkTabs } from "@/components/admin/tabs";

const TABS = [
  { key: "overview", label: "Overview", href: "/admin/dining/" },
  { key: "restaurants", label: "Restaurants & hours", href: "/admin/dining/restaurants/" },
  { key: "promotions", label: "Kids Eat Free & deals", href: "/admin/dining/promotions/" },
  { key: "import", label: "Import", href: "/admin/dining/import/" },
  { key: "submissions", label: "Suggestions & reports", href: "/admin/dining/submissions/" },
  { key: "newsletter", label: "Newsletter copy", href: "/admin/dining/newsletter/" },
  { key: "analytics", label: "Analytics", href: "/admin/dining/analytics/" },
  { key: "settings", label: "Settings", href: "/admin/dining/settings/" },
] as const;
export type DiningTab = (typeof TABS)[number]["key"];

export function DiningNav({ active, counts = {} }: { active: DiningTab; counts?: Partial<Record<DiningTab, number>> }) {
  return <LinkTabs className="mb-6" items={TABS.map((t) => ({ label: t.label, href: t.href, active: t.key === active, ...(counts[t.key] ? { count: counts[t.key] } : {}) }))} />;
}
