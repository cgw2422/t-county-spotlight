import Link from "next/link";
import { cn } from "@/lib/utils";
import { DEALS_PATH, EXPLORE_PATH, GUIDE_PATH, KEF_PATH, PICKER_PATH } from "@/lib/dining/shared";

const ITEMS = [
  { key: "hub", href: GUIDE_PATH, label: "Guide home", emoji: "🍽️" },
  { key: "picker", href: PICKER_PATH, label: "Where Should We Eat?", emoji: "🎲" },
  { key: "kef", href: KEF_PATH, label: "Kids Eat Free", emoji: "🧒" },
  { key: "deals", href: DEALS_PATH, label: "Local Dining Deals", emoji: "🏷️" },
  { key: "explore", href: EXPLORE_PATH, label: "Explore Restaurants", emoji: "🧭" },
] as const;

/** Section switcher shared by every dining guide page (scrolls sideways on phones). */
export function DiningGuideNav({ current }: { current: (typeof ITEMS)[number]["key"] | "suggest" }) {
  return (
    <nav aria-label="Dining guide sections" className="-mx-4 overflow-x-auto px-4 scrollbar-none sm:mx-0 sm:px-0">
      <ul className="flex gap-1 rounded-2xl bg-slate-100 p-1 sm:inline-flex" role="list">
        {ITEMS.map((i) => (
          <li key={i.key} className="shrink-0">
            <Link
              href={i.href}
              aria-current={current === i.key ? "page" : undefined}
              className={cn("flex min-h-11 items-center gap-1.5 whitespace-nowrap rounded-xl px-3 text-sm font-semibold transition",
                current === i.key ? "bg-white text-navy-900 shadow-sm" : "text-slate-600 hover:text-navy-900")}
            >
              <span aria-hidden>{i.emoji}</span>{i.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
