import { getNewsletterConfig } from "@/lib/newsletter/settings";
import { NewsletterSignup, signupAvailable } from "./newsletter-signup";
import type { SignupSource } from "@/lib/newsletter/copy";

/**
 * Resource-specific newsletter signup shown right above the footer (the footer's general signup is hidden on
 * these pages; see RESOURCE_SIGNUP_PATHS). Uses the regular signup (built-in or beehiiv).
 */
export async function ResourceNewsletter({ source, title, subtitle }: { source: Exclude<SignupSource, "admin_invite">; title: string; subtitle: string }) {
  if (!signupAvailable(await getNewsletterConfig())) return null;
  return (
    <section className="-mb-16 mt-16 bg-navy-950 text-white" aria-label="Newsletter" data-testid="resource-newsletter">
      <div className="container-page max-w-3xl py-10">
        <NewsletterSignup source={source} variant="compact" tone="dark" title={title} subtitle={subtitle} builtinTitle={title} builtinSubtitle={subtitle} />
      </div>
    </section>
  );
}
