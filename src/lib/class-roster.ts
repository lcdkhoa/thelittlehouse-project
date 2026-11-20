import "server-only";
import { prisma } from "@/lib/prisma";

/**
 * Đọc danh sách lớp và thành viên lớp.
 *
 * PHÂN VAI (§3.3) — sai chỗ này là **mất dữ liệu**, không phải chậm:
 *   `Enrollment.classId` → gating + đếm ghế (ai đang ở đâu NGAY LÚC NÀY)
 *   `ClassMembership`    → roster, sổ điểm, tính lượt (ai ĐÃ TỪNG ở đâu)
 *
 * Roster và sổ điểm LUÔN lấy từ `ClassMembership`: sau khi kết thúc lớp, học viên đã
 * được chuyển sang lớp OPEN, nên đọc theo `Enrollment.classId` sẽ cho sổ điểm RỖNG
 * và giáo viên mất sạch hồ sơ kỳ vừa dạy.
 */

export interface ClassSummary {
  id: string;
  kind: "OPEN" | "MANAGED";
  status: "ACTIVE" | "ENDED";
  /** null = lớp OPEN. UI render nhãn i18n; DB không lưu chuỗi (luật i18n của dự án). */
  title: string | null;
  note: string | null;
  anchor: "CLASS_START" | "ENROLLMENT";
  startsAt: Date | null;
  endsAt: Date | null;
  seatCount: number;
}

const CLASS_SELECT = {
  id: true,
  courseId: true,
  kind: true,
  status: true,
  title: true,
  note: true,
  anchor: true,
  startsAt: true,
  endsAt: true,
  updatedAt: true,
  _count: { select: { enrollments: true } },
} as const;

interface ClassRow {
  id: string;
  courseId: string;
  kind: string;
  status: string;
  title: string | null;
  note: string | null;
  anchor: string;
  startsAt: Date | null;
  endsAt: Date | null;
  updatedAt: Date;
  _count: { enrollments: number };
}

function toSummary(row: ClassRow): ClassSummary {
  return {
    id: row.id,
    kind: row.kind as ClassSummary["kind"],
    status: row.status as ClassSummary["status"],
    title: row.title,
    note: row.note,
    anchor: row.anchor as ClassSummary["anchor"],
    startsAt: row.startsAt,
    endsAt: row.endsAt,
    seatCount: row._count.enrollments,
  };
}

/**
 * Mọi lớp của một khóa, sắp theo đúng thứ tự UI cần: MANAGED ACTIVE trước, rồi
 * MANAGED ENDED mới nhất trước, cuối cùng là lớp OPEN. `pickDefaultClass` dựa vào
 * thứ tự này nên đừng sort lại ở nơi khác.
 */
export async function listClasses(courseId: string): Promise<ClassSummary[]> {
  const rows = (await prisma.class.findMany({
    where: { courseId },
    select: CLASS_SELECT,
  })) as ClassRow[];

  return rows
    .slice()
    .sort((a, b) => rank(a) - rank(b) || b.updatedAt.getTime() - a.updatedAt.getTime())
    .map(toSummary);
}

function rank(row: { kind: string; status: string }): number {
  if (row.kind === "MANAGED" && row.status === "ACTIVE") return 0;
  if (row.kind === "MANAGED") return 1;
  return 2; // OPEN
}

/**
 * S4 — chống IDOR. Trả `null` khi lớp không tồn tại HOẶC không thuộc khóa đang được
 * phân quyền.
 *
 * Mọi entry point nhận `classId` từ client (`?class=`, route param) phải đi qua đây:
 * authorize theo `params.courseId` mà đọc theo `classId` do client gửi là để giáo
 * viên khóa A đọc roster và sổ điểm lớp của khóa B chỉ bằng cách sửa query string.
 */
export async function resolveClassForCourse(
  classId: string,
  courseId: string,
): Promise<ClassSummary | null> {
  const row = (await prisma.class.findUnique({
    where: { id: classId },
    select: CLASS_SELECT,
  })) as ClassRow | null;
  if (!row || row.courseId !== courseId) return null;
  return toSummary(row);
}

