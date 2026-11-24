import "server-only";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  copySubmissionObject,
  submissionContentKey,
  submissionVersionKey,
} from "@/utils/submission-content";

/**
 * Lịch sử nộp bài (spec 2026-11-24 §6.3): mỗi lần nộp sinh một
 * `SubmissionVersion` + một object R2 BẤT BIẾN, nên không bản nào bị ghi đè.
 * `Submission` vẫn là "bản hiện hành" cho player / chấm bài / gradebook.
 */

type Tx = Prisma.TransactionClient;

export type GradeSnapshot = {
  grade: number | null;
  rubricScores: Prisma.InputJsonValue | typeof Prisma.JsonNull;
  feedback: string | null;
  gradedAt: Date | null;
  gradedById: string | null;
};

/** `null` phải ghi là JsonNull — DbNull sẽ xoá giá trị thay vì "không có". */
function jsonOrNull(
  value: Prisma.JsonValue | null,
): Prisma.InputJsonValue | typeof Prisma.JsonNull {
  return value == null ? Prisma.JsonNull : (value as Prisma.InputJsonValue);
}

/**
 * Trước khi khoá legacy bị ghi đè: bảo đảm nội dung HIỆN TẠI đã nằm ở một khoá
 * bất biến. Chạy NGOÀI transaction chính (idempotent — hỏng về sau vẫn để lại
 * nội dung y hệt). spec 2026-11-24 §6.3
 */
export async function preserveCurrentVersion(args: {
  courseId: string;
  assignmentId: string;
  userId: string;
}): Promise<void> {
  const { courseId, assignmentId, userId } = args;
  const legacyKey = submissionContentKey(courseId, assignmentId, userId);

  const submission = await prisma.submission.findUnique({
    where: { assignmentId_userId: { assignmentId, userId } },
    include: { versions: { orderBy: { versionNo: "desc" }, take: 1 } },
  });
  // Chưa có bài ⇒ không có gì để bảo toàn.
  if (!submission) return;

  const latest = submission.versions[0];

  // Bản mới nhất đã trỏ khoá bất biến ⇒ không làm gì.
  if (latest && latest.contentKey !== legacyKey) return;

  const versionId = crypto.randomUUID();
  const versionKey = submissionVersionKey(courseId, assignmentId, userId, versionId);
  // Nguồn thiếu (chưa từng có body) ⇒ contentKey null, không tạo object rỗng.
  const copied = await copySubmissionObject(legacyKey, versionKey);

  if (latest) {
    // Dòng này do migration back-fill tạo (contentKey vẫn là khoá legacy): code CŨ
    // còn chạy trong khoảng migrate → deploy đã tiếp tục ghi đè `Submission` (nộp lại,
    // chấm điểm) nên tệp/điểm ở đây đã cũ — phải đồng bộ lại cùng lúc với contentKey.
    await prisma.submissionVersion.update({
      where: { id: latest.id },
      data: {
        contentKey: copied ? versionKey : null,
        submittedAt: submission.submittedAt,
        attachments: jsonOrNull(submission.attachments),
        grade: submission.grade,
        rubricScores: jsonOrNull(submission.rubricScores),
        feedback: submission.feedback,
        gradedAt: submission.gradedAt,
        gradedById: submission.gradedById,
      },
    });
    return;
  }

  // Có Submission nhưng 0 version (dòng do code cũ ghi sau migration): dựng bản 1
  // từ chính dòng hiện tại, giữ nguyên điểm/feedback đang có.
  await prisma.submissionVersion.create({
    data: {
      submissionId: submission.id,
      versionNo: 1,
      submittedAt: submission.submittedAt,
      contentKey: copied ? versionKey : null,
      attachments: jsonOrNull(submission.attachments),
      grade: submission.grade,
      rubricScores: jsonOrNull(submission.rubricScores),
      feedback: submission.feedback,
      gradedAt: submission.gradedAt,
      gradedById: submission.gradedById,
    },
  });
}

/**
 * Trong transaction nộp bài, sau khi upsert `Submission`: ghi nhận một bản mới.
 * versionNo = max + 1 (1 khi chưa có bản nào). spec 2026-11-24 §6.3
 */
export async function recordSubmissionVersion(
  tx: Tx,
  args: {
    submissionId: string;
    submittedAt: Date;
    contentKey: string | null;
    attachments: Prisma.InputJsonValue | typeof Prisma.JsonNull;
    revisionReason: string | null;
  },
): Promise<{ versionNo: number }> {
  const max = await tx.submissionVersion.aggregate({
    where: { submissionId: args.submissionId },
    _max: { versionNo: true },
  });
  const versionNo = (max._max.versionNo ?? 0) + 1;
  await tx.submissionVersion.create({
    data: {
      submissionId: args.submissionId,
      versionNo,
      submittedAt: args.submittedAt,
      contentKey: args.contentKey,
      attachments: args.attachments,
      revisionReason: args.revisionReason,
    },
  });
  return { versionNo };
}

/**
 * Trong transaction chấm bài: sao chép điểm/góp ý lên bản MỚI NHẤT (không có
 * bản nào ⇒ không làm gì). spec 2026-11-24 §6.3
 */
export async function mirrorGradeToLatestVersion(
  tx: Tx,
  submissionId: string,
  g: GradeSnapshot,
): Promise<void> {
  const latest = await tx.submissionVersion.findFirst({
    where: { submissionId },
    orderBy: { versionNo: "desc" },
    select: { id: true },
  });
  if (!latest) return;
  await tx.submissionVersion.update({
    where: { id: latest.id },
    data: {
      grade: g.grade,
      rubricScores: g.rubricScores,
      feedback: g.feedback,
      gradedAt: g.gradedAt,
      gradedById: g.gradedById,
    },
  });
}
