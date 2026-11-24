import "server-only";
import { assertSeatsAvailable, withSerializableRetry } from "@/lib/class-seats";
import { getOrCreateOpenClass } from "@/lib/class-service";
import { DomainError } from "@/lib/domain-error";
import { prisma } from "@/lib/prisma";
import { effectiveTier } from "@/lib/subscription-core";

/**
 * Vòng đời lớp: tạo / sửa / kết thúc / xoá. Không biết gì về HTTP hay phân quyền —
 * route gác quyền rồi mới gọi vào đây.
 *
 * Ba luật bất biến của lớp OPEN: **không bao giờ** đổi tên, kết thúc, hay xoá. Nó là
 * nơi ghi danh tự do rơi vào và là nơi học viên được chuyển về khi lớp kết thúc —
 * mất nó là mất quyền xem lại của cả lớp.
 */

interface ClassRow {
  id: string;
  kind: string;
  status: string;
  courseId: string;
}

const CLASS_GUARD_SELECT = { id: true, kind: true, status: true, courseId: true } as const;

async function loadClass(classId: string): Promise<ClassRow> {
  const row = (await prisma.class.findUnique({
    where: { id: classId },
    select: CLASS_GUARD_SELECT,
  })) as ClassRow | null;
  if (!row) throw new DomainError("CLASS_NOT_FOUND", 404);
  return row;
}

function assertManaged(row: ClassRow): void {
  if (row.kind === "OPEN") throw new DomainError("CLASS_OPEN_IMMUTABLE", 403);
}

/**
 * Tạo lớp MANAGED. **Tối đa 1 lớp MANAGED đang ACTIVE mỗi khóa** ở pha 2.
 *
 * Chỉ đếm `ACTIVE`: nếu tính cả `ENDED` thì kỳ hai không mở được lớp nào, mà đó
 * chính là bài toán epic này đi giải. Pha 3 gỡ giới hạn này **cùng lúc** với lịch
 * tương đối — hai lớp song song mà hạn nộp vẫn tuyệt đối thì lớp tối bị từ chối bài
 * theo hạn của lớp sáng.
 *
 * Đếm + tạo trong một transaction `Serializable`: "đếm rồi tạo" ngoài transaction là
 * đua kinh điển, và ở đây tác nhân gây đua rất tầm thường — giáo viên **bấm hai
 * lần** vào nút Tạo lớp. Không có ràng buộc unique nào ở mức DB diễn tả được "đúng
 * một lớp MANAGED ACTIVE mỗi khóa" (partial unique index thì Prisma không khai
 * được), nên transaction là hàng rào duy nhất.
 */
export async function createManagedClass(input: {
  courseId: string;
  title: string;
  note?: string | null;
  startsAt?: Date | null;
  endsAt?: Date | null;
  anchor?: "CLASS_START" | "ENROLLMENT";
  createdById: string;
}): Promise<{ id: string }> {
  // P3-1: no cap on ACTIVE MANAGED classes per course; a teacher may run many rosters.
  return prisma.class.create({
    data: {
      courseId: input.courseId,
      kind: "MANAGED",
      status: "ACTIVE",
      title: input.title,
      note: input.note ?? null,
      startsAt: input.startsAt ?? null,
      endsAt: input.endsAt ?? null,
      // Omit to let Prisma use the column default; do not write null.
      ...(input.anchor ? { anchor: input.anchor } : {}),
      createdById: input.createdById,
    },
    select: { id: true },
  });
}

/**
 * Sửa thông tin lớp. **Không** đổi `status` qua đây — kết thúc lớp là `endClass`, vì
 * nó kéo theo chuyển ghi danh + đóng lịch sử, không phải một phép gán cột.
 *
 * Lớp đã `ENDED` **vẫn sửa được**: đổi tên hồ sơ kỳ cũ ("Kỳ 1 - 2025") là việc hợp
 * lệ và không ảnh hưởng gì tới dữ liệu học tập.
 */
export async function updateClass(
  classId: string,
  patch: {
    title?: string;
    note?: string | null;
    startsAt?: Date | null;
    endsAt?: Date | null;
    anchor?: "CLASS_START" | "ENROLLMENT";
  },
): Promise<void> {
  const row = await loadClass(classId);
  assertManaged(row);
  if (Object.keys(patch).length === 0) return;
  await prisma.class.update({ where: { id: classId }, data: patch });
}

