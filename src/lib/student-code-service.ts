import "server-only";

import { Prisma } from "@prisma/client";

import { getClassMemberIds } from "@/lib/class-roster";
import { DomainError } from "@/lib/domain-error";
import { prisma } from "@/lib/prisma";
import {
  checkBatch,
  normalizeCode,
  type Assignment,
  type BatchConflict,
  type CodeContext,
  type CodeMember,
} from "@/lib/student-code";

/**
 * Lô ghi bị từ chối vì ít nhất một dòng không hợp lệ.
 *
 * Route chuyển nguyên `conflicts` cho client (409 + `details.conflicts`); hộp thoại
 * dùng `reason`/`takenBy` để đặt lỗi vào đúng ô. Không dòng nào được ghi khi lỗi này
 * ném ra — `saveCodes` kiểm tra xong mới ghi, tất cả trong một transaction.
 */
export class StudentCodeConflictError extends Error {
  readonly conflicts: BatchConflict[];

  constructor(conflicts: BatchConflict[]) {
    super("errors.studentCodes.conflict");
    this.name = "StudentCodeConflictError";
    this.conflicts = conflicts;
  }
}

/**
 * Ngữ cảnh một lớp: thành viên kèm mã hiện có, cộng mã đang bị người ngoài lớp giữ.
 *
 * `db` nhận transaction đang mở để `saveCodes` đọc và ghi trên cùng một ảnh chụp.
 */
export async function getCodeContext(
  classId: string,
  db: Prisma.TransactionClient = prisma,
): Promise<CodeContext> {
  const ids = await getClassMemberIds(classId, db);

  // Đọc TẤT CẢ mã của lớp, không lọc theo `ids`: dòng của người đã rời lớp là
  // `reservedCodes` — mã đó vẫn bị chiếm nên không được cấp lại cho người khác.
  const codeRows = await db.classStudentCode.findMany({
    where: { classId },
    select: { userId: true, code: true },
  });

  const memberIds = new Set(ids);
  const codeByUser = new Map<string, string>();
  const reservedCodes: string[] = [];
  for (const row of codeRows) {
    if (memberIds.has(row.userId)) codeByUser.set(row.userId, row.code);
    else reservedCodes.push(row.code);
  }

  // Lớp chưa có ai ⇒ `in: []` chỉ sinh câu truy vấn rỗng, bỏ hẳn hai lượt đọc.
  if (ids.length === 0) return { members: [], reservedCodes };

  const users = await db.user.findMany({
    where: { id: { in: ids } },
    select: { id: true, name: true, email: true },
  });
  const userById = new Map<string, (typeof users)[number]>();
  for (const user of users) userById.set(user.id, user);

  // KHÔNG lọc `leftAt`: `ClassMembership` là append-only, nên em rời lớp rồi vào
  // lại có nhiều hàng — `min(joinedAt)` mới là "lần vào lớp đầu tiên".
  const joins = await db.classMembership.groupBy({
    by: ["userId"],
    where: { classId, userId: { in: ids } },
    _min: { joinedAt: true },
  });
  const firstJoinByUser = new Map<string, Date>();
  for (const row of joins) {
    const joinedAt = row._min.joinedAt;
    if (joinedAt) firstJoinByUser.set(row.userId, joinedAt);
  }

  const members: CodeMember[] = [];
  for (const id of ids) {
    const user = userById.get(id);
    if (!user) continue; // hàng roster mồ côi — không có gì để hiển thị.
    members.push({
      userId: id,
      name: user.name?.trim() || user.email,
      email: user.email,
      code: codeByUser.get(id) ?? null,
      firstJoinedAt: (firstJoinByUser.get(id) ?? new Date(0)).toISOString(),
    });
  }

  return { members, reservedCodes };
}

/** userId → mã, chỉ học sinh của lớp. Nguồn cho Sổ điểm và bảng Học sinh. */
export async function getCodeMap(
  classId: string,
  memberIds?: string[],
): Promise<Map<string, string>> {
  const ids = memberIds ?? (await getClassMemberIds(classId));
  const map = new Map<string, string>();
  if (ids.length === 0) return map;

  const rows = await prisma.classStudentCode.findMany({
    where: { classId, userId: { in: ids } },
    select: { userId: true, code: true },
  });
  for (const row of rows) map.set(row.userId, row.code);
  return map;
}

