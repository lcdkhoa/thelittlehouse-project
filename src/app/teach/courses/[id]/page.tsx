import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getCurrentUser, isCourseTeacher } from "@/lib/auth";
import { listClasses } from "@/lib/class-roster";
import { getCourseOwner } from "@/lib/course-access";
import { OwnerEntitlementProvider } from "@/contexts/OwnerEntitlementContext";
import { getCatalog } from "@/lib/entitlements";
import { buildSnapshot } from "@/lib/entitlements-core";
import { pageTitleFromLabel } from "@/lib/page-metadata";
import { prisma } from "@/lib/prisma";
import { getCourseDetailById } from "@/utils/get-course";
import { getCourseReadiness } from "@/utils/get-course-readiness";
import CourseEditor from "../../components/CourseEditor";
import InviteAcceptanceView from "../../components/classroom/InviteAcceptanceView";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const user = await getCurrentUser();
  const course = await getCourseDetailById(id, user);
  if (!course) return {};

  let allowed = user && (user.role === "admin" || (await isCourseTeacher(user.id, course.id)));
  if (!allowed && user) {
    const pendingInvite = await prisma.courseTeacher.findUnique({
      where: { courseId_userId: { courseId: course.id, userId: user.id } },
      select: { status: true },
    });
    if (pendingInvite?.status === "PENDING") {
      allowed = true;
    }
  }
  if (!allowed) return {};

  return pageTitleFromLabel(course.title);
}

export default async function CourseEditorPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await getCurrentUser();
  const course = await getCourseDetailById(id, user);
  if (!course) notFound();

  const isTeacher = user && (user.role === "admin" || (await isCourseTeacher(user.id, course.id)));

  let pendingInvite = null;
  if (!isTeacher && user) {
    const invite = await prisma.courseTeacher.findUnique({
      where: { courseId_userId: { courseId: course.id, userId: user.id } },
    });
    if (invite?.status === "PENDING") {
      pendingInvite = invite;
    }
  }

  if (!isTeacher && !pendingInvite) {
    notFound();
  }

  if (pendingInvite) {
    return <InviteAcceptanceView inviteId={pendingInvite.id} courseTitle={course.title} />;
  }

  const readiness = await getCourseReadiness(course);

  // Controlled subject vocabulary for the category picker (grouped). See D-96.
  const categoryRows = await prisma.category.findMany({
    orderBy: [{ group: "asc" }, { sortOrder: "asc" }],
    select: { id: true, slug: true, name: true, group: true, groupName: true },
  });
  // Widen Prisma's Json `name`/`groupName` to the LocalizedString shape the editor
  // expects (the seed guarantees the { en, vi } form).
  const categories = JSON.parse(JSON.stringify(categoryRows));

  // Module access-lock gating resolves on the course OWNER's tier, never the
  // acting author's (D-203/BUG#5): an ACCEPTED co-teacher authors under the
  // owner's plan, so the client padlock must mirror the server's
  // requireFeatureForTier(ownerTier, ...) in the module create/update routes.
  const owner = await getCourseOwner(course.id);
  const { catalog } = await getCatalog();
  const ownerSnapshot = buildSnapshot(catalog, {
    planKey: owner?.ownerTier ?? "free",
    isAdmin: false,
  });

  // Self-enrollment share token (D-233) is fetched here (owner/co-teacher-gated page)
  // rather than in the broad course-detail payload, so it never leaks to learners.
  const shareRow = await prisma.course.findUnique({
    where: { id: course.id },
    select: { shareToken: true },
  });

  const allClasses = await listClasses(course.id);
  const liveSessionClasses = allClasses
    .filter((c) => c.kind === "MANAGED")
    .map((c) => ({ id: c.id, title: c.title, status: c.status }));
  const activeClassCount = allClasses.filter(
    (c) => c.kind === "MANAGED" && c.status === "ACTIVE",
  ).length;

  return (
    <OwnerEntitlementProvider snapshot={ownerSnapshot}>
      <CourseEditor
        course={course}
        readiness={readiness}
        categories={categories}
        initialShareToken={shareRow?.shareToken ?? null}
        liveSessionClasses={liveSessionClasses}
        activeClassCount={activeClassCount}
      />
    </OwnerEntitlementProvider>
  );
}
