import { redirect } from "next/navigation";

/** Christmas Lights sponsors are managed in the central Sponsorships section. */
export default function LightsSponsorsRedirect() {
  redirect("/admin/sponsorships/resources/christmas-lights/");
}
