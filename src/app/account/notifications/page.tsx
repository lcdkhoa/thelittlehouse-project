import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

/** The inbox moved to the top-level /notification route. Redirect old links. */
export default function LegacyNotificationsRedirect() {
  redirect("/notification");
}