/**
 * Ghi một lô mã trong MỘT transaction Serializable.
 *
 * Thứ tự cố định: kiểm lớp → đọc lại ngữ cảnh → `checkBatch` → ghi. Một dòng sai
 * thì không dòng nào được lưu; hộp thoại tải lại ngữ cảnh rồi mới lưu lần nữa.
 */
export async function saveCodes(
  classId: string,
  assignments: Assignment[],
  actorId: string,
): Promise<{ saved: number }> {
  const runSave = () =>
    prisma.$transaction(
      async (tx) => {
        const klass = await tx.class.findUnique({
          where: { id: classId },
          select: { kind: true },
        });
        if (!klass) throw new DomainError("CLASS_NOT_FOUND", 404);
        // Lớp OPEN không có roster cố định (ai ghi danh cũng vào) ⇒ mã học sinh vô nghĩa.
        if (klass.kind !== "MANAGED") {
          throw new DomainError("errors.studentCodes.openClass", 400);
        }

        // Đọc lại TRONG transaction: học sinh có thể vừa rời lớp sau khi hộp thoại mở.
        const ctx = await getCodeContext(classId, tx);
        const conflicts = checkBatch(ctx, assignments);
        if (conflicts.length > 0) throw new StudentCodeConflictError(conflicts);

        // Xoá rồi tạo, KHÔNG upsert từng dòng: hoán đổi A↔B sẽ vấp unique
        // `(classId, codeNorm)` ngay ở dòng đầu nếu ghi lần lượt. Xoá hết mã của các em
        // trong lô trước thì bên trong transaction không còn dòng nào giữ mã cũ, nên
        // `createMany` một lượt luôn thoả unique index.
        await tx.classStudentCode.deleteMany({
          where: { classId, userId: { in: assignments.map((assignment) => assignment.userId) } },
        });

        const data: {
          classId: string;
          userId: string;
          code: string;
          codeNorm: string;
          updatedById: string;
        }[] = [];
        for (const assignment of assignments) {
          if (assignment.code === null) continue; // null = bỏ mã, đã xoá ở trên.
          data.push({
            classId,
            userId: assignment.userId,
            code: assignment.code.normalize("NFC").trim(),
            codeNorm: normalizeCode(assignment.code),
            updatedById: actorId,
          });
        }
        if (data.length > 0) await tx.classStudentCode.createMany({ data });

        return { saved: assignments.length };
      },
      { isolationLevel: "Serializable" },
    );

  const isWriteConflict = (error: unknown): error is Prisma.PrismaClientKnownRequestError =>
    error instanceof Prisma.PrismaClientKnownRequestError &&
    (error.code === "P2034" || error.code === "P2002");

  // Mọi dòng "stale" — dùng khi đọc lại ngữ cảnh vẫn không thấy xung đột thật.
  const staleConflicts = (): BatchConflict[] =>
    assignments.map((assignment) => ({
      userId: assignment.userId,
      reason: "stale" as const,
    }));

  try {
    return await runSave();
  } catch (error) {
    if (!isWriteConflict(error)) throw error;

    // P2034 (Serializable) có thể ném dù không có xung đột thật ⇒ thử lại MỘT lần.
    if (error.code === "P2034") {
      try {
        return await runSave();
      } catch (retryError) {
        if (!isWriteConflict(retryError)) throw retryError;
      }
    }

    // Đọc lại NGOÀI transaction để biết lý do thật (taken / notMember / ...). Ảnh chụp này
    // chỉ là best-effort: lớp bị xoá giữa cuộc đua hiện ra thành `notMember`, và nếu chính
    // lượt đọc lại lỗi (pool timeout, ...) thì vẫn trả stale thay vì để lỗi thô thành 500.
    let conflicts: BatchConflict[] = [];
    try {
      const ctx = await getCodeContext(classId);
      conflicts = checkBatch(ctx, assignments);
    } catch {
      conflicts = [];
    }
    throw new StudentCodeConflictError(conflicts.length > 0 ? conflicts : staleConflicts());
  }
}
