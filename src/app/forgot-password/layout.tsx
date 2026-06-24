import type { Metadata } from "next";
import { pageTitleFromKey } from "@/lib/page-metadata";

export async function generateMetadata(): Promise<Metadata> {
  return pageTitleFromKey("auth.forgot.title");
}

export default function ForgotPasswordLayout({ children }: { children: React.ReactNode }) {
  return children;
}
