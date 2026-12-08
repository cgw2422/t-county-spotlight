import { ActionForm, DirtyIndicator, Submit } from "@/components/admin/action-form";
import { Card } from "@/components/admin/page-header";
import { Checkbox, FormGrid, SelectField, TextArea, TextField } from "@/components/admin/form-field";
import { SearchSelect } from "@/components/admin/search-select";
import { CommunityField } from "@/components/public/community-field";
import type { ImportDraft } from "@/lib/event-import/normalize";
import { saveImportItem } from "../../actions";

type PickItem = { id: string; label: string; sub?: string | null };

/** Edit form for a queued import (the normalized draft). Saving re-runs validation and duplicate checks. */
export function ItemForm({ id, d, categories, business, organization, allowOutside }: {
  id: string; d: ImportDraft; categories: { id: string; name: string }[]; business: PickItem | null; organization: PickItem | null; allowOutside: boolean;
}) {
  return (
    <ActionForm action={saveImportItem} warnUnsaved className="space-y-6">
      <input type="hidden" name="id" value={id} />
      <Card title="Event">
        <div className="space-y-4">
          <TextField name="title" label="Event name" required defaultValue={d.title} maxLength={200} />
          <TextField name="shortDescription" label="Short description" defaultValue={d.shortDescription ?? ""} maxLength={500} help="Used as the description when there's no full description." />
          <TextArea name="description" label="Full description" defaultValue={d.description ?? ""} rows={6} help="Plain text (blank line = new paragraph) or simple HTML." />
          <SelectField name="eventStatus" label="Status at the source" defaultValue={d.eventStatus} options={[{ value: "scheduled", label: "Scheduled" }, { value: "postponed", label: "Postponed" }, { value: "canceled", label: "Canceled" }]} />
        </div>
      </Card>
      <Card title="Date & time" description="Eastern Time (America/New_York).">
        <div className="space-y-4">
          <FormGrid cols={4}>
            <TextField name="startDate" type="date" label="Start date" required defaultValue={d.startDate ?? ""} />
            <TextField name="startTime" type="time" label="Start time" defaultValue={d.startTime ?? ""} />
            <TextField name="endDate" type="date" label="End date" defaultValue={d.endDate ?? ""} />
            <TextField name="endTime" type="time" label="End time" defaultValue={d.endTime ?? ""} />
          </FormGrid>
          <Checkbox name="allDay" label="All-day event" defaultChecked={d.allDay} />
          <fieldset className="rounded-xl border border-slate-200 p-4">
            <legend className="px-1 text-sm font-semibold text-slate-700">Repeats</legend>
            <FormGrid cols={4}>
              <SelectField name="freq" label="Frequency" defaultValue={d.recurrence?.freq ?? ""} options={[{ value: "", label: "Does not repeat" }, { value: "DAILY", label: "Daily" }, { value: "WEEKLY", label: "Weekly" }, { value: "MONTHLY", label: "Monthly" }]} />
              <TextField name="interval" type="number" min={1} max={52} label="Every" defaultValue={d.recurrence?.interval ?? 1} />
              <TextField name="until" type="date" label="Until" defaultValue={d.recurrence?.until ?? ""} />
              <TextField name="count" type="number" min={1} max={500} label="Times" defaultValue={d.recurrence?.count ?? ""} />
            </FormGrid>
            <TextField name="recurrenceNotes" label="Schedule notes from the source" defaultValue={d.recurrenceNotes ?? ""} wrapClassName="mt-3" />
          </fieldset>
        </div>
      </Card>
      <Card title="Location">
        <FormGrid>
          <TextField name="venue" label="Venue" defaultValue={d.venue ?? ""} />
          <TextField name="address" label="Street address" defaultValue={d.address ?? ""} />
          <CommunityField name="city" label="Community" required={false} allowOutside={allowOutside}
            defaultValue={{ community: d.city, outsideCounty: d.outsideCounty, state: d.state }} />
          <TextField name="zip" label="ZIP code" defaultValue={d.zip ?? ""} maxLength={10} inputMode="numeric" />
        </FormGrid>
      </Card>
      <Card title="Details">
        <div className="space-y-4">
          <FormGrid>
            <SelectField name="categoryId" label="Category" defaultValue={d.categoryId ?? ""} placeholder="No category" options={categories.map((c) => ({ value: c.id, label: c.name }))} help={d.categoryInput && !d.categoryId ? `Sent as “${d.categoryInput}”.` : undefined} />
            <TextField name="organizer" label="Organizer" defaultValue={d.organizer ?? ""} />
          </FormGrid>
          <FormGrid>
            <SearchSelect name="business" type="business" multiple={false} label="Associated business" initial={business ? [business] : []} placeholder="Search businesses…" help={d.businessInput && !d.businessId ? `Sent as “${d.businessInput}” (not found).` : "Only businesses already on the site."} />
            <SearchSelect name="organization" type="organization" multiple={false} label="Church or nonprofit" initial={organization ? [organization] : []} placeholder="Search organizations…" help={d.organizationInput && !d.organizationId ? `Sent as “${d.organizationInput}” (not found).` : "Only organizations already on the site."} />
          </FormGrid>
          <FormGrid>
            <SelectField name="isFree" label="Admission" defaultValue={d.isFree === true ? "free" : d.isFree === false ? "paid" : ""} options={[{ value: "", label: "Not known" }, { value: "free", label: "Free" }, { value: "paid", label: "Paid" }]} help="“Not known” shows no admission line on the event page." />
            <TextField name="price" label="Price (when paid)" defaultValue={d.price ?? ""} maxLength={60} placeholder="$5 adults, kids free" />
          </FormGrid>
        </div>
      </Card>
      <Card title="Links">
        <FormGrid>
          <TextField name="officialUrl" type="url" label="Official event page" defaultValue={d.officialUrl ?? ""} placeholder="https://" />
          <TextField name="ticketUrl" type="url" label="Registration / tickets" defaultValue={d.ticketUrl ?? ""} placeholder="https://" />
          <TextField name="sourceUrl" type="url" label="Original source (admin only)" defaultValue={d.sourceUrl ?? ""} placeholder="https://" />
          <TextField name="lastVerified" type="date" label="Date last verified" defaultValue={d.lastVerified ?? ""} />
          <TextField name="imageUrl" type="url" label="Image URL" defaultValue={d.imageUrl ?? ""} placeholder="https://" />
          <div className="self-end">
            <Checkbox name="useImage" label="I have permission to use this image" defaultChecked={d.useImage} help="Only then is it shown on the event page (linked, not copied)." />
          </div>
        </FormGrid>
      </Card>
      <div className="flex flex-wrap items-center gap-3">
        <Submit className="btn-primary" pendingText="Saving…">Save and re-check</Submit>
        <DirtyIndicator />
      </div>
    </ActionForm>
  );
}
