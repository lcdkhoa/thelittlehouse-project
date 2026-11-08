import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Chuyển hướng cũ → mới (D-283, D-433). Màn chấm bài nay sống tại
 * `/teach/grading/[id]`. Trỏ thẳng vào route mới, giữ query params.
 */
export default async function LegacySubmissionsRedirect({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams?: Promise<{ submission?: string; student?: string }>;
}) {
  const { id } = await params;
  const sp = searchParams ? await searchParams : {};
  const lesson = await prisma.lesson.findUnique({
    where: { id },
    select: { id: true },
  });
  if (!lesson) notFound();

  const qs = new URLSearchParams();
  if (sp.submission) qs.set("submission", sp.submission);
  if (sp.student) qs.set("student", sp.student);
  const qStr = qs.toString();

  redirect(`/teach/grading/${lesson.id}${qStr ? `?${qStr}` : ""}`);
}
