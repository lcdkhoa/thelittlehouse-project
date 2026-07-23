import type { Metadata } from "next";
import PageContainer from "@/components/PageContainer";
import PageHeader from "@/components/PageHeader";
import { getT } from "@/i18n/server";
import { getCurrentUser } from "@/lib/auth";
import { pageTitleFromKey } from "@/lib/page-metadata";
import { getTenantDb } from "@/lib/tenant/db";
import { runRequestTenant } from "@/lib/tenant/with-tenant";
import MyNotesList, { type MyNoteDto } from "./MyNotesList";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function generateMetadata$inner(): Promise<Metadata> {
  return pageTitleFromKey("myLearning.tabs.notes");
}

/** My Learning → Notes: every note/highlight the learner took, across all
 *  courses, grouped by course (D-145). Server-fetched like the other
 *  My Learning sub-routes; edits/deletes go through /api/notes/[id]. */
async function MyLearningNotesPage$inner() {
  const t = await getT();
  const user = await getCurrentUser();

  const notes = user
    ? await getTenantDb().lessonNote.findMany({
        // DRAFT is owner/admin-only (canViewCourse) — a course drafted after the
        // note was taken must not keep surfacing it here.
        where: {
          userId: user.id,
          course:
            user.role === "admin"
              ? {}
              : { OR: [{ visibility: { not: "DRAFT" } }, { ownerId: user.id }] },
        },
        orderBy: { createdAt: "desc" },
        include: {
          course: {
            select: {
              id: true,
              slug: true,
              title: true,
              coverImage: true,
              coverPosition: true,
            },
          },
          lesson: { select: { id: true, title: true, type: true } },
        },
      })
    : [];

  const serialized: MyNoteDto[] = notes.map((n) => ({
    id: n.id,
    lessonId: n.lessonId,
    courseId: n.courseId,
    body: n.body,
    anchor: (n.anchor as MyNoteDto["anchor"]) ?? null,
    color: (n.color as MyNoteDto["color"]) ?? null,
    timestampSec: n.timestampSec,
    createdAt: n.createdAt.toISOString(),
    updatedAt: n.updatedAt.toISOString(),
    course: n.course,
    lesson: n.lesson,
  }));

  return (
    <PageContainer tier="wide">
      <PageHeader title={t("myLearning.tabs.notes")} subtitle={t("myLearning.notesSubtitle")} />
      <MyNotesList initialNotes={serialized} />
    </PageContainer>
  );
}

export async function generateMetadata(...args: Parameters<typeof generateMetadata$inner>) {
  return runRequestTenant(() => generateMetadata$inner(...args));
}

export default async function MyLearningNotesPage(
  ...args: Parameters<typeof MyLearningNotesPage$inner>
) {
  return runRequestTenant(() => MyLearningNotesPage$inner(...args));
}
