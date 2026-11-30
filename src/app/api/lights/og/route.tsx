import { ImageResponse } from "next/og";
import fs from "node:fs/promises";
import path from "node:path";
import { getLightsSettings, publicDisplayBySlug } from "@/lib/lights/server";
import { CATEGORY_LABEL } from "@/lib/lights/shared";

export const dynamic = "force-dynamic";

async function font(file: string) {
  try { return await fs.readFile(path.join(process.cwd(), "node_modules", "@fontsource", file)); } catch { return null; }
}

/** Social sharing preview (1200×630): the guide, or one display (?d=slug). */
export async function GET(req: Request) {
  const slug = new URL(req.url).searchParams.get("d")?.slice(0, 120) ?? "";
  const s = await getLightsSettings();
  const d = slug ? await publicDisplayBySlug(slug, s.season) : null;
  const [bold, regular] = await Promise.all([font("montserrat/files/montserrat-latin-700-normal.woff"), font("open-sans/files/open-sans-latin-400-normal.woff")]);
  const fonts = [
    ...(bold ? [{ name: "Montserrat", data: bold, weight: 700 as const, style: "normal" as const }] : []),
    ...(regular ? [{ name: "Open Sans", data: regular, weight: 400 as const, style: "normal" as const }] : []),
  ];
  const colors = ["#ef4444", "#22c55e", "#facc15", "#3b82f6", "#f97316"];
  const title = d ? d.name : s.title;
  const sub = d ? `${CATEGORY_LABEL[d.category]} · ${d.community}` : `${s.season} map · driving tours · community favorites`;
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", background: "linear-gradient(180deg, #0b1f3a 0%, #122b52 55%, #7a0f1d 100%)", color: "#fff", fontFamily: "Open Sans", padding: "0 70px 56px" }}>
        <div style={{ display: "flex", justifyContent: "space-between" }}>
          {Array.from({ length: 22 }, (_, i) => <div key={i} style={{ width: 16, height: 26, borderRadius: "0 0 10px 10px", background: colors[i % 5], boxShadow: `0 0 18px ${colors[i % 5]}` }} />)}
        </div>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ display: "flex", fontSize: 30, color: "#fcd34d", letterSpacing: 4, textTransform: "uppercase" }}>{d ? "T County Christmas Lights" : "Tuscarawas County"}</div>
          <div style={{ display: "flex", marginTop: 18, fontFamily: "Montserrat", fontSize: title.length > 40 ? 64 : 84, lineHeight: 1.05, letterSpacing: -1 }}>{title}</div>
          <div style={{ display: "flex", marginTop: 22, fontSize: 34, color: "#e2e8f0" }}>{sub}</div>
        </div>
        <div style={{ display: "flex", fontFamily: "Montserrat", fontSize: 30, color: "#fff" }}>TCountyConnect.com/lights</div>
      </div>
    ),
    { width: 1200, height: 630, fonts: fonts.length ? fonts : undefined, headers: { "Cache-Control": "public, max-age=3600" } },
  );
}