/**
 * §13.8 luật 1 — MANAGED ACTIVE → MANAGED vừa `ENDED` gần nhất → OPEN.
 *
 * Nếu mặc định rơi về lớp OPEN ngay sau khi giáo viên bấm "Kết thúc lớp" thì sổ điểm
 * hiện **rỗng** và họ tưởng mất sạch điểm cả kỳ. Nhận danh sách ĐÃ sort từ
 * `listClasses`, nên chỉ cần lấy phần tử đầu.
 */
export function pickDefaultClass(classes: ClassSummary[]): ClassSummary | null {
  return classes[0] ?? null;
}

/**
 * S2 — **DEDUPE BẮT BUỘC.** `ClassMembership` là append-only, KHÔNG có ràng buộc
 * unique, và chu trình HỢP LỆ nhận → gỡ → nhận lại sinh hai hàng cùng
 * `(classId, userId)`. Prisma không khai được partial unique index (chính §3.1 đã ghi
 * khi giải thích vì sao dùng `Course.openClassId @unique`) nên **không có hàng rào ở
 * mức DB** ⇒ phải dedupe tại đây. Map 1-1 sẽ cho một em hai dòng trong sổ điểm và
 * `totalStudents` phình lên.
 *
 * Lớp ACTIVE ⇒ chỉ membership đang mở. Lớp ENDED ⇒ toàn bộ (§3.3).
 *
 * `db` cho phép `saveCodes` đọc roster bằng đúng client của transaction đang mở.
 */
export async function getClassMemberIds(
  classId: string,
  db: Pick<typeof prisma, "class" | "classMembership"> = prisma,
): Promise<string[]> {
  const klass = await db.class.findUnique({
    where: { id: classId },
    select: { status: true },
  });
  if (!klass) return [];

  const rows = await db.classMembership.findMany({
    where: klass.status === "ENDED" ? { classId } : { classId, leftAt: null },
    select: { userId: true },
    orderBy: { joinedAt: "asc" },
  });
  // `Set` giữ thứ tự chèn ⇒ thứ tự lần tham gia đầu tiên.
  return [...new Set(rows.map((r) => r.userId))];
}

/**
 * Học viên đang ở lớp OPEN của khóa — nguồn cho panel "Học tự do" (§13.2), nơi giáo
 * viên nhận nhiều em vào lớp một lượt thay vì gõ tay từng email.
 */
export async function getOpenLearners(
  courseId: string,
): Promise<
  { id: string; name: string | null; email: string; image: string | null; enrolledAt: Date }[]
> {
  const course = await prisma.course.findUnique({
    where: { id: courseId },
    select: { openClassId: true },
  });
  if (!course?.openClassId) return [];

  const rows = await prisma.enrollment.findMany({
    where: { courseId, classId: course.openClassId },
    select: {
      enrolledAt: true,
      user: { select: { id: true, name: true, email: true, image: true } },
    },
    orderBy: { enrolledAt: "asc" },
  });
  return rows.map((r) => ({ ...r.user, enrolledAt: r.enrolledAt }));
}

/**
 * Đã TỪNG ở một lớp MANAGED của khóa này — **kể cả hàng đã `leftAt`**.
 *
 * "Từng vào lớp là vĩnh viễn đủ điều kiện" (§13.8 luật 7) là cố ý, sai về phía an
 * toàn: học viên học xong kỳ, lớp kết thúc, họ được chuyển sang lớp OPEN — không được
 * vì thế mà mất chứng chỉ hay biến khỏi sổ điểm.
 */
export async function hasManagedMembership(userId: string, courseId: string): Promise<boolean> {
  const classIds = await managedClassIds(courseId);
  if (classIds.length === 0) return false;
  const row = await prisma.classMembership.findFirst({
    where: { userId, classId: { in: classIds } },
    select: { id: true },
  });
  return !!row;
}

/** Mọi userId đã từng ở một lớp MANAGED của khóa, dedupe (xem S2 ở trên). */
export async function getManagedMemberIds(courseId: string): Promise<string[]> {
  const classIds = await managedClassIds(courseId);
  if (classIds.length === 0) return [];
  const rows = await prisma.classMembership.findMany({
    where: { classId: { in: classIds } },
    select: { userId: true },
  });
  return [...new Set(rows.map((r) => r.userId))];
}

async function managedClassIds(courseId: string): Promise<string[]> {
  const rows = await prisma.class.findMany({
    where: { courseId, kind: "MANAGED" },
    select: { id: true },
  });
  return rows.map((r) => r.id);
}
