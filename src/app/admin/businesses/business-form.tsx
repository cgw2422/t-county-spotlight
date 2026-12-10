import Link from "next/link";
import { ActionForm, DirtyIndicator, Submit } from "@/components/admin/action-form";
import { Card } from "@/components/admin/page-header";
import { Checkbox, FormGrid, SelectField, TextArea, TextField } from "@/components/admin/form-field";
import { MediaField } from "@/components/admin/media-picker";
import { AdminCoverField } from "@/components/ui/cover-photo-field";
import { HoursEditor } from "@/components/admin/hours-editor";
import { CitySelect } from "@/components/admin/city-select";
import { ContentEditor } from "@/components/editor/content-editor";
import type { Business } from "@/generated/prisma/client";
import { GoogleListingAdminCard } from "@/components/business/google-listing-admin-card";
import { saveBusiness } from "./actions";
import type { BusinessSpotlightArticle } from "@/lib/spotlights";
import { HOMEPAGE_MODE_OPTIONS, type EligibilityCheck } from "@/lib/homepage-featured-shared";

const SOCIALS = [
  { key: "facebook", label: "Facebook" }, { key: "instagram", label: "Instagram" }, { key: "x", label: "X (Twitter)" },
  { key: "tiktok", label: "TikTok" }, { key: "youtube", label: "YouTube" }, { key: "linkedin", label: "LinkedIn" },
];

export const BUSINESS_STATUS_OPTIONS = [
  { value: "DRAFT", label: "Draft — not visible" },
  { value: "PENDING", label: "Pending review" },
  { value: "PUBLISHED", label: "Published" },
  { value: "SUSPENDED", label: "Suspended" },
  { value: "ARCHIVED", label: "Archived" },
];

const SPOTLIGHT_STATUS: Record<string, string> = { DRAFT: "Draft", PENDING: "Pending review", SCHEDULED: "Scheduled", PUBLISHED: "Published", UNPUBLISHED: "Unpublished" };

/** Read-only: the Spotlight badge is derived from linked, published Business Spotlight articles. */
function SpotlightPanel({ articles }: { articles: BusinessSpotlightArticle[] }) {
  const live = articles.some((a) => a.live);
  return (
    <div className="border-t border-slate-100 pt-3" data-testid="admin-spotlight-panel">
      <p className="text-sm font-medium text-slate-700">Business Spotlight {live ? <span className="badge-blue ml-1">Shown</span> : <span className="badge-gray ml-1">Not shown</span>}</p>
      <p className="help">Shown automatically when a published Spotlight article is linked to this business.</p>
      {articles.length > 0 && (
        <ul className="mt-2 space-y-1.5 text-sm">
          {articles.map((a) => (
            <li key={a.id} className="flex flex-wrap items-center gap-x-2">
              <Link href={`/admin/articles/${a.id}/`} className="font-medium text-brand-700 hover:underline">{a.title}</Link>
              <span className={a.live ? "badge-green" : "badge-gray"}>{a.live ? "Published" : a.status === "PUBLISHED" ? "Scheduled" : SPOTLIGHT_STATUS[a.status] ?? a.status}</span>
            </li>
          ))}
        </ul>
      )}
      {!live && (
        <p className="mt-2 text-sm text-slate-600">No published Spotlight story — <Link href="/admin/articles/new/" className="font-semibold text-brand-700 hover:underline">create one in Articles</Link> (type: Spotlight) and associate this business.</p>
      )}
    </div>
  );
}

