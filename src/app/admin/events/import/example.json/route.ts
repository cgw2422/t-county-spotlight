import { requireStaff } from "@/lib/auth";
import { EXAMPLE_REQUEST } from "@/lib/event-import/spec";

export const dynamic = "force-dynamic";

export async function GET() {
  await requireStaff();
  return new Response(JSON.stringify(EXAMPLE_REQUEST, null, 2) + "\n", { headers: { "Content-Type": "application/json; charset=utf-8", "Content-Disposition": 'attachment; filename="t-county-connect-event-import-example.json"', "Cache-Control": "no-store" } });
}
