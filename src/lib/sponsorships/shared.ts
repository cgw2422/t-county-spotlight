/**
 * Community resource sponsorships — client-safe constants and helpers. Prices and contact details never pass
 * through the public types here.
 */

export const DISPLAY_STYLES = ["presenting", "supporting"] as const;
export type DisplayStyle = (typeof DISPLAY_STYLES)[number];
export const DISPLAY_STYLE_LABEL: Record<DisplayStyle, string> = { presenting: "Presenting (large, near the top)", supporting: "Supporting (logos in the sponsors section)" };

export const AGREEMENT_STATUSES = ["draft", "active", "inactive", "expired", "archived"] as const;
export type AgreementStatus = (typeof AGREEMENT_STATUSES)[number];
export const AGREEMENT_STATUS_LABEL: Record<AgreementStatus, string> = { draft: "Draft", active: "Active", inactive: "Paused", expired: "Expired", archived: "Archived" };

export const TERM_TYPES = ["seasonal", "monthly", "annual", "custom"] as const;
export type TermType = (typeof TERM_TYPES)[number];
export const TERM_LABEL: Record<TermType, string> = { seasonal: "Seasonal (one season)", monthly: "Monthly", annual: "Annual", custom: "Custom dates" };

export const PAYMENT_STATUSES = ["unpaid", "partial", "paid", "waived", "refunded"] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];
export const PAYMENT_STATUS_LABEL: Record<PaymentStatus, string> = { unpaid: "Unpaid", partial: "Partly paid", paid: "Paid", waived: "No charge", refunded: "Refunded" };
export const PAYMENT_METHODS = ["check", "cash", "card", "bank_transfer", "venmo", "paypal", "stripe", "other"] as const;
export const PAYMENT_METHOD_LABEL: Record<(typeof PAYMENT_METHODS)[number], string> = {
  check: "Check", cash: "Cash", card: "Card", bank_transfer: "Bank transfer", venmo: "Venmo", paypal: "PayPal", stripe: "Stripe", other: "Other",
};

export const INQUIRY_STATUSES = ["new", "contacted", "interested", "proposal_sent", "awaiting_payment", "won", "declined"] as const;
export type InquiryStatus = (typeof INQUIRY_STATUSES)[number];
export const INQUIRY_STATUS_LABEL: Record<InquiryStatus, string> = {
  new: "New inquiry", contacted: "Contacted", interested: "Interested", proposal_sent: "Proposal sent", awaiting_payment: "Awaiting payment", won: "Won", declined: "Declined",
};
export const INQUIRY_STATUS_BADGE: Record<InquiryStatus, string> = {
  new: "badge-amber", contacted: "badge-blue", interested: "badge-blue", proposal_sent: "badge-blue", awaiting_payment: "badge-orange", won: "badge-green", declined: "badge-gray",
};
export const INQUIRY_SOURCES = ["form", "phone", "facebook", "in_person", "email", "other"] as const;
export const INQUIRY_SOURCE_LABEL: Record<(typeof INQUIRY_SOURCES)[number], string> = {
  form: "Website form", phone: "Phone call", facebook: "Facebook message", in_person: "In person", email: "Email", other: "Other",
};
export const ACTIVITY_KINDS = ["note", "call", "email", "meeting", "message"] as const;
export const ACTIVITY_LABEL: Record<(typeof ACTIVITY_KINDS)[number] | "status", string> = { note: "Note", call: "Phone call", email: "Email", meeting: "Meeting", message: "Message", status: "Status change" };

export const BENEFIT_KINDS = ["newsletter_ad", "newsletter_mention", "facebook_post", "business_feature", "custom"] as const;
export type BenefitKind = (typeof BENEFIT_KINDS)[number];
export const BENEFIT_LABEL: Record<BenefitKind, string> = {
  newsletter_ad: "Newsletter advertisement", newsletter_mention: "Newsletter sponsor mention", facebook_post: "Facebook promotional post",
  business_feature: "Dedicated business feature", custom: "Other benefit",
};

export const isOneOf = <T extends string>(list: readonly T[], v: unknown): v is T => typeof v === "string" && (list as readonly string[]).includes(v);

export const formatMoney = (cents: number | null | undefined) =>
  cents == null ? "—" : new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: cents % 100 ? 2 : 0 }).format(cents / 100);
