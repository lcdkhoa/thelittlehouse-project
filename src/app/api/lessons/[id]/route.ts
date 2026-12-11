import type { NextRequest } from "next/server";
import { Prisma } from "@prisma/client";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { resolveLockWrite } from "@/lib/access-lock-write";
import { requireAuth, requirePermission } from "@/lib/auth";
import { getLessonContext, getLessonGate } from "@/lib/course-access";
import { requireWithinForTier } from "@/lib/entitlements";
import { FEATURES } from "@/configs/features";
import { DomainError } from "@/lib/domain-error";
import {
  parseDiscussionFields,
  parseFieldValues,
  removedFieldIdsWithAnswers,
} from "@/lib/discussion-fields";
import { assertSectionInModule } from "@/lib/section-belongs";
import { prisma } from "@/lib/prisma";
import { changedFields, isReorderOnly, recordCourseEdit } from "@/lib/course-edit-log";
import { lessonUpdateSchema } from "@/lib/validation";
import { serializeLockable } from "@/utils/get-course";
import { loadAssetTranscripts } from "@/lib/audio-transcript-server";
import { resolveTranscript } from "@/lib/audio-transcript";
import { deleteLessonContent } from "@/utils/lesson-content";
import { deleteBunnyVideo } from "@/utils/bunny-stream";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// ─── GET /api/lessons/[id] ────────────────────────────────────────────────────
// Lesson metadata (not the reading body — see /content). Drafts: owner/admin
// only. videoUrl/audioUrl are withheld when the module is locked for a non-owner.
export async function GET(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const user = await requireAuth(req);

    const gate = await getLessonGate(id, user);
    if (!gate) return jsonError(404, "Lesson not found");
    if (!gate.canView) return jsonError(404, "Lesson not found");

    const lesson = await prisma.lesson.findUnique({ where: { id } });
    if (!lesson) return jsonError(404, "Lesson not found");

    // An AUDIO lesson's transcript follows exactly the same lock rule as the audio
    // itself (D-251) — otherwise it becomes a way to read a locked lesson's content.
    const assetTranscripts = gate.lock.locked
      ? new Map<string, string>()
      : await loadAssetTranscripts([lesson.audioUrl]);

    return jsonOk({
      ...serializeLockable(lesson),
      videoUrl: gate.lock.locked ? null : lesson.videoUrl,
      bunnyVideoId: gate.lock.locked ? null : lesson.bunnyVideoId,
      audioUrl: gate.lock.locked ? null : lesson.audioUrl,
      audioTranscript: gate.lock.locked
        ? null
        : resolveTranscript(lesson.audioTranscript, assetTranscripts.get(lesson.audioUrl ?? "")),
    });
  } catch (error) {
    return handleApiError(error, "GET /api/lessons/[id]", req);
  }
}

