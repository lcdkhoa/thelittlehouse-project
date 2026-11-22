import type { Metadata } from "next";
import { pageTitleFromKey } from "@/lib/page-metadata";

export async function generateMetadata(): Promise<Metadata> {
  return {
    ...(await pageTitleFromKey("auth.verifyConfirm.title")),
    referrer: "no-referrer",
  };
}

export default function VerifyEmailConfirmLayout({ children }: { children: React.ReactNode }) {
  return children;
}
