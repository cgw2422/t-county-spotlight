"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import type { NavItem } from "./nav-data";

export function NavLinks({ items }: { items: NavItem[] }) {
  const path = usePathname();
  return (
    <ul className="flex items-center gap-0.5 2xl:gap-1">
      {items.map((i) => {
        const active = i.href === "/" ? path === "/" : path.startsWith(i.href);
        return (
          <li key={i.href + i.label}>
            <Link
              href={i.href}
              target={i.newTab ? "_blank" : undefined}
              aria-current={active ? "page" : undefined}
              className={cn(
                // One line always; slightly tighter on narrower desktops so seasonal links fit.
                "relative whitespace-nowrap rounded-md px-2 py-2 text-[13px] font-medium transition-colors 2xl:px-3 2xl:text-sm",
                active ? "text-brand-700" : "text-slate-700 hover:text-navy-900",
                active && "after:absolute after:inset-x-2 2xl:after:inset-x-3 after:-bottom-[15px] after:h-0.5 after:rounded after:bg-brand-600",
              )}
            >
              {i.label}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
