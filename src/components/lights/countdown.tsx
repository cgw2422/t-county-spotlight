"use client";
import { useEffect, useState } from "react";
import { countdownParts, isChristmasDay, nextChristmas } from "@/lib/lights/shared";

/** Live countdown to Christmas (Eastern Time); rolls over to next Christmas after Dec 25. */
export function ChristmasCountdown() {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    const tick = () => setNow(new Date());
    const first = setTimeout(tick, 0);
    const id = setInterval(tick, 1000);
    return () => { clearTimeout(first); clearInterval(id); };
  }, []);
  if (now && isChristmasDay(now)) {
    return <p className="font-display text-3xl font-bold text-amber-300 sm:text-4xl" data-testid="countdown">🎄 Merry Christmas, Tuscarawas County! 🎄</p>;
  }
  const target = nextChristmas(now ?? new Date(0));
  const p = now ? countdownParts(now, target) : null;
  const unit = (n: number | undefined, label: string) => (
    <div className="min-w-[4.25rem] rounded-2xl bg-white/10 px-2 py-3 text-center ring-1 ring-white/20 backdrop-blur sm:min-w-[5.5rem]">
      <span className="block font-display text-3xl font-bold tabular-nums text-white sm:text-5xl">{n == null ? "–" : String(n).padStart(label === "Days" ? 1 : 2, "0")}</span>
      <span className="block text-[11px] font-semibold uppercase tracking-widest text-red-100 sm:text-xs">{label}</span>
    </div>
  );
  return (
    <div data-testid="countdown" aria-live="off">
      <p className="mb-2 text-sm font-semibold uppercase tracking-widest text-amber-200">Countdown to Christmas</p>
      <div className="flex gap-2 sm:gap-3" role="timer" aria-label={p ? `${p.days} days, ${p.hours} hours and ${p.minutes} minutes until Christmas` : "Countdown to Christmas"}>
        {unit(p?.days, "Days")}{unit(p?.hours, "Hours")}{unit(p?.minutes, "Minutes")}{unit(p?.seconds, "Seconds")}
      </div>
    </div>
  );
}