/** "1,250.50" / "$300" → cents; null when empty or invalid. */
export function parseMoney(v: unknown): number | null {
  const s = String(v ?? "").replace(/[$,\s]/g, "");
  if (!s) return null;
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return NaN as unknown as number;
  return Math.round(Number(s) * 100);
}

/** Payment status from what's been paid (manual statuses "waived" / "refunded" are kept). */
export function derivePaymentStatus(priceCents: number, paidCents: number, current: string): PaymentStatus {
  if (current === "waived" || current === "refunded") return current;
  if (priceCents <= 0) return paidCents > 0 ? "paid" : current === "unpaid" ? "unpaid" : "waived";
  if (paidCents >= priceCents) return "paid";
  return paidCents > 0 ? "partial" : "unpaid";
}

/** End date for a term starting at `start` (seasonal uses the resource's season end). */
export function termEnd(term: TermType, start: Date, seasonEnd?: string | null): Date | null {
  const d = new Date(start);
  if (term === "monthly") { d.setUTCMonth(d.getUTCMonth() + 1); return d; }
  if (term === "annual") { d.setUTCFullYear(d.getUTCFullYear() + 1); return d; }
  if (term === "seasonal" && seasonEnd && /^\d{2}-\d{2}$/.test(seasonEnd)) {
    const [m, day] = seasonEnd.split("-").map(Number);
    let end = new Date(Date.UTC(d.getUTCFullYear(), m - 1, day, 23, 59, 59));
    if (end <= d) end = new Date(Date.UTC(d.getUTCFullYear() + 1, m - 1, day, 23, 59, 59));
    return end;
  }
  return null;
}

/** Live publicly right now? */
export const isLive = (a: { status: string; startsAt: Date; endsAt: Date | null }, now = new Date()) =>
  a.status === "active" && a.startsAt <= now && (!a.endsAt || a.endsAt > now);

// ───────────── what the public component receives (no prices, contacts or notes) ─────────────

export type PublicSponsor = { agreementId: string; name: string; logoUrl: string | null; logoAlt: string; description: string | null; href: string | null };
export type PublicLevel = { id: string; name: string; displayStyle: DisplayStyle; publicLabel: string; sponsors: PublicSponsor[] };
export type PublicCta = { headline: string; description: string; button: string; href: string };
export type PublicSponsorship = {
  resourceKey: string; resourceName: string; theme: "dark" | "light";
  /** Live presenting sponsors for the band below the page header (empty when that placement is hidden). */
  presenting: PublicLevel[];
  /** Live supporting sponsors for the bottom section (empty when that placement is hidden). */
  supporting: PublicLevel[];
  /** The one "Become a Sponsor" invitation, in at most one of these places. */
  topCta: PublicCta | null;
  bottomCta: PublicCta | null;
};

export const PRESENTING_PLACEMENTS = ["below_header", "hidden"] as const;
export const SUPPORTING_PLACEMENTS = ["bottom", "hidden"] as const;
export const CTA_PLACEMENTS = ["auto", "top", "bottom", "none"] as const;
export const PLACEMENT_LABEL: Record<string, string> = {
  below_header: "Directly below the page header", hidden: "Don't show", bottom: "Near the bottom of the page",
  auto: "Automatic: top band while the presenting spot is open, otherwise the bottom", top: "Top band only (while there's no presenting sponsor)", none: "Don't show the invitation",
};

/**
 * Where the single invitation goes. Never in two places; never in the top band once a presenting sponsor is live.
 */
export function placeCta(o: { ctaPlacement: string; presentingPlacement: string; ctaOk: boolean; presentingLive: boolean; presentingOpen: boolean }): "top" | "bottom" | null {
  if (!o.ctaOk) return null;
  const topFree = !o.presentingLive;
  switch (o.ctaPlacement) {
    case "none": return null;
    case "top": return topFree ? "top" : null;
    case "bottom": return "bottom";
    default: return o.presentingPlacement !== "hidden" && topFree && o.presentingOpen ? "top" : "bottom";
  }
}

export const INQUIRY_PATH = (key: string) => `/sponsor/${key}/`;
export const CLICK_PATH = (agreementId: string) => `/go/sponsor/${agreementId}/`;