/** "Homepage Featured Eligibility": each requirement for Featured Local Businesses, with the admin override. */
function HomepageCard({ mode, checks }: { mode: string; checks: EligibilityCheck[] | null }) {
  const eligible = mode !== "excluded" && !!checks && checks.every((c) => c.ok);
  return (
    <Card title="Homepage featuring" description="Only the homepage's Featured Local Businesses section. The listing stays in the directory, search, categories, communities and the Dining Guide either way.">
      <div className="space-y-3" data-testid="homepage-featuring">
        {checks && (
          <div>
            <p className="text-sm font-semibold">Homepage Featured Eligibility: <span className={eligible ? "text-emerald-700" : "text-slate-600"}>{mode === "excluded" ? "Excluded" : eligible ? "Eligible" : "Not eligible yet"}</span></p>
            <ul className="mt-1 space-y-0.5 text-xs">
              {checks.map((c) => <li key={c.key} className={c.ok ? "text-emerald-700" : "text-slate-500"}>{c.ok ? "✓" : "✗"} {c.label}</li>)}
            </ul>
          </div>
        )}
        <fieldset>
          <legend className="label">Homepage setting</legend>
          <div className="space-y-1.5">
            {HOMEPAGE_MODE_OPTIONS.map((o) => (
              <label key={o.value} className="flex items-start gap-2 text-sm">
                <input type="radio" name="homepageFeature" value={o.value} defaultChecked={mode === o.value} className="mt-1 h-4 w-4" />
                <span><span className="font-medium">{o.label}</span><span className="block text-xs text-slate-500">{o.help}</span></span>
              </label>
            ))}
          </div>
        </fieldset>
      </div>
    </Card>
  );
}

