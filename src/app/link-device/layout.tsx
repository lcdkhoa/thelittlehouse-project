import type { Metadata } from "next";
import { pageTitleFromKey } from "@/lib/page-metadata";

export async function generateMetadata(): Promise<Metadata> {
  return pageTitleFromKey("auth.link.approveTitle");
}

export default function LinkDeviceLayout({ children }: { children: React.ReactNode }) {
  return children;
}
