"use client";
import { useEffect, useMemo, useState } from "react";
import { ChevronDown, Clock, CloudSnow } from "lucide-react";
import { DAY_NAMES } from "@/components/public/hours";
import { cn } from "@/lib/utils";
import { formatDateRange, type PublicDisplay } from "@/lib/lights/shared";
import {
  dayText, groupedWeek, hoursOn, lightStatus, nyMoment, specialText, upcomingSpecial, weekdayOf,
  type LightStatusKind, type NyMoment,
} from "@/lib/lights/schedule";

/** New York "now", starting from the server's clock (no hydration mismatch) and ticking every minute. */
export function useNyClock(serverNow: string): NyMoment {
  const [now, setNow] = useState(() => new Date(serverNow));
  useEffect(() => {
    setNow(new Date()); // eslint-disable-line react-hooks/set-state-in-effect
    const t = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(t);
  }, []);
  return useMemo(() => nyMoment(now), [now]);
}

const TONE: Record<LightStatusKind, string> = {
  on_now: "bg-hillside-600 text-white",
  on_tonight: "bg-navy-900 text-white",
  off_tonight: "bg-slate-200 text-slate-800",
  not_today: "bg-slate-200 text-slate-800",
  season_not_started: "bg-slate-200 text-slate-800",
  season_ended: "bg-slate-200 text-slate-700",
  unconfirmed: "border border-amber-300 bg-amber-50 text-amber-900",
};

type D = Pick<PublicDisplay, "schedule" | "startDate" | "endDate" | "hours">;

/** Status from the published schedule: never a claim that the lights are physically on. */
export function LightStatusBadge({ d, at, className }: { d: D; at: NyMoment; className?: string }) {
  const st = lightStatus(d.schedule, d, at);
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold", TONE[st.kind], className)} data-testid="light-status" data-kind={st.kind}
      title="Based on the posted schedule. Lights may be off for weather or other reasons.">
      {st.kind === "on_now" && <span className="h-1.5 w-1.5 rounded-full bg-white" aria-hidden />}
      {st.label}
    </span>
  );
}

/** Today's hours (prominent) with the full week, special dates and notes in an expandable panel. */
export function LightSchedulePanel({ d, at, compact = false }: { d: D; at: NyMoment; compact?: boolean }) {
  const st = lightStatus(d.schedule, d, at);
  const today = hoursOn(d.schedule, at.date);
  const week = groupedWeek(d.schedule);
  const special = upcomingSpecial(d.schedule, at.date);
  const dates = formatDateRange(d.startDate, d.endDate);
  const ended = st.kind === "season_ended";
  const todayLine = ended ? "Season has ended" : st.kind === "season_not_started" ? (st.detail ?? "Season hasn't started") : today.status === "unknown" ? "Hours not confirmed" : dayText(today);
  const hasMore = week.length > 0 || special.length > 0 || !!d.schedule?.weatherDependent || !!d.hours || (!compact && !!dates);
  return (
    <div className={cn("text-sm", compact ? "mt-2" : "")} data-testid="light-schedule">
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <Clock className="h-4 w-4 shrink-0 text-slate-500" aria-hidden />
        <span className="font-semibold text-navy-900">Today ({DAY_NAMES[weekdayOf(at.date)]}):</span>
        <span className="text-slate-800" data-testid="today-hours">{todayLine}{today.special && today.note && !ended ? ` (${today.note})` : ""}</span>
      </p>
      {st.detail && st.kind !== "season_not_started" && <p className="ml-6 text-xs text-slate-500">{st.detail}</p>}
      {hasMore && (
        <details className="group ml-6 mt-1" open={!compact} data-testid="schedule-details">
          <summary className="inline-flex min-h-8 cursor-pointer list-none items-center gap-1 text-xs font-semibold text-brand-700 [&::-webkit-details-marker]:hidden">
            {compact ? "Weekly schedule" : "Schedule"} <ChevronDown className="h-3.5 w-3.5 transition group-open:rotate-180" aria-hidden />
          </summary>
          <div className="mt-1 space-y-2">
            {week.length > 0 ? (
              <dl className="space-y-0.5" data-testid="schedule-week">
                {week.map((g) => <div key={g.days} className="flex flex-wrap gap-x-1.5"><dt className="font-medium text-slate-800">{g.days}:</dt><dd className="text-slate-700">{g.hours}</dd></div>)}
              </dl>
            ) : <p className="text-slate-600">Weekly hours haven’t been confirmed.</p>}
            {special.length > 0 && (
              <div data-testid="schedule-special"><p className="font-medium text-slate-800">Special dates</p>
                <ul className="text-slate-700">{special.slice(0, 8).map((x) => <li key={x.date}>{specialText(x)}</li>)}</ul></div>
            )}
            {!compact && dates && <p className="text-slate-700"><span className="font-medium text-slate-800">Season:</span> {dates}</p>}
            {d.hours && <p className="text-slate-700"><span className="font-medium text-slate-800">Note:</span> {d.hours}</p>}
            {d.schedule?.weatherDependent && <p className="flex items-center gap-1.5 text-slate-700" data-testid="weather-notice"><CloudSnow className="h-4 w-4 text-slate-500" aria-hidden /> Weather may affect whether the lights are on.</p>}
          </div>
        </details>
      )}
      {!compact && <p className="mt-2 text-xs text-slate-500">Status is based on the posted schedule (Eastern time), not a live check. Lights may be off for weather or other reasons.</p>}
    </div>
  );
}

/** Detail page wrapper: a client island that keeps the status current. */
export function LightScheduleCard({ d, serverNow }: { d: D; serverNow: string }) {
  const at = useNyClock(serverNow);
  return (
    <div className="space-y-2">
      <LightStatusBadge d={d} at={at} className="text-sm" />
      <LightSchedulePanel d={d} at={at} />
    </div>
  );
}
