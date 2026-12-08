import "server-only";
import crypto from "node:crypto";
import { db } from "../db";

/**
 * API keys for the event import API. A key is shown once when created; only its SHA-256 hash is stored, so a
 * database leak can't be replayed. Keys are revocable and never sent to the browser after creation.
 * Format: tcc_ev_<8 random chars>_<43 random chars>   (the first part is the public prefix shown in the admin list)
 */
const KEY_RE = /^tcc_ev_[a-z0-9]{8}_[A-Za-z0-9_-]{43}$/;
export const hashKey = (key: string) => crypto.createHash("sha256").update(key).digest("hex");

export async function createApiKey(name: string, createdById: string) {
  const prefix = `tcc_ev_${crypto.randomBytes(8).toString("hex").slice(0, 8)}`;
  const key = `${prefix}_${crypto.randomBytes(32).toString("base64url")}`;
  const row = await db.eventImportApiKey.create({ data: { name: name.slice(0, 80), prefix, keyHash: hashKey(key), createdById }, select: { id: true, prefix: true, name: true } });
  return { ...row, key };
}

export async function revokeApiKey(id: string) {
  const r = await db.eventImportApiKey.updateMany({ where: { id, revokedAt: null }, data: { revokedAt: new Date() } });
  return r.count === 1;
}

/** Reads the key from `Authorization: Bearer …` (or `X-API-Key`). */
export function keyFromRequest(req: Request): string | null {
  const auth = req.headers.get("authorization") ?? "";
  const m = auth.match(/^Bearer\s+(\S+)\s*$/i);
  const k = m?.[1] ?? req.headers.get("x-api-key")?.trim() ?? null;
  return k || null;
}

export type ApiKeyAuth = { ok: true; key: { id: string; name: string; prefix: string } } | { ok: false; code: "missing_key" | "invalid_key" | "revoked_key"; message: string };

export async function authenticateApiKey(key: string | null, ip: string | null): Promise<ApiKeyAuth> {
  if (!key) return { ok: false, code: "missing_key", message: "Send your API key as “Authorization: Bearer <key>”." };
  if (!KEY_RE.test(key)) return { ok: false, code: "invalid_key", message: "The API key isn't valid." };
  const hash = hashKey(key);
  const row = await db.eventImportApiKey.findUnique({ where: { keyHash: hash }, select: { id: true, name: true, prefix: true, revokedAt: true, keyHash: true } });
  // Constant-time comparison of the stored hash (defense in depth; the lookup is by hash already).
  if (!row || !crypto.timingSafeEqual(Buffer.from(row.keyHash), Buffer.from(hash))) return { ok: false, code: "invalid_key", message: "The API key isn't valid." };
  if (row.revokedAt) return { ok: false, code: "revoked_key", message: "This API key was revoked. Ask an administrator for a new one." };
  await db.eventImportApiKey.update({ where: { id: row.id }, data: { lastUsedAt: new Date(), lastUsedIp: ip?.slice(0, 64) ?? null, requestCount: { increment: 1 } } });
  return { ok: true, key: { id: row.id, name: row.name, prefix: row.prefix } };
}
