import type { Metadata } from "next";
import { Suspense } from "react";
import { pageTitleFromKey } from "@/lib/page-metadata";
import ErrorDetailView from "./ErrorDetailView";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ fp: string }> };

export async function generateMetadata(): Promise<Metadata> {
  return pageTitleFromKey("admin.health.errorDetail");
}

export default async function AdminErrorDetailPage({ params }: Params) {
  const { fp } = await params;

  return (
    <Suspense fallback={null}>
      <ErrorDetailView fp={fp} />
    </Suspense>
  );
}
