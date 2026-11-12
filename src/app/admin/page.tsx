import type { Metadata } from "next";
import AdminOverviewView from "./components/AdminOverviewView";
import { getAdminOverview } from "@/lib/admin-overview";
import { pageTitleFromKey } from "@/lib/page-metadata";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  return pageTitleFromKey("admin.overview.today");
}

export default async function AdminIndexPage() {
  const data = await getAdminOverview(new Date());
  return <AdminOverviewView data={data} />;
}
