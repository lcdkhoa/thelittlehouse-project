import type { Metadata } from "next";
import { pageTitleFromKey } from "@/lib/page-metadata";

export async function generateMetadata(): Promise<Metadata> {
  return pageTitleFromKey("auth.reset.title");
}

export default function ResetPasswordLayout({ children }: { children: React.ReactNode }) {
  return children;
}
