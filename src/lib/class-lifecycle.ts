import "server-only";
import { getOrCreateOpenClass } from "@/lib/class-service";
import { DomainError } from "@/lib/domain-error";
import { prisma } from "@/lib/prisma";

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
  return prisma.$transaction(
    async (tx) => {
      const active = await tx.class.count({
        where: { courseId: input.courseId, kind: "MANAGED", status: "ACTIVE" },
      });
      if (active > 0) throw new DomainError("CLASS_ACTIVE_EXISTS", 409);

      return tx.class.create({
        data: {
          courseId: input.courseId,
          kind: "MANAGED",
          status: "ACTIVE",
          title: input.title,
          note: input.note ?? null,
          startsAt: input.startsAt ?? null,
          endsAt: input.endsAt ?? null,
          // Không truyền thì để Prisma dùng default của cột, đừng ghi null.
          ...(input.anchor ? { anchor: input.anchor } : {}),
          createdById: input.createdById,
        },
        select: { id: true },
      });
    },
    { isolationLevel: "Serializable" },
  );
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
