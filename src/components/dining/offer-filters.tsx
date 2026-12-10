import Link from "next/link";
import { cn } from "@/lib/utils";

/** Pill row of links (server-rendered filters; work without JavaScript). */
export function FilterPills({ label, items, current }: { label: string; items: { key: string; label: string; href: string }[]; current: string }) {
  return (
    <nav aria-label={label} className="-mx-4 overflow-x-auto px-4 scrollbar-none sm:mx-0 sm:px-0">
      <ul className="flex gap-1.5" role="list">
        {items.map((i) => (
          <li key={i.key} className="shrink-0">
            <Link href={i.href} scroll={false} aria-current={current === i.key ? "page" : undefined}
              className={cn("flex min-h-11 items-center rounded-full border px-4 text-sm font-semibold",
                current === i.key ? "border-navy-900 bg-navy-900 text-white" : "border-slate-300 bg-white text-slate-700 hover:border-navy-900")}>
              {i.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** GET form with selects (community, time…); submits on change via a tiny inline handler-free pattern: a button. */
export function SelectFilters({ action, hidden, selects }: {
  action: string; hidden: Record<string, string>;
  selects: { name: string; label: string; value: string; options: { value: string; label: string }[] }[];
}) {
  return (
    <form action={action} method="get" className="flex flex-wrap items-end gap-3" data-testid="offer-filters">
      {Object.entries(hidden).filter(([, v]) => v).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      {selects.map((s) => (
        <div key={s.name}>
          <label className="label" htmlFor={`f-${s.name}`}>{s.label}</label>
          <select id={`f-${s.name}`} name={s.name} defaultValue={s.value} className="input w-auto min-w-40">
            {s.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </div>
      ))}
      <button className="btn-secondary min-h-11">Apply</button>
    </form>
  );
}
