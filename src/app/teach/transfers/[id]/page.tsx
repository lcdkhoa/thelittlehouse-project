import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { pageTitleFromLabel } from "@/lib/page-metadata";
import { prisma } from "@/lib/prisma";
import OwnerTransferAcceptView from "../../components/classroom/OwnerTransferAcceptView";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const user = await getCurrentUser();
  if (!user) return {};
  const row = await prisma.courseOwnerTransfer.findUnique({
    where: { id },
    select: { toUserId: true, course: { select: { title: true } } },
  });
  if (!row || row.toUserId !== user.id) return {};
  return pageTitleFromLabel(row.course.title);
}

/**
 * Transfer acceptance page (D-263). It cannot live under `/teach/courses/[id]`:
 * the invitee has no relation to the course yet, so that route's loader would
 * 404 them before the invite could be shown.
 */
export default async function OwnerTransferPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await getCurrentUser();
  if (!user) notFound();

  // Only the invitee sees this page. The detail API re-checks the same rule, so
  // this is a UX guard, not the security boundary.
  const row = await prisma.courseOwnerTransfer.findUnique({
    where: { id },
    select: { toUserId: true },
  });
  if (!row || row.toUserId !== user.id) notFound();

  return <OwnerTransferAcceptView transferId={id} />;
}