// ─── PATCH /api/lessons/[id] ──────────────────────────────────────────────────
export async function PATCH(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const ctx = await getLessonContext(id);
    if (!ctx) return jsonError(404, "Lesson not found");

    const perm = await requirePermission(req, "update", "lesson", { courseId: ctx.courseId });
    const parsed = lessonUpdateSchema.parse(await req.json());
    const { password, availableFrom, availableUntil, discussionFields, ...data } = parsed;
    if (data.sectionId !== undefined) {
      await assertSectionInModule(data.sectionId, ctx.moduleId);
    }

    // Khoá truy cập (D-410): luật gác bật/gỡ xem access-lock-write.ts.
    const lockData = await resolveLockWrite(
      { password, availableFrom, availableUntil },
      {
        ownerTier: ctx.ownerTier,
        isAdmin: perm.user?.role === "admin",
        loadCurrent: () =>
          prisma.lesson.findUnique({
            where: { id },
            select: { availableFrom: true, availableUntil: true },
          }),
      },
    );

    // Trường tuỳ biến của bài THẢO LUẬN (spec 2026-11-23 §7): giáo viên khai báo
    // danh sách ô; chỉ bài DISCUSSION mới nhận, và không được xoá ô đã có câu trả lời.
    let fieldsData: { discussionFields?: Prisma.InputJsonValue | typeof Prisma.JsonNull } = {};
    if (discussionFields !== undefined) {
      const current = await prisma.lesson.findUnique({
        where: { id },
        select: { type: true, discussionFields: true },
      });
      const effectiveType = data.type ?? current?.type;
      if (effectiveType !== "DISCUSSION") {
        throw new DomainError("errors.discussionFields.wrongType", 400, "discussionFields");
      }
      const next = discussionFields ?? [];
      const answeredRows = await prisma.discussionMessage.findMany({
        where: { lessonId: id, parentId: null, fields: { not: Prisma.AnyNull } },
        select: { fields: true },
      });
      const answered = new Set<string>();
      for (const row of answeredRows) {
        for (const key of Object.keys(parseFieldValues(row.fields) ?? {})) answered.add(key);
      }
      const removed = removedFieldIdsWithAnswers(
        parseDiscussionFields(current?.discussionFields),
        next,
        answered,
      );
      if (removed.length > 0) {
        throw new DomainError("errors.discussionFields.answered", 409, "discussionFields");
      }
      fieldsData = {
        discussionFields:
          next.length > 0 ? (next as unknown as Prisma.InputJsonValue) : Prisma.JsonNull,
      };
    }

    // A required quiz forces completionEnforced=true (D-143): refuse to lower
    // it here while the quiz stays required, mirroring the quiz PUT clamp.
    if (data.completionEnforced === false) {
      const quiz = await prisma.quiz.findUnique({
        where: { lessonId: id },
        select: { required: true },
      });
      if (quiz?.required) {
        return jsonError(400, "Completion is enforced while the lesson's quiz is required");
      }
    }

    // Read the current Bunny video id so we can clean it up if this PATCH
    // replaces it with a new upload. Only touched when the body actually carries
    // `bunnyVideoId` — a title-only PATCH must never delete the video (D-193).
    //
    // A PATCH that switches the lesson *away* from VIDEO is never a replace
    // either: the upload stays on Bunny (and attached to the row) so switching
    // back restores it, and it stays listable in the reuse library (D-199).
    const leavingVideo = data.type !== undefined && data.type !== "VIDEO";
    const existing =
      data.bunnyVideoId !== undefined && !leavingVideo
        ? await prisma.lesson.findUnique({ where: { id }, select: { bunnyVideoId: true } })
        : null;

    if (data.type === "ASSIGNMENT") {
      const currentType = await prisma.lesson.findUnique({
        where: { id },
        select: { type: true },
      });
      if (currentType?.type !== "ASSIGNMENT") {
        const used = await prisma.lesson.count({
          where: { module: { courseId: ctx.courseId }, type: "ASSIGNMENT" },
        });
        await requireWithinForTier(ctx.ownerTier, FEATURES.MAX_ASSIGNMENTS_PER_COURSE, used, {
          isAdmin: perm.user?.role === "admin",
        });
      }
    }

    const reorder = isReorderOnly(parsed as Record<string, unknown>);
    const diffKeys =
      perm?.user && !reorder
        ? Object.keys(parsed).filter(
            (k) => k !== "password" && parsed[k as keyof typeof parsed] !== undefined,
          )
        : [];
    const existingForDiff =
      diffKeys.length > 0
        ? await prisma.lesson.findUnique({
            where: { id },
            select: Object.fromEntries(diffKeys.map((k) => [k, true])),
          })
        : null;

    const updated = await prisma.lesson.update({
      where: { id },
      data: { ...data, ...lockData, ...fieldsData },
    });

    // A lesson that becomes an ASSIGNMENT needs its config row, or the player
    // hides the submit form silently (D-255). Read the type off the updated row
    // rather than `data.type`, which is absent on a PATCH that doesn't touch the
    // type — this way an ASSIGNMENT lesson missing its row still gets one on any
    // edit, not only on the one that set the type. Never delete the row
    // when a lesson leaves ASSIGNMENT: switching back would lose the config (and
    // the row is what Submission cascades from).
    if (updated.type === "ASSIGNMENT") {
      await prisma.assignment.upsert({
        where: { lessonId: id },
        update: {},
        create: { lessonId: id },
      });
    }

    if (existing?.bunnyVideoId && existing.bunnyVideoId !== data.bunnyVideoId) {
      // A video can be reused across lessons (D-193 reuse); only clean it up
      // from Bunny when no other lesson still references it.
      const stillUsed = await prisma.lesson.count({
        where: { bunnyVideoId: existing.bunnyVideoId, id: { not: id } },
      });
      if (stillUsed === 0) {
        // Best-effort: a Bunny failure must not fail the lesson update.
        try {
          await deleteBunnyVideo(existing.bunnyVideoId);
        } catch (err) {
          console.error("[PATCH /api/lessons/[id]] Bunny cleanup (replace) failed:", err);
        }
      }
    }
    if (perm?.user) {
      if (reorder) {
        await recordCourseEdit({
          courseId: ctx.courseId,
          actor: { id: perm.user.id, impersonatedBy: perm.user.impersonatedBy },
          targetType: "COURSE",
          targetId: ctx.courseId,
          targetLabel: async () =>
            (
              await prisma.course.findUnique({
                where: { id: ctx.courseId },
                select: { title: true },
              })
            )?.title,
          action: "REORDER",
          fields: [],
        });
      } else {
        const nextForDiff: Record<string, unknown> = {
          ...(parsed as Record<string, unknown>),
          ...(Array.isArray(discussionFields) && discussionFields.length === 0
            ? { discussionFields: null }
            : {}),
        };
        const prevForDiff: Record<string, unknown> = {
          ...(existingForDiff ?? {}),
          ...(Array.isArray(existingForDiff?.discussionFields) &&
          existingForDiff.discussionFields.length === 0
            ? { discussionFields: null }
            : {}),
        };
        const fields = changedFields(prevForDiff, nextForDiff);
        if (password !== undefined && !fields.includes("password")) {
          fields.push("password");
        }
        if (fields.length > 0) {
          try {
            await recordCourseEdit({
              courseId: ctx.courseId,
              actor: { id: perm.user.id, impersonatedBy: perm.user.impersonatedBy },
              targetType: "LESSON",
              targetId: id,
              targetLabel: updated.title,
              action: "UPDATE",
              fields,
              lessonId: id,
            });
          } catch {
            /* best-effort */
          }
        }
      }
    }
    return jsonOk(serializeLockable(updated));
  } catch (error) {
    return handleApiError(error, "PATCH /api/lessons/[id]", req);
  }
}

