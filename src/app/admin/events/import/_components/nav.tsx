import { LinkTabs } from "@/components/admin/tabs";

const TABS = [
  { key: "queue", label: "Review queue", href: "/admin/events/import/" },
  { key: "new", label: "Import file", href: "/admin/events/import/new/" },
  { key: "history", label: "Import history", href: "/admin/events/import/history/" },
  { key: "keys", label: "API keys", href: "/admin/events/import/keys/", adminOnly: true },
  { key: "docs", label: "API & format docs", href: "/admin/events/import/docs/" },
] as const;

export function ImportNav({ active, isAdmin, pending }: { active: (typeof TABS)[number]["key"]; isAdmin: boolean; pending?: number }) {
  return <LinkTabs items={TABS.filter((t) => !("adminOnly" in t) || isAdmin).map((t) => ({ label: t.label, href: t.href, active: t.key === active, ...(t.key === "queue" && pending ? { count: pending } : {}) }))} />;
}
