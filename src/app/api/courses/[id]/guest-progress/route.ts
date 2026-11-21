import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { assertLearner, requireAuth } from "@/lib/auth";
import { loadUnlockedIds } from "@/lib/course-access";
import { isClaimableLesson, normalizeGuestProgress } from "@/lib/guest-progress-claim";
import { loadViewerOverrides } from "@/lib/class-schedule";
import { computeAccessLock, lessonLockTiers } from "@/lib/module-gating";
import { prisma } from "@/lib/prisma";
import { verifyShareToken } from "@/lib/share-access";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// ─── POST /api/courses/[id]/guest-progress ────────────────────────────────────
// Chuyển tiến độ đã học ở chế độ KHÁCH (localStorage) vào tài khoản vừa ghi danh
// (2026-08-16). D-233 ghi việc này là "follow-up idea, out of scope"; nay làm.
//
// Payload là LỜI KHAI của client, không phải sự thật. Năm chốt, thiếu một là lỗ:
//   1. requireAuth + assertLearner — vai `teacher` không có tiến độ để chuyển.
//   2. verifyShareToken — không có token hợp lệ thì không được ghi gì.
//   3. phải ĐÃ GHI DANH khoá này.
//   4. chỉ nhận bài THUỘC KHOÁ và KHÔNG bị khoá ở bất kỳ tầng nào (chương / nhóm /
//      bài — D-410) — nếu không, payload nắn tay đánh dấu hoàn thành cả bài chưa
//      tới hạn mở.
//   5. chỉ nhận bài "claimable" — QUIZ/ASSIGNMENT và VIDEO/AUDIO có checkpoint quiz
//      bắt buộc không bao giờ được chuyển, trừ khi giáo viên đã tắt ràng buộc.
//
// `update: {}` RỖNG có chủ ý: tiến độ đã có trên server KHÔNG BAO GIỜ bị lời khai
// từ localStorage ghi đè. Chuyển tiến độ là bù vào chỗ trống, không phải đồng bộ.
//
// CỐ Ý không tạo `QuizAttempt`: tiến độ khách không lưu bản đồ đáp án theo
// `questionKey`, nên dựng ra một attempt sẽ là dữ liệu bịa và làm hỏng màn xem
// lại bài quiz (D-220). Điểm số cũng bị bỏ qua có chủ ý (H2/D-464, bản tạm thời):
// chỉ trình chấm bài mới được ghi `LessonProgress.score`.
export async function POST(req: NextRequest, { params }: Params) {
  try {
    const { id: courseId } = await params;
    const user = await requireAuth(req);
    assertLearner(user);

    const body = (await req.json().catch(() => ({}))) as { token?: string };
    if (!(await verifyShareToken(courseId, body.token))) {
      return jsonError(403, "Invalid share token");
    }

    const enrollment = await prisma.enrollment.findUnique({
      where: { userId_courseId: { userId: user.id, courseId } },
      select: { id: true },
    });
    if (!enrollment) return jsonError(403, "Not enrolled in this course");

    // Khoá hiệu lực 3 tầng chương → nhóm → bài (D-410); id đã mở gộp cả ba bảng.
    const lockCols = { passwordHash: true, availableFrom: true, availableUntil: true } as const;
    const [course, unlockedIds, overrides] = await Promise.all([
      prisma.course.findUnique({
        where: { id: courseId },
        select: {
          modules: {
            select: {
              id: true,
              ...lockCols,
              sections: { select: { id: true, ...lockCols } },
              lessons: {
                select: {
                  id: true,
                  sectionId: true,
                  type: true,
                  completionRule: true,
                  completionEnforced: true,
                  quiz: { select: { required: true } },
                  ...lockCols,
                },
              },
            },
          },
        },
      }),
      loadUnlockedIds(user.id, courseId),
      loadViewerOverrides(user.id, courseId, { isStaff: false }),
    ]);
    if (!course) return jsonError(404, "Course not found");

    const now = new Date();
    const allowed = new Set<string>();
    // Hai luật, thiếu một là lỗ:
    //   1. bài phải đang MỞ (mọi tầng chương / nhóm / bài — D-410);
    //   2. bài phải "claimable": không phải QUIZ/ASSIGNMENT, không phải VIDEO/AUDIO
    //      có checkpoint quiz bắt buộc — trừ khi giáo viên đã tắt ràng buộc.
    // Tiến độ khách chỉ là lời khai; bài cần bằng chứng chấm điểm thì không nhận.
    for (const m of course.modules) {
      const sectionById = new Map(m.sections.map((sec) => [sec.id, sec]));
      for (const l of m.lessons) {
        const lock = computeAccessLock({
          tiers: lessonLockTiers(
            {
              module: m,
              section: l.sectionId ? (sectionById.get(l.sectionId) ?? null) : null,
              lesson: l,
            },
            overrides,
          ),
          unlockedIds,
          // CỐ Ý false: đây là người HỌC, không phải nhân sự. Truyền true ở đây là
          // mở toang mọi khoá cho một payload nắn tay.
          isOwnerOrAdmin: false,
          now,
        });
        if (
          !lock.locked &&
          isClaimableLesson({
            type: l.type,
            completionRule: l.completionRule,
            completionEnforced: l.completionEnforced,
            quizRequired: l.quiz?.required === true,
          })
        ) {
          allowed.add(l.id);
        }
      }
    }

    const entries = normalizeGuestProgress(body, allowed);
    if (entries.length === 0) return jsonOk({ migrated: 0 });

    // MỘT câu lệnh, không phải vòng lặp `upsert` — trần payload là 500 bài, và
    // 500 lượt đi-về DB tuần tự trong một request là chỗ chết vì timeout.
    //
    // `skipDuplicates` chính LÀ luật "không đè lên tiến độ đã có": ràng buộc
    // `@@unique([userId, lessonId])` chặn mọi dòng đã tồn tại, nên bản ghi server
    // luôn thắng lời khai từ localStorage. Và `count` trả về là số dòng THẬT SỰ
    // ghi mới — trung thực hơn `entries.length`.
    //
    // Không ghi `score`: cột mặc định null, và điểm từ client không phải bằng chứng.
    const { count } = await prisma.lessonProgress.createMany({
      data: entries.map((e) => ({
        userId: user.id,
        lessonId: e.lessonId,
        status: "COMPLETED" as const,
        completedAt: now,
      })),
      skipDuplicates: true,
    });

    return jsonOk({ migrated: count });
  } catch (error) {
    return handleApiError(error, "POST /api/courses/[id]/guest-progress", req);
  }
}
