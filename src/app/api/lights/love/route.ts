import { NextResponse } from "next/server";
import { z } from "zod";
import { clientIp, getCurrentUser } from "@/lib/auth";
import { rateLimit } from "@/lib/rate-limit";
import { toggleLove, voterKeyFor } from "@/lib/lights/server";

export const dynamic = "force-dynamic";

const body = z.object({ displayId: z.string().regex(/^[a-z0-9]{8,40}$/i), love: z.boolean(), deviceId: z.string().regex(/^[A-Za-z0-9-]{16,64}$/).nullish() });

/**
 * Love / recommend a display. No account needed: members count once per account, guests once per device
 * (a random id kept on the device, stored only as a keyed hash). Rate-limited per IP.
 */
export async function POST(req: Request) {
  const origin = req.headers.get("origin");
  const host = req.headers.get("host");
  if (origin && host) {
    try { if (new URL(origin).host !== host) return NextResponse.json({ error: "Bad origin" }, { status: 403 }); } catch { return NextResponse.json({ error: "Bad origin" }, { status: 403 }); }
  }
  const ip = await clientIp();
  if (!rateLimit(`lights-love:${ip}`, 60, 60 * 60_000).ok) return NextResponse.json({ error: "Too many votes from here. Please try again later." }, { status: 429 });
  let p: z.infer<typeof body>;
  try { p = body.parse(await req.json()); } catch { return NextResponse.json({ error: "Invalid request." }, { status: 400 }); }
  const user = await getCurrentUser();
  const key = voterKeyFor(user?.id ?? null, p.deviceId ?? null);
  if (!key) return NextResponse.json({ error: "Please reload the page and try again." }, { status: 400 });
  const r = await toggleLove(p.displayId, key, user?.id ?? null, p.love);
  if (!r) return NextResponse.json({ error: "This display isn't available." }, { status: 404 });
  return NextResponse.json(r, { headers: { "Cache-Control": "no-store" } });
}
