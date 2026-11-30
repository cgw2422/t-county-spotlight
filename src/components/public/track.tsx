"use client";
import { useEffect } from "react";

export type TrackPayload = { type: string; businessId?: string | null; targetType?: string; targetId?: string };

/**
 * False when the visitor has asked not to be tracked (Global Privacy Control or
 * Do Not Track). Every client-side signal goes through this check; /api/track
 * also drops requests carrying the matching headers.
 */
export function trackingAllowed() {
  try {
    const nav = navigator as Navigator & { globalPrivacyControl?: boolean; msDoNotTrack?: string };
    const w = window as Window & { doNotTrack?: string };
    if (nav.globalPrivacyControl === true) return false;
    if (nav.doNotTrack === "1" || nav.doNotTrack === "yes" || w.doNotTrack === "1" || nav.msDoNotTrack === "1") return false;
    return true;
  } catch {
    return false;
  }
}

/**
 * False while public analytics must not record this browser: a signed-in administrator (the server marks the
 * page `<html data-analytics="off">`; see src/lib/analytics-exclusion.ts) or any admin dashboard page. Checked
 * when a signal is sent, so nothing queued on an administrator's page goes out later. Any future third-party
 * analytics script must check this too. The server enforces the same rule on every analytics endpoint.
 */
export function analyticsActive() {
  try {
    if (document.documentElement.dataset.analytics === "off") return false;
    if (/^\/admin(\/|$)/.test(location.pathname)) return false;
    return true;
  } catch {
    return false;
  }
}

/** Fire-and-forget engagement beacon (no cookies, no third parties). Skipped under GPC / Do Not Track. */
let last = { body: "", at: 0 };

export function sendTrack(p: TrackPayload) {
  if (!trackingAllowed() || !analyticsActive()) return;
  try {
    const body = JSON.stringify(p);
    // Drop an identical signal fired again within a second (double mounts, double taps).
    const now = Date.now();
    if (body === last.body && now - last.at < 1000) return;
    last = { body, at: now };
    if (navigator.sendBeacon) {
      navigator.sendBeacon("/api/track/", new Blob([body], { type: "application/json" }));
    } else {
      fetch("/api/track/", { method: "POST", body, headers: { "Content-Type": "application/json" }, keepalive: true }).catch(() => {});
    }
  } catch {}
}

/** Records one view when the page mounts. */
export function TrackView(p: TrackPayload) {
  const { type, businessId, targetType, targetId } = p;
  useEffect(() => {
    sendTrack({ type, businessId, targetType, targetId });
  }, [type, businessId, targetType, targetId]);
  return null;
}

/** An outbound link/button that records a click (website, phone, directions). */
export function TrackedLink({ track, children, ...rest }: React.AnchorHTMLAttributes<HTMLAnchorElement> & { track: TrackPayload }) {
  return (
    <a {...rest} onClick={(e) => { sendTrack(track); rest.onClick?.(e); }}>
      {children}
    </a>
  );
}
