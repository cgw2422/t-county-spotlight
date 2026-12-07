import Link from "next/link";
import { db } from "@/lib/db";
import { formatDateTime } from "@/lib/utils";
import { convertedTarget, LISTING_TYPE_LABEL } from "@/lib/listing-conversion";
import { Notice } from "./page-header";

const label = (t: string) => (LISTING_TYPE_LABEL as Record<string, string>)[t] ?? t;

/** After "Change listing type": what happened (previous and new type, by whom, when). */
export async function ConversionSuccess({ id }: { id: string }) {
  const c = await db.listingConversion.findFirst({ where: { toId: id }, orderBy: { createdAt: "desc" } });
  if (!c) return null;
  const admin = c.adminId ? await db.user.findUnique({ where: { id: c.adminId }, select: { name: true, email: true } }) : null;
  return (
    <div className="mb-4" data-testid="conversion-success">
      <Notice tone="success" title="Listing type changed">
        Converted from {label(c.fromType).toLowerCase()} to {label(c.toType).toLowerCase()}{admin ? ` by ${admin.name || admin.email}` : ""} on {formatDateTime(c.createdAt)}. The owner keeps the same account and access; nothing was deleted.
      </Notice>
    </div>
  );
}

/** On an archived record left behind by a conversion: where the listing lives now. */
export async function ConvertedAwayNotice({ kind, id }: { kind: "business" | "organization"; id: string }) {
  const t = await convertedTarget({ kind, id });
  if (!t) return null;
  return (
    <div className="mb-4" data-testid="converted-away">
      <Notice tone="info" title="This listing was converted">
        It became a {label(t.type).toLowerCase()} listing on {formatDateTime(t.at)}. This archived record keeps anything that only applies to the old type and is reused if the listing is converted back. <Link href={t.adminHref} className="font-semibold underline">Open the current listing</Link>
      </Notice>
    </div>
  );
}
