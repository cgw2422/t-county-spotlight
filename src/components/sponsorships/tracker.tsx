"use client";
import { useEffect, useRef } from "react";
import { analyticsActive, trackingAllowed } from "@/components/public/track";

function beacon(body: unknown) {
  if (!analyticsActive()) return; // administrators and admin pages are never counted
  try {
    const data = JSON.stringify(body);
    if (navigator.sendBeacon) navigator.sendBeacon("/api/sponsorships/track/", new Blob([data], { type: "application/json" }));
    else fetch("/api/sponsorships/track/", { method: "POST", body: data, headers: { "Content-Type": "application/json" }, keepalive: true }).catch(() => {});
  } catch {}
}

/** Counts one resource page view per page load (unique daily visitors only when the visitor allows tracking). */
export function ResourcePageView({ resource }: { resource: string }) {
  useEffect(() => { beacon({ kind: "view", resource, unique: trackingAllowed() }); }, [resource]);
  return null;
}

/**
 * Wraps a sponsor block and counts an impression for its sponsors once it has actually been on screen (at
 * least half visible for one second), once per page load. Page views and impressions are counted separately.
 */
export function SponsorImpressions({ resource, ids, children, className }: { resource: string; ids: string[]; children: React.ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const key = ids.join(",");
  useEffect(() => {
    const el = ref.current;
    if (!el || !ids.length || typeof IntersectionObserver === "undefined") return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let sent = false;
    const io = new IntersectionObserver(([e]) => {
      if (sent) return;
      if (e.isIntersecting && e.intersectionRatio >= 0.5) {
        // Only an impression that started on a counted page is sent (beacon() checks again when it fires).
        if (analyticsActive()) timer ??= setTimeout(() => { sent = true; beacon({ kind: "impression", resource, ids }); io.disconnect(); }, 1000);
      } else if (timer) { clearTimeout(timer); timer = null; }
    }, { threshold: [0, 0.5, 1] });
    io.observe(el);
    return () => { io.disconnect(); if (timer) clearTimeout(timer); };
  }, [resource, key]); // eslint-disable-line react-hooks/exhaustive-deps
  return <div ref={ref} className={className} data-sponsor-ids={key}>{children}</div>;
}
