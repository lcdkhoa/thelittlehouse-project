import type { Metadata } from "next";
import AuthGuard from "@/components/AuthGuard";
import { pageTitleFromKey } from "@/lib/page-metadata";
import AccountNav from "./components/AccountNav";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  return pageTitleFromKey("account.title");
}

/** Account pages require a signed-in user. Renders the area sub-nav above the
 *  page (mirrors the admin/teach console layout). */
export default function AccountLayout({ children }: { children: React.ReactNode }) {
  return (
    <AuthGuard>
      <AccountNav />
      {children}
    </AuthGuard>
  );
}