/**
 * Kết thúc lớp (§5.6). Ghế trả về **ngay** vì công thức chỉ đếm `status=ACTIVE`.
 *
 *   mode="review" (mặc định) → chuyển ghi danh sang lớp OPEN: học viên VẪN xem lại
 *                              được bài, mất chấm bài / roster / thông báo lớp
 *   mode="remove"            → xoá ghi danh (giữ LessonProgress/Submission, giống
 *                              `DELETE /enroll` đang làm)
 *
 * `ClassMembership.leftAt` được đóng ở **cả hai** mode: sổ điểm của lớp ENDED phải
 * còn đầy đủ (§3.3) — đó là hồ sơ kỳ vừa dạy, không phải dữ liệu tạm.
 *
 * Toàn bộ là cập nhật **theo lô**: lớp có thể 200 người, lặp từng người là 400
 * round-trip nằm trong một transaction.
 *
 * **Chống đua bằng claim, không bằng đọc-rồi-ghi.** Phép đọc đầu chỉ để trả lỗi sớm
 * và đúng loại (403 cho lớp OPEN, 404 cho lớp không có); còn thứ THẬT SỰ quyết định
 * ai được kết thúc là `updateMany({ where: { id, status: "ACTIVE" } })` — hàng nào
 * đổi được 1 dòng thì hàng đó thắng, hàng trượt nhận 409 và không gây side-effect.
 * Đây là đúng khuôn `claimActiveStudentWarning` (`usage-metering.ts:209`) đã dùng.
 *
 * `getOrCreateOpenClass` **tự mở transaction riêng** ⇒ phải gọi TRƯỚC `$transaction`,
 * đúng như `enroll/route.ts:53` đã phải làm. Lồng transaction vào nhau không chạy.
 */
export async function endClass(
  classId: string,
  mode: "review" | "remove",
): Promise<{ released: number }> {
  const row = await loadClass(classId);
  assertManaged(row);
  if (row.status === "ENDED") throw new DomainError("CLASS_ALREADY_ENDED", 409);

  const openClassId = mode === "review" ? await getOrCreateOpenClass(row.courseId) : null;

  return prisma.$transaction(async (tx) => {
    const claimed = await tx.class.updateMany({
      where: { id: classId, status: "ACTIVE" },
      data: { status: "ENDED" },
    });
    // Một lượt gọi song song đã kết thúc lớp này trước ta.
    if (claimed.count === 0) throw new DomainError("CLASS_ALREADY_ENDED", 409);

    const now = new Date();
    const moved =
      mode === "review"
        ? await tx.enrollment.updateMany({
            where: { classId },
            data: { classId: openClassId as string },
          })
        : await tx.enrollment.deleteMany({ where: { classId } });

    await tx.classMembership.updateMany({
      where: { classId, leftAt: null },
      data: { leftAt: now },
    });

    return { released: moved.count };
  });
}

/**
 * Xoá lớp. Chỉ được xoá khi **chưa có `ClassMembership` nào** — lịch sử tham gia là
 * dữ liệu tính tiền, xoá lớp không được phép xoá nó (nếu cho, "xoá lớp cũ" thành
 * đường lách bộ đếm lượt cộng dồn). Lớp đã có người thì chỉ ENDED được.
 *
 * Vẫn cho xoá lớp vừa tạo sai tên (chưa ai vào) — đó là lý do nút này tồn tại.
 * FK cascade dọn `ClassInvite` kèm theo.
 *
 * Hàng rào thứ hai ở mức DB: `Enrollment.class` là quan hệ **bắt buộc và không khai
 * `onDelete`**, nên Prisma mặc định `Restrict` — DB tự từ chối xoá một lớp còn ghi
 * danh, kể cả khi phép kiểm lịch sử ở trên bị lách bằng cách nào đó.
 */
export async function deleteClass(classId: string): Promise<void> {
  const row = await loadClass(classId);
  assertManaged(row);
  const history = await prisma.classMembership.count({ where: { classId } });
  if (history > 0) throw new DomainError("CLASS_HAS_HISTORY", 409);
  await prisma.class.delete({ where: { id: classId } });
}

export interface AdmitResult {
  /** Được nhận vào lớp lần này — mỗi người tiêu một ghế. */
  admitted: string[];
  /** Đã ở trong lớp rồi: bỏ qua, không tiêu ghế, không ghi membership trùng (S2). */
  skipped: string[];
  /**
   * Learners who sit in another ACTIVE MANAGED class of this course and were left where
   * they are because the caller did not pass `allowTransfer` (P3-8).
   */
  inOtherClass: { userId: string; classId: string; classTitle: string | null }[];
}

