import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { pageTitleFromKey } from "@/lib/page-metadata";
import MediaManager from "./MediaManager";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  return pageTitleFromKey("teach.media.title");
}

// /teach/multimedia — the teacher/admin asset library (D-198). Students never
// author, so they don't get here; the list API is owner-scoped besides.
export default async function TeachMultimediaPage() {
  const user = await getCurrentUser();
  if (!user || user.role === "student") notFound();
  return <MediaManager isAdmin={user.role === "admin"} />;
}
