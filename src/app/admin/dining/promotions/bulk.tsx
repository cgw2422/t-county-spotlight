"use client";
import { ActionForm, Submit } from "@/components/admin/action-form";
import { promotionAction } from "../actions";

/** Bulk actions for the selected offers (checkboxes use form="bulk-offers"). */
export function BulkOffers({ children }: { children: React.ReactNode }) {
  return (
    <>
      <ActionForm action={promotionAction} id="bulk-offers" className="mb-3 flex flex-wrap items-center gap-2 rounded-xl bg-slate-50 p-2">
        <span className="px-1 text-sm font-medium text-slate-600">With selected:</span>
        <input type="hidden" name="alsoApprove" value="0" />
        <Submit name="act" value="approve" className="btn-secondary btn-sm">Approve</Submit>
        <Submit name="act" value="verify" className="btn-secondary btn-sm">Mark verified today</Submit>
        <Submit name="act" value="unverify" className="btn-ghost btn-sm">Needs re-verifying</Submit>
        <Submit name="act" value="unpublish" className="btn-ghost btn-sm">Unpublish</Submit>
        <Submit name="act" value="reject" className="btn-ghost btn-sm">Reject</Submit>
      </ActionForm>
      {children}
    </>
  );
}