// ─── DELETE /api/lessons/[id] ─────────────────────────────────────────────────
export async function DELETE(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const ctx = await getLessonContext(id);
    if (!ctx) return jsonError(404, "Lesson not found");

    const perm = await requirePermission(req, "delete", "lesson", { courseId: ctx.courseId });

    // Grab the Bunny video id before deleting the row so uploaded video isn't
    // orphaned (billable storage) once the lesson is gone (D-193).
    const lesson = await prisma.lesson.findUnique({
      where: { id },
      select: { bunnyVideoId: true, title: true },
    });
    await prisma.lesson.delete({ where: { id } });

    if (perm?.user) {
      try {
        await recordCourseEdit({
          courseId: ctx.courseId,
          actor: { id: perm.user.id, impersonatedBy: perm.user.impersonatedBy },
          targetType: "LESSON",
          targetId: id,
          targetLabel: lesson?.title ?? "",
          action: "DELETE",
        });
      } catch {
        /* best-effort */
      }
    }

    let fileDeleted = true;
    try {
      await deleteLessonContent(ctx.courseId, id);
    } catch (err) {
      fileDeleted = false;
      console.error("[DELETE /api/lessons/[id]] R2 delete failed:", err);
    }
    if (lesson?.bunnyVideoId) {
      // A video can be reused across lessons (D-193 reuse); only clean it up
      // from Bunny when no other lesson still references it.
      const stillUsed = await prisma.lesson.count({
        where: { bunnyVideoId: lesson.bunnyVideoId, id: { not: id } },
      });
      if (stillUsed === 0) {
        // Best-effort: a Bunny failure must not block deleting the lesson.
        try {
          await deleteBunnyVideo(lesson.bunnyVideoId);
        } catch (err) {
          console.error("[DELETE /api/lessons/[id]] Bunny cleanup failed:", err);
        }
      }
    }
    return jsonOk({ id, fileDeleted });
  } catch (error) {
    return handleApiError(error, "DELETE /api/lessons/[id]", req);
  }
}
