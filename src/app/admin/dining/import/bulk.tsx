"use client";
import { ActionForm, Submit } from "@/components/admin/action-form";
import { candidateAction } from "../actions";

export function BulkCandidates({ children }: { children: React.ReactNode }) {
  return (
    <>
      <ActionForm action={candidateAction} id="bulk-candidates" className="mb-3 flex flex-wrap items-center gap-2 rounded-xl bg-slate-50 p-2">
        <span className="px-1 text-sm font-medium text-slate-600">With selected:</span>
        <Submit name="act" value="approve" className="btn-secondary btn-sm">Approve / merge</Submit>
        <Submit name="act" value="reject" className="btn-ghost btn-sm">Reject</Submit>
      </ActionForm>
      {children}
    </>
  );
}
