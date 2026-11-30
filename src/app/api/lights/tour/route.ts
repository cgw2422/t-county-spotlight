import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { rateLimit } from "@/lib/rate-limit";
import { getLightsSettings, publicDisplayWhere } from "@/lib/lights/server";
import { sanitizePlain } from "@/lib/sanitize";

export const dynamic = "force-dynamic";
const noStore = { "Cache-Control": "private, no-store" };

/** The signed-in member's saved tour for this season. Guests get `signedIn: false` (their tour stays on the device). */
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ signedIn: false }, { headers: noStore });
  const { season } = await getLightsSettings();
  const t = await db.lightTour.findUnique({ where: { userId_season: { userId: user.id, season } }, select: { name: true, stopIds: true, updatedAt: true } });
  return NextResponse.json({ signedIn: true, tour: t ? { ...t, updatedAt: t.updatedAt.toISOString() } : null }, { headers: noStore });
}

const body = z.object({ stopIds: z.array(z.string().regex(/^[a-z0-9]{8,40}$/i)).max(40), name: z.string().max(80).optional() });

/** Saves the member's tour (only published displays of this season are kept, in the given order). */
export async function PUT(req: Request) {
  const origin = req.headers.get("origin");
  const host = req.headers.get("host");
  if (origin && host) {
    try { if (new URL(origin).host !== host) return NextResponse.json({ error: "Bad origin" }, { status: 403 }); } catch { return NextResponse.json({ error: "Bad origin" }, { status: 403 }); }
  }
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Sign in to save your tour to your account." }, { status: 401, headers: noStore });
  if (!rateLimit(`lights-tour:${user.id}`, 120, 60 * 60_000).ok) return NextResponse.json({ error: "Too many saves. Try again later." }, { status: 429 });
  let p: z.infer<typeof body>;
  try { p = body.parse(await req.json()); } catch { return NextResponse.json({ error: "Invalid tour." }, { status: 400 }); }
  const { season } = await getLightsSettings();
  const ids = [...new Set(p.stopIds)];
  const ok = new Set((await db.lightDisplay.findMany({ where: publicDisplayWhere(season, { id: { in: ids } }), select: { id: true } })).map((d) => d.id));
  const stopIds = ids.filter((id) => ok.has(id));
  const name = sanitizePlain(p.name ?? "", 80) || "My Tour";
  await db.lightTour.upsert({ where: { userId_season: { userId: user.id, season } }, create: { userId: user.id, season, stopIds, name }, update: { stopIds, name } });
  return NextResponse.json({ ok: true, stopIds }, { headers: noStore });
}