const EMPTY_ADMIT: AdmitResult = { admitted: [], skipped: [], inOtherClass: [] };

const CLASS_ADMIT_SELECT = {
  id: true,
  kind: true,
  status: true,
  courseId: true,
  course: {
    select: {
      ownerId: true,
      owner: {
        select: {
          tier: true,
          tierExpiresAt: true,
          bonusSeats: true,
          bonusSeatsExpiresAt: true,
        },
      },
    },
  },
} as const;

interface ClassAdmitRow {
  id: string;
  kind: string;
  status: string;
  courseId: string;
  course: {
    ownerId: string | null;
    owner: {
      tier: string | null;
      tierExpiresAt: Date | null;
      bonusSeats: number;
      bonusSeatsExpiresAt: Date | null;
    } | null;
  };
}

/**
 * Nhận học viên vào lớp MANAGED — một trong hai chỗ **TIÊU GHẾ** (§5.1).
 *
 * **Cả lô ăn hoặc cả lô bỏ.** Kiểm trần đúng một lần với `adding` = số người thật sự
 * thêm mới (đã trừ người đã ở trong lớp), rồi ghi trong cùng transaction
 * `Serializable`. Thiếu ghế ⇒ ném ⇒ rollback, không nhận ai: nhận nửa lô rồi báo lỗi
 * là trạng thái không ai giải thích được cho giáo viên.
 *
 * `classJoinedAt = now` cho MỌI người được nhận. Pha 3 chọn lịch theo lớp bằng
 * ghi đè ngày cụ thể (P3-2), không tính lịch nào từ `classJoinedAt`, nên chuyển
 * lớp đặt lại mốc này không đổi hành vi nào.
 *
 * P3-8: learners in another ACTIVE MANAGED class are NOT moved unless
 * `allowTransfer` is true — the e-mail box must never pull a learner out of a
 * colleague's class silently. A move takes a seat in the target class but no new
 * account seat.
 *
 * Lớp OPEN không dùng `classJoinedAt` (nhánh 1 của resolver lịch, không khoá gì) nên
 * chuyển qua/về lớp OPEN không cần chạm mốc.
 *
 * **Không kiểm role ở đây** — đó là việc của route `POST …/members` (S7 / F1):
 * cả nhánh `emails` lẫn `userIds` phải lọc `teacher` và chỉ chuyển vào đây những
 * `userIds` đã có `Enrollment` trên khóa (panel "Học tự do"). Lib này giả định
 * caller đã lọc; đừng gọi trực tiếp với id chưa kiểm.
 */
