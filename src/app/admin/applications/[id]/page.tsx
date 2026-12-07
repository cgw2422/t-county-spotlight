import { notFound } from "next/navigation";
import Link from "next/link";
import { CheckCircle2 } from "lucide-react";
import { requireStaff } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDateTime } from "@/lib/utils";
import { PageHeader, Card, Notice } from "@/components/admin/page-header";
import { ActionForm, Submit } from "@/components/admin/action-form";
import { ActionButton } from "@/components/admin/action-button";
import { Checkbox, SelectField, TextArea } from "@/components/admin/form-field";
import { StatusBadge } from "@/components/admin/status-badge";
import { applicationClaim, applicationWantsAdvertising } from "@/lib/applications";
import { ChangeListingType } from "@/components/admin/change-listing-type";
import { conversionPreview } from "@/lib/listing-conversion";
import { approveApplication, rejectApplication } from "../actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Review application" };

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-1 py-2.5 sm:grid-cols-[160px_1fr] sm:gap-4">
      <dt className="text-sm font-medium text-slate-500">{label}</dt>
      <dd className="min-w-0 break-words text-sm text-slate-900">{children || <span className="text-slate-400">—</span>}</dd>
    </div>
  );
}

export default async function ApplicationPage({ params }: { params: Promise<{ id: string }> }) {
  const staff = await requireStaff();
  const isAdmin = staff.role === "ADMIN";
  const { id } = await params;
  const app = await db.businessApplication.findUnique({ where: { id }, include: { user: { select: { id: true, email: true, name: true, status: true, passwordHash: true } }, business: { select: { id: true, name: true } } } });
  if (!app) notFound();
  const [categories, existingUser, similar] = await Promise.all([
    db.businessCategory.findMany({ orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: { id: true, name: true } }),
    // Linked applications only ever go to the linked account; older ones fall back to the application email.
    app.userId ? db.user.findUnique({ where: { id: app.userId }, select: { id: true, role: true, status: true } }) : db.user.findUnique({ where: { email: app.email.toLowerCase() }, select: { id: true, role: true, status: true } }),
    db.business.findMany({ where: { name: { contains: app.businessName.split(/\s+/)[0], mode: "insensitive" }, deletedAt: null }, take: 5, select: { id: true, name: true, city: true } }),
  ]);
  // Claim of an existing listing vs. a new business (claims never create a listing).
  const claim = applicationClaim(app);
  const claimed = claim
    ? await db.business.findUnique({
      where: { id: claim.businessId },
      select: { id: true, name: true, slug: true, status: true, deletedAt: true, owners: { orderBy: { createdAt: "asc" }, select: { role: true, user: { select: { name: true, email: true } } } } },
    })
    : null;
  const claimDeleted = !!claim && (!claimed || !!claimed.deletedAt);
  const claimOwners = claimed?.owners.filter((o) => o.role === "OWNER") ?? [];
  // Claims are only approved for unclaimed listings (re-checked under a lock when approving).
  const claimTaken = !!claim && !claimDeleted && claimOwners.length > 0;
  const applicantBlocked = !!existingUser && existingUser.status !== "ACTIVE";
  const accountNote = existingUser
    ? (applicantBlocked ? `The applicant's account is ${existingUser.status === "DELETED" ? "deleted" : "blocked"}.` : `${app.userId ? "The applicant's own" : "Existing"} ${existingUser.role.toLowerCase().replace("_", " ")} account will be linked. Their password isn't changed.`)
    : "A Business Owner account will be created without a password, and they're emailed an invitation to set one.";
  const guess = categories.find((c) => app.category && c.name.toLowerCase().includes(app.category.toLowerCase().split(/[ &,]/)[0]));
  // A pending application (not a claim) can become a church/nonprofit registration instead (administrators only).
  const clt = isAdmin && app.status === "PENDING" && !applicationClaim(app) ? await conversionPreview({ kind: "application", id: app.id }) : null;
  const convertedTo = app.data && typeof app.data === "object" && !Array.isArray(app.data) ? ((app.data as Record<string, unknown>).convertedTo as { kind: string; organizationId: string } | undefined) : undefined;
  const extra = app.data && typeof app.data === "object" ? Object.entries(app.data as Record<string, unknown>).filter(([k, v]) => k !== "advertisingInterest" && k !== "convertedTo" && v !== null && v !== "" && typeof v !== "object") : [];

  return (
    <>
      <PageHeader title={app.businessName} back={{ href: "/admin/applications/", label: "Applications" }} eyebrow={<StatusBadge status={app.status} />} description={`Submitted ${formatDateTime(app.createdAt)}`}
        actions={clt ? <ChangeListingType listing={{ kind: "application", id: app.id }} preview={clt} /> : undefined} />
      {convertedTo && (
        <div className="mb-4" data-testid="application-converted">
          <Notice tone="info" title="Converted">This application became a {convertedTo.kind === "CHURCH" ? "church" : "nonprofit"} registration instead of a business listing. <Link href={`/admin/organizations/${convertedTo.organizationId}/`} className="font-semibold underline">Open it</Link></Notice>
        </div>
      )}
      <div className="mb-4" data-testid="application-kind">
        {claim ? (
          <span className="badge-amber">
            Claim of existing listing:{" "}
            {claimed ? <Link className="underline" href={`/admin/businesses/${claimed.id}/`}>{claimed.name}</Link> : (claim.name || "deleted listing")}
            {claimDeleted && " (deleted)"}
          </span>
        ) : <span className="badge-blue">New business</span>}
      </div>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="space-y-6">
          <Card title="Application details">
            <dl className="divide-y divide-slate-100">
              <Row label="Business">{app.businessName}</Row>
              <Row label="Type">{claim ? <>Claim of existing listing: {claimed && !claimed.deletedAt ? <Link className="text-brand-700 hover:underline" href={`/admin/businesses/${claimed.id}/`}>{claimed.name}</Link> : <>{claim.name || "unknown listing"} (deleted)</>}</> : "New business"}</Row>
              <Row label="Contact">{app.contactName}</Row>
              <Row label="Email"><a className="text-brand-700 hover:underline" href={`mailto:${app.email}`}>{app.email}</a></Row>
              <Row label="Phone">{app.phone}</Row>
              <Row label="Website">{app.website && <a className="text-brand-700 hover:underline" href={/^https?:/.test(app.website) ? app.website : `https://${app.website}`} target="_blank" rel="noreferrer nofollow">{app.website}</a>}</Row>
              <Row label="Address">{[app.address, app.city].filter(Boolean).join(", ")}</Row>
              <Row label="Category">{app.category}</Row>
              <Row label="Wants spotlight">{app.wantsSpotlight ? "Yes — interested in an editorial spotlight" : "No"}</Row>
              <Row label="Advertising & sponsorship info"><span data-testid="app-advertising-interest">{applicationWantsAdvertising(app) ? "Yes, opted in (saved to the business when approved)" : "No"}</span></Row>
              <Row label="Message">{app.message && <p className="whitespace-pre-wrap">{app.message}</p>}</Row>
              {extra.map(([k, v]) => <Row key={k} label={k}>{String(v)}</Row>)}
              <Row label="Account">{app.user ? <><Link className="text-brand-700 hover:underline" href={`/admin/users/${app.user.id}/`}>{app.user.name || app.user.email}</Link> (linked account{app.user.status !== "ACTIVE" ? `, ${app.user.status === "SUSPENDED" ? "blocked" : "deleted"}` : ""})</> : "Not linked to an account (older application)"}</Row>
            </dl>
          </Card>
          {claimDeleted && (
            <Notice tone="danger" title="The claimed listing was deleted">
              {claim?.name || "The listing"} no longer exists, so this can&apos;t be approved as a claim. Reject the application (the applicant is emailed your reason), or ask them to apply as a new business.
            </Notice>
          )}
          {claimTaken && (
            <Notice tone="warn" title="This listing is already managed">
              <p data-testid="claim-owner-warning">This listing already has {claimOwners.length} owner{claimOwners.length === 1 ? "" : "s"}: {claimOwners.map((o) => `${o.user.name ? `${o.user.name} ` : ""}<${o.user.email}>`).join(", ")}. Claims are only approved for unclaimed listings, so this one can&apos;t be approved. If {app.email} should have access, add them from <Link className="underline" href={`/admin/businesses/${claimed!.id}/`}>Listing Access</Link>; otherwise reject the application.</p>
            </Notice>
          )}
          {applicantBlocked && (
            <Notice tone="danger" title="Applicant account isn't active">
              <p data-testid="applicant-blocked">{accountNote} Approval can&apos;t grant ownership to it. {existingUser!.status === "SUSPENDED" ? "Unblock the account first (Admin → Users) or reject the application." : "Reject the application."}</p>
            </Notice>
          )}
          {!claim && similar.length > 0 && (
            <Notice tone="warn" title="Possible duplicates">
              <ul className="mt-1 list-disc pl-5">{similar.map((s) => <li key={s.id}><Link className="underline" href={`/admin/businesses/${s.id}/`}>{s.name}</Link>{s.city ? ` — ${s.city}` : ""}</li>)}</ul>
            </Notice>
          )}
        </div>
        <div className="space-y-6">
          {app.status === "PENDING" ? (
            <>
              {claim ? (
                <Card title="Approve claim">
                  {claimDeleted ? (
                    <p className="text-sm text-slate-600">Approval is blocked because the claimed listing was deleted. Reject this application instead.</p>
                  ) : claimTaken || applicantBlocked ? (
                    <p className="text-sm text-slate-600" data-testid="approve-blocked">{claimTaken ? "Approval is blocked because the listing already has an owner." : "Approval is blocked because the applicant's account isn't active."}</p>
                  ) : (
                    <ActionForm action={approveApplication} className="space-y-3">
                      <input type="hidden" name="id" value={app.id} />
                      <p className="text-sm text-slate-600">
                        Approving adds <strong className="break-all">{app.email}</strong> as an <strong>owner</strong> of the existing listing{" "}
                        <Link className="text-brand-700 underline" href={`/admin/businesses/${claimed!.id}/`}>{claimed!.name}</Link>. No new listing is created and the listing&apos;s content, photos, recommendations and membership stay as they are.
                      </p>
                      <p className="text-xs text-slate-500">{accountNote}</p>
                      <Checkbox name="notify" defaultChecked label="Email the applicant" />
                      <TextArea name="note" label="Note to applicant (optional)" rows={2} />
                      <Submit pendingText="Approving…" className="btn-primary w-full"><CheckCircle2 className="h-4 w-4" /> Approve claim & add owner</Submit>
                    </ActionForm>
                  )}
                </Card>
              ) : (
              <Card title="Approve">
                <ActionForm action={approveApplication} className="space-y-3">
                  <input type="hidden" name="id" value={app.id} />
                  <SelectField name="status" label="Create listing as" options={[{ value: "DRAFT", label: "Draft (review before publishing)" }, { value: "PUBLISHED", label: "Published immediately" }]} />
                  <fieldset>
                    <legend className="label">Categories</legend>
                    <div className="max-h-44 overflow-y-auto rounded-lg border border-slate-200 p-2">
                      {categories.map((c) => (
                        <label key={c.id} className="flex min-h-9 items-center gap-2 text-sm"><input type="checkbox" name="categories" value={c.id} defaultChecked={guess?.id === c.id} className="h-4 w-4 accent-brand-600" />{c.name}</label>
                      ))}
                    </div>
                  </fieldset>
                  <Checkbox name="linkOwner" defaultChecked label={`Link ${app.email} as owner`} help={accountNote} />
                  <Checkbox name="notify" defaultChecked label="Email the applicant" />
                  <TextArea name="note" label="Note to applicant (optional)" rows={2} />
                  <Submit pendingText="Approving…" className="btn-primary w-full"><CheckCircle2 className="h-4 w-4" /> Approve & create listing</Submit>
                </ActionForm>
              </Card>
              )}
              <Card title="Reject">
                <p className="mb-3 text-sm text-slate-600">The applicant is emailed the reason you give.</p>
                <ActionButton action={rejectApplication} fields={{ id: app.id }} className="btn-secondary w-full text-red-700" prompt={{ name: "note", label: "Reason for rejection", required: true, placeholder: "e.g. This business is outside Tuscarawas County." }} confirm={{ title: "Reject this application?", confirmLabel: "Reject & notify", danger: true }}>
                  Reject application
                </ActionButton>
              </Card>
            </>
          ) : (
            <Card title="Review">
              <p className="text-sm text-slate-700"><StatusBadge status={app.status} /> {app.reviewedAt && `on ${formatDateTime(app.reviewedAt)}`}</p>
              {app.reviewNote && <p className="mt-2 whitespace-pre-wrap rounded-lg bg-slate-50 p-3 text-sm text-slate-700">{app.reviewNote}</p>}
              {app.business && <Link href={`/admin/businesses/${app.business.id}/`} className="btn-secondary btn-sm mt-3">Open {app.business.name}</Link>}
            </Card>
          )}
        </div>
      </div>
    </>
  );
}
