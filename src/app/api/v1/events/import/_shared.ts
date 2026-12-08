import "server-only";
import { NextResponse } from "next/server";
import { clientIp } from "@/lib/auth";
import { rateLimit } from "@/lib/rate-limit";
import { authenticateApiKey, keyFromRequest } from "@/lib/event-import/api-keys";
import { API_RATE, IMPORT_API_VERSION } from "@/lib/event-import/spec";

/** Structured JSON responses for the import API (never cached). */
export function apiJson(body: Record<string, unknown>, status = 200, headers: Record<string, string> = {}) {
  return NextResponse.json({ api_version: IMPORT_API_VERSION, ...body }, { status, headers: { "Cache-Control": "no-store", ...headers } });
}
export function apiError(status: number, code: string, message: string, extra: Record<string, unknown> = {}, headers: Record<string, string> = {}) {
  return apiJson({ ok: false, error: { code, message, ...extra } }, status, headers);
}

/** Authenticates the API key and applies rate limits. Returns the key or an error response. */
export async function authorize(req: Request, kind: "read" | "write") {
  const ip = await clientIp();
  // Failed attempts are limited per network address, so keys can't be guessed.
  if (!rateLimit(`evimport-ip:${ip}`, 60, 10 * 60_000).ok) return { res: apiError(429, "rate_limited", "Too many requests from this address. Try again in a few minutes.", {}, { "Retry-After": "600" }) };
  const auth = await authenticateApiKey(keyFromRequest(req), ip);
  if (!auth.ok) {
    console.warn(`[event-import-api] ${auth.code} from ${ip}`);
    return { res: apiError(401, auth.code, auth.message, {}, { "WWW-Authenticate": 'Bearer realm="event-import"' }) };
  }
  const k = auth.key.id;
  const limits = kind === "write"
    ? [rateLimit(`evimport:${k}:m`, API_RATE.perMinute, 60_000), rateLimit(`evimport:${k}:h`, API_RATE.perHour, 3600_000)]
    : [rateLimit(`evimport-read:${k}:m`, 60, 60_000)];
  if (limits.some((l) => !l.ok)) return { res: apiError(429, "rate_limited", `Rate limit reached (${API_RATE.perMinute} imports per minute, ${API_RATE.perHour} per hour). Wait and retry.`, {}, { "Retry-After": "60" }) };
  return { key: auth.key, ip };
}