export async function admitToClass(input: {
  classId: string;
  userIds: string[];
  actorId: string;
  allowTransfer?: boolean;
}): Promise<AdmitResult> {
  const unique = [...new Set(input.userIds)];

  // Validate class BEFORE the empty early-return: route may call with [] when
  // the batch is invite-only / teacher-reject-only, and must still refuse
  // ENDED / OPEN (otherwise ClassInvite rows get created on a dead class).
  const row = (await prisma.class.findUnique({
    where: { id: input.classId },
    select: CLASS_ADMIT_SELECT,
  })) as ClassAdmitRow | null;
  if (!row) throw new DomainError("CLASS_NOT_FOUND", 404);
  if (row.kind === "OPEN") throw new DomainError("CLASS_OPEN_IMMUTABLE", 403);
  if (row.status === "ENDED") throw new DomainError("CLASS_ALREADY_ENDED", 409);

  if (unique.length === 0) return EMPTY_ADMIT;

  const now = new Date();
  const ownerTier = effectiveTier(row.course.owner?.tier, row.course.owner?.tierExpiresAt, now);

  return withSerializableRetry(() =>
    prisma.$transaction(
      async (tx) => {
        const existing = (await tx.enrollment.findMany({
          where: { courseId: row.courseId, userId: { in: unique } },
          select: {
            id: true,
            userId: true,
            classId: true,
            class: { select: { kind: true, status: true, title: true } },
          },
        })) as {
          id: string;
          userId: string;
          classId: string;
          class: { kind: string; status: string; title: string | null } | null;
        }[];

        const byUser = new Map(existing.map((e) => [e.userId, e]));
        const inOtherActiveClass = (e: (typeof existing)[number]) =>
          e.classId !== input.classId && e.class?.kind === "MANAGED" && e.class.status === "ACTIVE";

        const inOtherClass = input.allowTransfer
          ? []
          : existing.filter(inOtherActiveClass).map((e) => ({
              userId: e.userId,
              classId: e.classId,
              classTitle: e.class?.title ?? null,
            }));
        const blocked = new Set(inOtherClass.map((r) => r.userId));
        const candidates = unique.filter((u) => !blocked.has(u));

        const skipped = candidates.filter((u) => byUser.get(u)?.classId === input.classId);
        const toMove = candidates.filter(
          (u) => byUser.has(u) && byUser.get(u)!.classId !== input.classId,
        );
        const toCreate = candidates.filter((u) => !byUser.has(u));
        const adding = toMove.length + toCreate.length;
        const movingWithSeat = toMove.filter((u) => inOtherActiveClass(byUser.get(u)!)).length;

        // Trần LUÔN giải trên tier CHỦ KHÓA (S8) — admin bấm cũng không vượt được.
        // Đếm bằng client transaction (`tx`) để phép đếm và phép ghi cùng một snapshot.
        await assertSeatsAvailable({
          ownerId: row.course.ownerId,
          ownerTier,
          bonusSeats: row.course.owner?.bonusSeats ?? 0,
          bonusExpiresAt: row.course.owner?.bonusSeatsExpiresAt ?? null,
          classId: input.classId,
          adding,
          addingToAccount: adding - movingWithSeat,
          asStudent: false,
          db: tx,
          now,
        });

        if (adding === 0) return { ...EMPTY_ADMIT, skipped, inOtherClass };

        if (toMove.length > 0) {
          await tx.enrollment.updateMany({
            where: { userId: { in: toMove }, courseId: row.courseId },
            data: { classId: input.classId, classJoinedAt: now },
          });
        }
        if (toCreate.length > 0) {
          await tx.enrollment.createMany({
            data: toCreate.map((userId) => ({
              userId,
              courseId: row.courseId,
              classId: input.classId,
              classJoinedAt: now,
            })),
          });
        }

        const admitted = [...toMove, ...toCreate];

        // Đóng lịch sử ở lớp CŨ trước khi mở hàng mới, để một em không bao giờ có
        // hai membership đang mở cùng lúc trong một khóa.
        await tx.classMembership.updateMany({
          where: {
            courseId: row.courseId,
            userId: { in: admitted },
            classId: { not: input.classId },
            leftAt: null,
          },
          data: { leftAt: now },
        });

        await tx.classMembership.createMany({
          data: admitted.map((userId) => ({
            classId: input.classId,
            courseId: row.courseId,
            // Snapshot chủ khóa lúc tham gia; null khi khóa mồ côi.
            ownerId: row.course.ownerId,
            userId,
          })),
        });

        return { admitted, skipped, inOtherClass };
      },
      { isolationLevel: "Serializable" },
    ),
  );
}

/**
 * Gỡ một học viên khỏi lớp — **khác hẳn "hủy ghi danh"**:
 *   gỡ khỏi lớp   → về lớp OPEN, VẪN xem lại được bài, ghế trả về
 *   hủy ghi danh  → xoá `Enrollment`, MẤT quyền xem (`DELETE /api/courses/[id]/enroll`)
 * UI phải nói rõ hai thứ này, nếu không giáo viên bấm sai và đá học viên khỏi khóa.
 *
 * **KHÔNG thu hồi chứng chỉ đã cấp** (§13.8 luật 7) — chỉ đường CẤP MỚI mới bị gác.
 * Và không chạm `classJoinedAt`: lớp OPEN không dùng mốc đó.
 */
export async function removeFromClass(input: {
  classId: string;
  userId: string;
}): Promise<{ removed: boolean }> {
  const row = await loadClass(input.classId);
  assertManaged(row);

  // Phải giải TRƯỚC transaction: getOrCreateOpenClass tự mở transaction riêng.
  // Early no-op: don't create/touch OPEN class when the learner isn't in this class.
  const exists = await prisma.enrollment.findFirst({
    where: { userId: input.userId, courseId: row.courseId, classId: input.classId },
    select: { id: true },
  });
  if (!exists) return { removed: false };

  const openClassId = await getOrCreateOpenClass(row.courseId);

  return prisma.$transaction(async (tx) => {
    const enrollment = await tx.enrollment.findFirst({
      where: { userId: input.userId, courseId: row.courseId, classId: input.classId },
      select: { id: true },
    });
    if (!enrollment) return { removed: false };

    await tx.enrollment.update({
      where: { id: enrollment.id },
      data: { classId: openClassId },
    });
    await tx.classMembership.updateMany({
      where: { classId: input.classId, userId: input.userId, leftAt: null },
      data: { leftAt: new Date() },
    });
    return { removed: true };
  });
}

