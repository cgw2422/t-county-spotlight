import { requireStaff } from "@/lib/auth";
import { IMPORT_COLUMNS } from "@/lib/dining/import-normalize";

/** Blank CSV template (header row only; the import page explains each column). */
export async function GET() {
  await requireStaff();
  return new Response(`${IMPORT_COLUMNS.join(",")}\n`, { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": "attachment; filename=dining-import-template.csv" } });
}