export function BusinessForm({ b, categories, selectedCategoryIds = [], spotlightArticles = [], initial, homepageChecks = null }: {
  b: (Business & { categoryIds?: string[] }) | null; categories: { id: string; name: string }[]; selectedCategoryIds?: string[];
  spotlightArticles?: BusinessSpotlightArticle[];
  /** New listing prefilled from a resident recommendation (Admin → Business recommendations). Starts as a draft. */
  initial?: { leadId: string; name: string; city: string | null; website: string | null };
  /** Current homepage eligibility checks (existing listings). */
  homepageChecks?: EligibilityCheck[] | null;
}) {
  const socials = (b?.socials ?? {}) as Record<string, string>;
  const imported = !!b?.wpId;
  return (
    <ActionForm action={saveBusiness} warnUnsaved className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
      {b && <input type="hidden" name="id" value={b.id} />}
      {!b && initial && <input type="hidden" name="fromLead" value={initial.leadId} />}
      <div className="min-w-0 space-y-6">
        <Card title="Basics">
          <div className="space-y-4">
            <TextField name="name" label="Business name" required defaultValue={b?.name ?? initial?.name} maxLength={200} />
            <FormGrid>
              <TextField name="slug" label="Slug" defaultValue={b?.slug} help={b ? `Public URL: /business/${b.slug}/` : "Leave blank to generate from the name."} pattern="[a-z0-9]+(-[a-z0-9]+)*" />
              <TextField name="tagline" label="Tagline" defaultValue={b?.tagline ?? ""} maxLength={200} placeholder="Family-owned bakery since 1952" />
            </FormGrid>
          </div>
        </Card>
        <Card title="Logo & cover">
          <div className="grid gap-4 sm:grid-cols-[180px_1fr]">
            <MediaField name="logoUrl" label="Logo" defaultValue={b?.logoUrl} aspect="aspect-square" />
            <AdminCoverField defaultValue={b?.coverUrl} focusX={b?.coverFocusX} focusY={b?.coverFocusY} />
          </div>
        </Card>
        <Card title="Description" description="Shown on the business page.">
          <ContentEditor name="description" modeName="descriptionMode" label="About" defaultValue={b?.description} defaultMode={imported ? "html" : "visual"} imported={imported} />
          <div className="mt-6">
            <ContentEditor name="story" modeName="storyMode" label="Our story (optional)" defaultValue={b?.story} defaultMode={imported && b?.story ? "html" : "visual"} imported={imported && !!b?.story} />
          </div>
        </Card>
        <Card title="Location & contact">
          <div className="space-y-4">
            <TextField name="address" label="Street address" defaultValue={b?.address ?? ""} maxLength={300} />
            <FormGrid>
              <CitySelect defaultValue={b?.city ?? initial?.city} />
              <TextField name="zip" label="ZIP" defaultValue={b?.zip ?? ""} inputMode="numeric" maxLength={10} />
              <TextField name="phone" label="Phone" type="tel" defaultValue={b?.phone ?? ""} maxLength={40} />
              <TextField name="website" label="Website" type="url" defaultValue={b?.website ?? initial?.website ?? ""} placeholder="https://" />
              <TextField name="email" label="Email" type="email" defaultValue={b?.email ?? ""} />
              <div className="sm:pt-7"><Checkbox name="emailPublic" label="Show email publicly" defaultChecked={b?.emailPublic} help="Otherwise it's only used for admin contact." /></div>
            </FormGrid>
          </div>
        </Card>
        <Card title="Social links">
          <FormGrid>
            {SOCIALS.map((s) => <TextField key={s.key} name={`social_${s.key}`} label={s.label} defaultValue={socials[s.key] ?? ""} placeholder="https://" />)}
          </FormGrid>
        </Card>
        <Card title="Hours">
          <HoursEditor name="hours" defaultValue={Array.isArray(b?.hours) ? (b!.hours as { day: string; open: string; close: string; closed: boolean }[]) : null} />
        </Card>
        <GoogleListingAdminCard b={b} />
        <Card title="SEO">
          <div className="space-y-4">
            <TextField name="seoTitle" label="SEO title" defaultValue={b?.seoTitle ?? ""} maxLength={200} placeholder="Defaults to the business name" />
            <TextArea name="seoDescription" label="Meta description" defaultValue={b?.seoDescription ?? ""} maxLength={400} rows={2} placeholder="Defaults to the tagline" />
          </div>
        </Card>
      </div>
      <aside className="min-w-0 space-y-6 lg:sticky lg:top-20 lg:self-start">
        <Card title="Visibility">
          <div className="space-y-2">
            <SelectField name="status" label="Status" defaultValue={b?.status ?? (initial ? "DRAFT" : "PUBLISHED")} options={BUSINESS_STATUS_OPTIONS} />
            <Checkbox name="isFeatured" label="Featured business" defaultChecked={b?.isFeatured} help="Listed first in the directory. Doesn't put it on the homepage; see Homepage featuring." />
          </div>
          <div className="mt-3"><SpotlightPanel articles={spotlightArticles} /></div>
          <div className="mt-4 flex flex-col gap-2 border-t border-slate-100 pt-4">
            <Submit pendingText="Saving…" className="btn-primary w-full">{b ? "Save changes" : "Create business"}</Submit>
            <div className="text-center"><DirtyIndicator /></div>
          </div>
        </Card>
        <HomepageCard mode={b?.homepageFeature ?? "auto"} checks={homepageChecks} />
        <Card title="Food truck" description="Food trucks get a schedule and appear on /food-trucks/. Not a Premium feature.">
          <div className="space-y-3">
            <Checkbox name="isFoodTruck" label="This listing is a food truck" defaultChecked={b?.isFoodTruck} help="Owners can then manage stops from their dashboard." />
            <TextField name="cuisine" label="Type of food" defaultValue={b?.cuisine ?? ""} maxLength={60} placeholder="BBQ, Tacos, Desserts…" />
            <TextField name="menuUrl" label="Menu link" type="url" defaultValue={b?.menuUrl ?? ""} placeholder="https://" />
            {b?.isFoodTruck && <a href={`/admin/food-trucks/${b.id}/`} className="text-sm font-semibold text-brand-700 hover:underline">Manage stops →</a>}
          </div>
        </Card>
        <Card title="Categories">
          {categories.length ? (
            <div className="max-h-72 space-y-0.5 overflow-y-auto">
              {categories.map((c) => (
                <label key={c.id} className="flex min-h-10 items-center gap-2.5 rounded px-1 text-sm hover:bg-slate-50">
                  <input type="checkbox" name="categories" value={c.id} defaultChecked={selectedCategoryIds.includes(c.id)} className="h-4 w-4 accent-brand-600" />
                  {c.name}
                </label>
              ))}
            </div>
          ) : <p className="text-sm text-slate-500">No categories yet.</p>}
        </Card>
      </aside>
    </ActionForm>
  );
}
