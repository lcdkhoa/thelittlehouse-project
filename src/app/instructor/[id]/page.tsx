import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { pageTitleFromLabel } from "@/lib/page-metadata";
import { getInstructorProfile } from "@/utils/get-instructor";
import InstructorProfileClient from "../components/InstructorProfileClient";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Public instructor profile (D-147): name + avatar + bio + the instructor's
 * courses the viewer may see. Public path (middleware allowlist); email is
 * never selected, let alone rendered.
 */

type PageProps = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { id } = await params;
  const profile = await getInstructorProfile(id, await getCurrentUser());
  if (!profile) return {};
  return pageTitleFromLabel(profile.name);
}

export default async function InstructorPage({ params }: PageProps) {
  const { id } = await params;
  const viewer = await getCurrentUser();
  const profile = await getInstructorProfile(id, viewer);
  if (!profile) notFound();

  return <InstructorProfileClient profile={JSON.parse(JSON.stringify(profile))} />;
}
