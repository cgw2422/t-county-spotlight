import { requireStaff } from "@/lib/auth";
import { db } from "@/lib/db";
import { absoluteUrl } from "@/lib/utils";
import { COMMUNITIES } from "@/lib/my-t-county-shared";
import { outsideAllowed } from "@/lib/outside-county-server";
import { importDocsMarkdown } from "@/lib/event-import/docs";

export const dynamic = "force-dynamic";

/** The API instructions as one Markdown file, to hand to an AI assistant or developer. */
export async function GET() {
  await requireStaff();
  const [categories, outside] = await Promise.all([db.eventCategory.findMany({ orderBy: { sortOrder: "asc" }, select: { name: true, slug: true } }), outsideAllowed("events")]);
  const md = importDocsMarkdown({ baseUrl: absoluteUrl("/").replace(/\/$/, ""), categories, communities: COMMUNITIES.map((c) => c.name), outsideAccepted: outside });
  return new Response(md, { headers: { "Content-Type": "text/markdown; charset=utf-8", "Content-Disposition": 'attachment; filename="t-county-connect-event-import-api.md"', "Cache-Control": "no-store" } });
}