/**
 * "Đặt lại tiến độ" (Đ11) — phạm vi phải NÓI RÕ, nếu không sẽ có nhánh xử lý mâu
 * thuẫn. Xoá **đúng** những thứ này, trong phạm vi khóa đó:
 *
 *   ✅ `LessonProgress`  ✅ `QuizAttempt`  ✅ `ModuleUnlock` / `SectionUnlock` / `LessonUnlock`
 *      (mở khoá mật khẩu ở cả ba tầng — D-410)  ✅ `Enrollment.completedAt` → null
 *   ✅ `VideoWatch` / `CheckpointFirstAnswer` (lượt xem video + lần trả lời đầu ở câu chèn — D-468)
 *   ✅ `LessonActivity` (thời gian trong bài, số lần vào)
 *   ❌ `Submission` (bài đã nộp + điểm giáo viên đã chấm là HỒ SƠ, không phải tiến độ)
 *   ❌ `LessonNote` (ghi chú/highlight của học viên)
 *   ❌ `Certificate` (đã cấp thì không thu hồi)
 *   ❌ `Enrollment` (đặt lại tiến độ ≠ hủy ghi danh)
 *   ❌ `classId` / `classJoinedAt` (đặt lại tiến độ ≠ chuyển lớp — hai công tắc độc lập)
 *
 * **Phải** xoá `QuizAttempt` vì `Quiz.maxAttempts` (D-226) đếm theo số lần đã làm —
 * giữ lại thì học viên học lại kỳ sau không làm được bài kiểm tra nào.
 *
 * Tách RIÊNG khỏi "đặt lại mốc lịch": học viên xin chuyển lớp giữa kỳ không được vì
 * thế mà mất tiến độ.
 *
 * Route gọi hàm này **phải** ghi `AdminAuditLog` (`resource="class"`,
 * `action="class.progress.reset"`) — nó phá dữ liệu học tập.
 */
export async function resetLearnerProgress(input: { courseId: string; userId: string }): Promise<{
  progress: number;
  attempts: number;
  unlocks: number;
  videoWatches: number;
  activities: number;
}> {
  return prisma.$transaction(async (tx) => {
    const progress = await tx.lessonProgress.deleteMany({
      where: { userId: input.userId, lesson: { module: { courseId: input.courseId } } },
    });
    const attempts = await tx.quizAttempt.deleteMany({
      where: { userId: input.userId, lesson: { module: { courseId: input.courseId } } },
    });
    const unlocks = await tx.moduleUnlock.deleteMany({
      where: { userId: input.userId, module: { courseId: input.courseId } },
    });
    const sectionUnlocks = await tx.sectionUnlock.deleteMany({
      where: { userId: input.userId, section: { module: { courseId: input.courseId } } },
    });
    const lessonUnlocks = await tx.lessonUnlock.deleteMany({
      where: { userId: input.userId, lesson: { module: { courseId: input.courseId } } },
    });
    const videoWatches = await tx.videoWatch.deleteMany({
      where: { userId: input.userId, lesson: { module: { courseId: input.courseId } } },
    });
    const checkpointFirstAnswers = await tx.checkpointFirstAnswer.deleteMany({
      where: { userId: input.userId, lesson: { module: { courseId: input.courseId } } },
    });
    const activities = await tx.lessonActivity.deleteMany({
      where: { userId: input.userId, lesson: { module: { courseId: input.courseId } } },
    });
    await tx.enrollment.updateMany({
      where: { userId: input.userId, courseId: input.courseId },
      data: { completedAt: null },
    });
    return {
      progress: progress.count,
      attempts: attempts.count,
      // Tổng ba bảng unlock (chương + nhóm + bài).
      unlocks: unlocks.count + sectionUnlocks.count + lessonUnlocks.count,
      // Tổng hai bảng xem video (lượt xem + câu chèn — D-468).
      videoWatches: videoWatches.count + checkpointFirstAnswers.count,
      // Thời gian trong bài + số lần vào (spec 2026-11-24 §6.6).
      activities: activities.count,
    };
  });
}
