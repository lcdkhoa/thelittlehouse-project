import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

/** Certificates moved to the My Learning hub. Redirect old links / notification
 *  CTAs (e.g. the "certificate ready" notification) to the new location. */
export default function LegacyCertificatesRedirect() {
  redirect("/my-learning/certificates");
}
