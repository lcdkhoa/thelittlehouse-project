import { redirect } from "next/navigation";

/** Notes moved to the My Learning area (D-145) — the old account tab was a
 *  non-functional placeholder. Keep the path alive for old bookmarks. */
export default function AccountNotesPage() {
  redirect("/my-learning/notes");
}
