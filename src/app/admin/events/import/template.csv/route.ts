import { requireStaff } from "@/lib/auth";
import { csvTemplate } from "@/lib/event-import/spec";

export const dynamic = "force-dynamic";

export async function GET() {
  await requireStaff();
  return new Response("﻿" + csvTemplate(), { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="t-county-connect-event-import-template.csv"', "Cache-Control": "no-store" } });
}
