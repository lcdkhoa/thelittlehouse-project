# Pha 2 — Vòng đời Lớp học + Ghế — Phần 2 (Task 5–11)

> Tiếp ngay sau Task 4 của `2026-07-30-class-lifecycle-phase2.md`. **Global Constraints và File Structure ở file 1 vẫn áp dụng nguyên văn** — đọc file 1 trước.

---

## Task 5: `class-lifecycle.ts` — tạo / sửa / kết thúc / xoá lớp

**Files:**

- Create: `src/lib/class-lifecycle.ts`
- Test: `src/lib/class-lifecycle.test.ts`

**Interfaces:**

- Consumes: `getOrCreateOpenClass` (`@/lib/class-service`, pha 1); `withSerializableRetry` (Task 3); `DomainError` (`@/lib/domain-error`).
- Produces:
  - `createManagedClass(input: { courseId: string; title: string; note?: string | null; startsAt?: Date | null; endsAt?: Date | null; anchor?: "CLASS_START" | "ENROLLMENT"; createdById: string }): Promise<{ id: string }>`
  - `updateClass(classId: string, patch: { title?: string; note?: string | null; startsAt?: Date | null; endsAt?: Date | null; anchor?: "CLASS_START" | "ENROLLMENT" }): Promise<void>`
  - `endClass(classId: string, mode: "review" | "remove"): Promise<{ released: number }>`
  - `deleteClass(classId: string): Promise<void>`

Mã lỗi `DomainError` dùng ở task này (client map sang chuỗi i18n): `CLASS_NOT_FOUND` 404, `CLASS_OPEN_IMMUTABLE` 403, `CLASS_ACTIVE_EXISTS` 409, `CLASS_ALREADY_ENDED` 409, `CLASS_HAS_HISTORY` 409.

- [ ] **Step 1: Viết test đỏ**

```ts
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../test/prisma-mock";

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));
vi.mock("@/lib/class-service", () => ({ getOrCreateOpenClass: vi.fn() }));

import { getOrCreateOpenClass } from "@/lib/class-service";
import { createManagedClass, deleteClass, endClass, updateClass } from "./class-lifecycle";

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  vi.mocked(getOrCreateOpenClass).mockResolvedValue("cls-open");
});

describe("createManagedClass", () => {
  it("tạo được khi khóa chưa có lớp MANAGED nào ACTIVE", async () => {
    prismaMock.class.count.mockResolvedValue(0);
    prismaMock.class.create.mockResolvedValue({ id: "cls-new" });

    expect(
      await createManagedClass({ courseId: "c1", title: "Lớp sáng", createdById: "t1" }),
    ).toEqual({
      id: "cls-new",
    });
    expect(prismaMock.class.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ courseId: "c1", kind: "MANAGED", status: "ACTIVE" }),
      }),
    );
  });

  it("đã có 1 lớp MANAGED ACTIVE ⇒ 409 CLASS_ACTIVE_EXISTS", async () => {
    prismaMock.class.count.mockResolvedValue(1);
    const err = await createManagedClass({ courseId: "c1", title: "X", createdById: "t1" }).catch(
      (e) => e,
    );
    expect(err.status).toBe(409);
    expect(err.message).toBe("CLASS_ACTIVE_EXISTS");
    expect(prismaMock.class.create).not.toHaveBeenCalled();
  });

  it("chỉ đếm ACTIVE — lớp ENDED KHÔNG chặn việc mở lớp kỳ sau", async () => {
    prismaMock.class.count.mockResolvedValue(0);
    prismaMock.class.create.mockResolvedValue({ id: "cls2" });
    await createManagedClass({ courseId: "c1", title: "Kỳ 2", createdById: "t1" });
    expect(prismaMock.class.count).toHaveBeenCalledWith({
      where: { courseId: "c1", kind: "MANAGED", status: "ACTIVE" },
    });
  });
});

describe("updateClass", () => {
  it("sửa được lớp MANAGED", async () => {
    prismaMock.class.findUnique.mockResolvedValue({
      id: "cls1",
      kind: "MANAGED",
      status: "ACTIVE",
      courseId: "c1",
    });
    await updateClass("cls1", { title: "Lớp chiều" });
    expect(prismaMock.class.update).toHaveBeenCalledWith({
      where: { id: "cls1" },
      data: { title: "Lớp chiều" },
    });
  });

  it("lớp OPEN ⇒ 403 CLASS_OPEN_IMMUTABLE", async () => {
    prismaMock.class.findUnique.mockResolvedValue({
      id: "o",
      kind: "OPEN",
      status: "ACTIVE",
      courseId: "c1",
    });
    const err = await updateClass("o", { title: "X" }).catch((e) => e);
    expect(err.status).toBe(403);
    expect(err.message).toBe("CLASS_OPEN_IMMUTABLE");
    expect(prismaMock.class.update).not.toHaveBeenCalled();
  });

  it("patch rỗng không gọi update", async () => {
    prismaMock.class.findUnique.mockResolvedValue({
      id: "cls1",
      kind: "MANAGED",
      status: "ACTIVE",
      courseId: "c1",
    });
    await updateClass("cls1", {});
    expect(prismaMock.class.update).not.toHaveBeenCalled();
  });

  it("lớp không tồn tại ⇒ 404", async () => {
    prismaMock.class.findUnique.mockResolvedValue(null);
    const err = await updateClass("nope", { title: "X" }).catch((e) => e);
    expect(err.status).toBe(404);
  });
});

describe("endClass", () => {
  const managed = { id: "cls1", kind: "MANAGED", status: "ACTIVE", courseId: "c1" };

  it("mode=review chuyển toàn bộ ghi danh sang lớp OPEN và đóng leftAt THEO LÔ", async () => {
    prismaMock.class.findUnique.mockResolvedValue(managed);
    prismaMock.enrollment.updateMany.mockResolvedValue({ count: 200 });
    prismaMock.classMembership.updateMany.mockResolvedValue({ count: 200 });

    expect(await endClass("cls1", "review")).toEqual({ released: 200 });

    expect(prismaMock.enrollment.updateMany).toHaveBeenCalledWith({
      where: { classId: "cls1" },
      data: { classId: "cls-open" },
    });
    expect(prismaMock.classMembership.updateMany).toHaveBeenCalledWith({
      where: { classId: "cls1", leftAt: null },
      data: { leftAt: expect.any(Date) },
    });
    // Lớp 200 người: KHÔNG được lặp từng học viên.
    expect(prismaMock.enrollment.update).not.toHaveBeenCalled();
    expect(prismaMock.classMembership.update).not.toHaveBeenCalled();
  });

  it("mode=remove xoá ghi danh nhưng VẪN đóng leftAt (sổ điểm phải còn)", async () => {
    prismaMock.class.findUnique.mockResolvedValue(managed);
    prismaMock.enrollment.deleteMany.mockResolvedValue({ count: 5 });
    prismaMock.classMembership.updateMany.mockResolvedValue({ count: 5 });

    expect(await endClass("cls1", "remove")).toEqual({ released: 5 });
    expect(prismaMock.enrollment.deleteMany).toHaveBeenCalledWith({ where: { classId: "cls1" } });
    expect(prismaMock.classMembership.updateMany).toHaveBeenCalled();
    expect(prismaMock.enrollment.updateMany).not.toHaveBeenCalled();
  });

  it("đặt status=ENDED", async () => {
    prismaMock.class.findUnique.mockResolvedValue(managed);
    prismaMock.enrollment.updateMany.mockResolvedValue({ count: 0 });
    prismaMock.classMembership.updateMany.mockResolvedValue({ count: 0 });
    await endClass("cls1", "review");
    expect(prismaMock.class.update).toHaveBeenCalledWith({
      where: { id: "cls1" },
      data: { status: "ENDED" },
    });
  });

  it("lớp đã ENDED ⇒ 409, KHÔNG side-effect (idempotent)", async () => {
    prismaMock.class.findUnique.mockResolvedValue({ ...managed, status: "ENDED" });
    const err = await endClass("cls1", "review").catch((e) => e);
    expect(err.status).toBe(409);
    expect(err.message).toBe("CLASS_ALREADY_ENDED");
    expect(prismaMock.enrollment.updateMany).not.toHaveBeenCalled();
    expect(prismaMock.class.update).not.toHaveBeenCalled();
  });

  it("lớp OPEN ⇒ 403", async () => {
    prismaMock.class.findUnique.mockResolvedValue({ ...managed, kind: "OPEN" });
    const err = await endClass("cls1", "review").catch((e) => e);
    expect(err.status).toBe(403);
  });

  it("giải lớp OPEN TRƯỚC khi vào transaction (getOrCreateOpenClass tự mở tx riêng)", async () => {
    prismaMock.class.findUnique.mockResolvedValue(managed);
    prismaMock.enrollment.updateMany.mockResolvedValue({ count: 0 });
    prismaMock.classMembership.updateMany.mockResolvedValue({ count: 0 });

    const order: string[] = [];
    vi.mocked(getOrCreateOpenClass).mockImplementation(async () => {
      order.push("openClass");
      return "cls-open";
    });
    prismaMock.$transaction.mockImplementation(async (fn: (c: unknown) => unknown) => {
      order.push("tx");
      return fn(prismaMock);
    });

    await endClass("cls1", "review");
    expect(order).toEqual(["openClass", "tx"]);
  });

  it("mode=remove KHÔNG cần lớp OPEN", async () => {
    prismaMock.class.findUnique.mockResolvedValue(managed);
    prismaMock.enrollment.deleteMany.mockResolvedValue({ count: 1 });
    prismaMock.classMembership.updateMany.mockResolvedValue({ count: 1 });
    await endClass("cls1", "remove");
    expect(getOrCreateOpenClass).not.toHaveBeenCalled();
  });
});

describe("deleteClass", () => {
  it("lớp MANAGED chưa có lịch sử ⇒ xoá được (tạo sai tên vẫn sửa được)", async () => {
    prismaMock.class.findUnique.mockResolvedValue({
      id: "cls1",
      kind: "MANAGED",
      status: "ACTIVE",
      courseId: "c1",
    });
    prismaMock.classMembership.count.mockResolvedValue(0);
    await deleteClass("cls1");
    expect(prismaMock.class.delete).toHaveBeenCalledWith({ where: { id: "cls1" } });
  });

  it("đã có ClassMembership ⇒ 409 CLASS_HAS_HISTORY", async () => {
    prismaMock.class.findUnique.mockResolvedValue({
      id: "cls1",
      kind: "MANAGED",
      status: "ACTIVE",
      courseId: "c1",
    });
    prismaMock.classMembership.count.mockResolvedValue(3);
    const err = await deleteClass("cls1").catch((e) => e);
    expect(err.status).toBe(409);
    expect(prismaMock.class.delete).not.toHaveBeenCalled();
  });

  it("lớp OPEN ⇒ 403, không bao giờ xoá được", async () => {
    prismaMock.class.findUnique.mockResolvedValue({
      id: "o",
      kind: "OPEN",
      status: "ACTIVE",
      courseId: "c1",
    });
    const err = await deleteClass("o").catch((e) => e);
    expect(err.status).toBe(403);
  });
});
```

- [ ] **Step 2: Chạy, xác nhận ĐỎ**

```bash
npx vitest run src/lib/class-lifecycle.test.ts
```

Expected: FAIL — không resolve được `./class-lifecycle`.

- [ ] **Step 3: Viết implementation**

```ts
import "server-only";
import { getOrCreateOpenClass } from "@/lib/class-service";
import { DomainError } from "@/lib/domain-error";
import { prisma } from "@/lib/prisma";

/**
 * Vòng đời lớp: tạo / sửa / kết thúc / xoá. Không biết gì về HTTP hay phân quyền
 * — route gác quyền rồi mới gọi vào đây.
 *
 * Ba luật bất biến của lớp OPEN: không bao giờ đổi tên, không bao giờ kết thúc,
 * không bao giờ xoá. Nó là nơi ghi danh tự do rơi vào và là nơi học viên được
 * chuyển về khi lớp kết thúc — mất nó là mất quyền xem lại của cả lớp.
 */

type ClassRow = { id: string; kind: string; status: string; courseId: string };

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
 * chính là bài toán epic này đi giải (§13.6). Pha 3 gỡ giới hạn này cùng lúc với
 * lịch tương đối — hai lớp song song mà hạn nộp vẫn tuyệt đối thì lớp tối bị từ
 * chối bài theo hạn của lớp sáng.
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
  const active = await prisma.class.count({
    where: { courseId: input.courseId, kind: "MANAGED", status: "ACTIVE" },
  });
  if (active > 0) throw new DomainError("CLASS_ACTIVE_EXISTS", 409);

  const created = await prisma.class.create({
    data: {
      courseId: input.courseId,
      kind: "MANAGED",
      status: "ACTIVE",
      title: input.title,
      note: input.note ?? null,
      startsAt: input.startsAt ?? null,
      endsAt: input.endsAt ?? null,
      ...(input.anchor ? { anchor: input.anchor } : {}),
      createdById: input.createdById,
    },
    select: { id: true },
  });
  return created;
}

/**
 * Sửa thông tin lớp. **Không** đổi `status` qua đây — kết thúc lớp là `endClass`,
 * vì nó kéo theo chuyển ghi danh + đóng lịch sử, không phải một phép gán cột.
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
 *   mode="review" (mặc định) → chuyển ghi danh sang lớp OPEN: học viên VẪN xem
 *                              lại được bài, mất chấm bài / roster / thông báo lớp
 *   mode="remove"            → xoá ghi danh (giữ LessonProgress/Submission như
 *                              `DELETE /enroll` đang làm)
 *
 * `ClassMembership.leftAt` được đóng ở **cả hai** mode: sổ điểm của lớp ENDED phải
 * còn đầy đủ (§3.3) — đó là hồ sơ kỳ vừa dạy.
 *
 * Toàn bộ là cập nhật **theo lô**: lớp có thể 200 người, lặp từng người là 400
 * round-trip trong một transaction.
 *
 * `getOrCreateOpenClass` **tự mở transaction riêng** ⇒ phải gọi TRƯỚC
 * `$transaction`, đúng như `enroll/route.ts:53` đã phải làm. Lồng transaction vào
 * nhau là không chạy được.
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
    const now = new Date();
    await tx.class.update({ where: { id: classId }, data: { status: "ENDED" } });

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
 * Xoá lớp. Chỉ được xoá khi **chưa có `ClassMembership` nào** — lịch sử tham gia
 * là dữ liệu tính tiền, xoá lớp không được phép xoá nó (nếu cho, "xoá lớp cũ"
 * thành đường lách bộ đếm lượt cộng dồn). Lớp đã có người thì chỉ ENDED được.
 *
 * Vẫn cho xoá lớp vừa tạo sai tên (chưa ai vào) — đó là lý do nút này tồn tại.
 * FK cascade dọn `ClassInvite` kèm theo.
 */
export async function deleteClass(classId: string): Promise<void> {
  const row = await loadClass(classId);
  assertManaged(row);
  const history = await prisma.classMembership.count({ where: { classId } });
  if (history > 0) throw new DomainError("CLASS_HAS_HISTORY", 409);
  await prisma.class.delete({ where: { id: classId } });
}
```

- [ ] **Step 4: Chạy, xác nhận XANH**

```bash
npx vitest run src/lib/class-lifecycle.test.ts
```

Expected: PASS, 16 test.

- [ ] **Step 5: Commit**

```bash
npx prettier --write src/lib/class-lifecycle.ts src/lib/class-lifecycle.test.ts
git add src/lib/class-lifecycle.ts src/lib/class-lifecycle.test.ts
git commit -m "feat(class): tao/sua/ket thuc/xoa lop MANAGED"
```

---

## Task 6: `class-lifecycle.ts` (tiếp) — nhận / gỡ / đặt lại tiến độ

**Files:**

- Modify: `src/lib/class-lifecycle.ts`
- Test: `src/lib/class-lifecycle.admit.test.ts` (file test riêng — `class-lifecycle.test.ts` đã dài)

**Interfaces:**

- Consumes: `assertSeatsAvailable`, `withSerializableRetry` (Task 3); `getOrCreateOpenClass`.
- Produces:
  - `interface AdmitResult { admitted: string[]; skipped: string[]; invited: string[]; rejected: { email: string; reason: "TEACHER_ACCOUNT" }[] }`
  - `admitToClass(input: { classId: string; userIds: string[]; actorId: string }): Promise<AdmitResult>`
  - `removeFromClass(input: { classId: string; userId: string }): Promise<{ removed: boolean }>`
  - `resetLearnerProgress(input: { courseId: string; userId: string }): Promise<{ progress: number; attempts: number; unlocks: number }>`

- [ ] **Step 1: Viết test đỏ**

```ts
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../test/prisma-mock";

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));
vi.mock("@/lib/class-service", () => ({ getOrCreateOpenClass: vi.fn() }));
vi.mock("@/lib/class-seats", () => ({
  assertSeatsAvailable: vi.fn(),
  withSerializableRetry: vi.fn((fn: () => unknown) => fn()),
}));

import { getOrCreateOpenClass } from "@/lib/class-service";
import { assertSeatsAvailable } from "@/lib/class-seats";
import { admitToClass, removeFromClass, resetLearnerProgress } from "./class-lifecycle";

const klass = {
  id: "cls1",
  kind: "MANAGED",
  status: "ACTIVE",
  courseId: "c1",
  course: {
    ownerId: "own1",
    openClassId: "cls-open",
    owner: { tier: "premium", tierExpiresAt: null, bonusSeats: 0, bonusSeatsExpiresAt: null },
  },
};

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  vi.mocked(getOrCreateOpenClass).mockResolvedValue("cls-open");
  prismaMock.class.findUnique.mockResolvedValue(klass);
});

describe("admitToClass", () => {
  it("chuyển học viên đang ở lớp OPEN sang lớp MANAGED, classJoinedAt = now", async () => {
    prismaMock.enrollment.findMany.mockResolvedValue([
      { userId: "u1", classId: "cls-open", id: "e1" },
    ]);
    const res = await admitToClass({ classId: "cls1", userIds: ["u1"], actorId: "t1" });

    expect(res.admitted).toEqual(["u1"]);
    expect(prismaMock.enrollment.updateMany).toHaveBeenCalledWith({
      where: { userId: { in: ["u1"] }, courseId: "c1" },
      data: { classId: "cls1", classJoinedAt: expect.any(Date) },
    });
  });

  it("ghi ClassMembership cho từng người được nhận", async () => {
    prismaMock.enrollment.findMany.mockResolvedValue([
      { userId: "u1", classId: "cls-open", id: "e1" },
      { userId: "u2", classId: "cls-open", id: "e2" },
    ]);
    await admitToClass({ classId: "cls1", userIds: ["u1", "u2"], actorId: "t1" });

    expect(prismaMock.classMembership.createMany).toHaveBeenCalledWith({
      data: [
        { classId: "cls1", courseId: "c1", ownerId: "own1", userId: "u1" },
        { classId: "cls1", courseId: "c1", ownerId: "own1", userId: "u2" },
      ],
    });
  });

  it("người CHƯA ghi danh ⇒ tạo Enrollment mới vào lớp MANAGED", async () => {
    prismaMock.enrollment.findMany.mockResolvedValue([]);
    await admitToClass({ classId: "cls1", userIds: ["u9"], actorId: "t1" });

    expect(prismaMock.enrollment.createMany).toHaveBeenCalledWith({
      data: [
        {
          userId: "u9",
          courseId: "c1",
          classId: "cls1",
          classJoinedAt: expect.any(Date),
        },
      ],
    });
  });

  it("người ĐÃ ở trong lớp này ⇒ skipped, KHÔNG ghi membership trùng (S2)", async () => {
    prismaMock.enrollment.findMany.mockResolvedValue([{ userId: "u1", classId: "cls1", id: "e1" }]);
    const res = await admitToClass({ classId: "cls1", userIds: ["u1"], actorId: "t1" });

    expect(res.admitted).toEqual([]);
    expect(res.skipped).toEqual(["u1"]);
    expect(prismaMock.classMembership.createMany).not.toHaveBeenCalled();
    expect(assertSeatsAvailable).toHaveBeenCalledWith(expect.objectContaining({ adding: 0 }));
  });

  it("kiểm trần MỘT LẦN cho cả lô với adding = số người thật sự thêm mới", async () => {
    prismaMock.enrollment.findMany.mockResolvedValue([
      { userId: "u1", classId: "cls1", id: "e1" }, // đã trong lớp
      { userId: "u2", classId: "cls-open", id: "e2" }, // chuyển vào
    ]);
    await admitToClass({ classId: "cls1", userIds: ["u1", "u2", "u3"], actorId: "t1" });

    expect(assertSeatsAvailable).toHaveBeenCalledTimes(1);
    expect(assertSeatsAvailable).toHaveBeenCalledWith(
      expect.objectContaining({ adding: 2, asStudent: false, ownerTier: "premium" }),
    );
  });

  it("thiếu ghế ⇒ ném, KHÔNG nhận ai (cả lô ăn hoặc cả lô bỏ)", async () => {
    prismaMock.enrollment.findMany.mockResolvedValue([]);
    vi.mocked(assertSeatsAvailable).mockRejectedValue(new Error("FEATURE_LOCKED"));

    await expect(
      admitToClass({ classId: "cls1", userIds: ["u1"], actorId: "t1" }),
    ).rejects.toThrow();
    expect(prismaMock.enrollment.createMany).not.toHaveBeenCalled();
    expect(prismaMock.classMembership.createMany).not.toHaveBeenCalled();
  });

  it("lớp đã ENDED ⇒ 409", async () => {
    prismaMock.class.findUnique.mockResolvedValue({ ...klass, status: "ENDED" });
    const err = await admitToClass({ classId: "cls1", userIds: ["u1"], actorId: "t1" }).catch(
      (e) => e,
    );
    expect(err.status).toBe(409);
  });

  it("lớp OPEN ⇒ 403 (không ai được nhận vào lớp học tự do)", async () => {
    prismaMock.class.findUnique.mockResolvedValue({ ...klass, kind: "OPEN" });
    const err = await admitToClass({ classId: "cls1", userIds: ["u1"], actorId: "t1" }).catch(
      (e) => e,
    );
    expect(err.status).toBe(403);
  });

  it("đóng leftAt của membership đang mở ở lớp KHÁC cùng khóa", async () => {
    prismaMock.enrollment.findMany.mockResolvedValue([
      { userId: "u1", classId: "cls-old", id: "e1" },
    ]);
    await admitToClass({ classId: "cls1", userIds: ["u1"], actorId: "t1" });

    expect(prismaMock.classMembership.updateMany).toHaveBeenCalledWith({
      where: { courseId: "c1", userId: { in: ["u1"] }, classId: { not: "cls1" }, leftAt: null },
      data: { leftAt: expect.any(Date) },
    });
  });

  it("userIds rỗng ⇒ vẫn kiểm tra lớp ACTIVE rồi trả rỗng (không tiêu ghế)", async () => {
    // Plan từng ghi "không truy vấn gì" — SAI: route invite-only gọi admit([])
    // rồi tạo ClassInvite; bỏ qua status ⇒ lời mời trên lớp ENDED. Validate
    // lớp TRƯỚC early-return.
    const res = await admitToClass({ classId: "cls1", userIds: [], actorId: "t1" });
    expect(res).toEqual({ admitted: [], skipped: [], invited: [], rejected: [] });
    expect(prismaMock.class.findUnique).toHaveBeenCalled();
    expect(prismaMock.enrollment.createMany).not.toHaveBeenCalled();
  });

  it("userIds rỗng trên lớp ENDED ⇒ 409 (chặn ClassInvite rác)", async () => {
    prismaMock.class.findUnique.mockResolvedValue({ ...klass, status: "ENDED" });
    expect(
      (await admitToClass({ classId: "cls1", userIds: [], actorId: "t1" }).catch((e) => e)).status,
    ).toBe(409);
  });
});

describe("removeFromClass", () => {
  it("chuyển ghi danh về lớp OPEN và đóng leftAt (học viên VẪN xem được bài)", async () => {
    prismaMock.enrollment.findFirst.mockResolvedValue({ id: "e1", classId: "cls1" });
    prismaMock.enrollment.update.mockResolvedValue({ id: "e1" });

    expect(await removeFromClass({ classId: "cls1", userId: "u1" })).toEqual({ removed: true });
    expect(prismaMock.enrollment.update).toHaveBeenCalledWith({
      where: { id: "e1" },
      data: { classId: "cls-open" },
    });
    expect(prismaMock.classMembership.updateMany).toHaveBeenCalledWith({
      where: { classId: "cls1", userId: "u1", leftAt: null },
      data: { leftAt: expect.any(Date) },
    });
  });

  it("KHÔNG đổi classJoinedAt khi gỡ (lớp OPEN không dùng mốc đó)", async () => {
    prismaMock.enrollment.findFirst.mockResolvedValue({ id: "e1", classId: "cls1" });
    await removeFromClass({ classId: "cls1", userId: "u1" });
    const data = prismaMock.enrollment.update.mock.calls[0][0].data;
    expect(data.classJoinedAt).toBeUndefined();
  });

  it("người không ở trong lớp ⇒ removed:false, idempotent", async () => {
    prismaMock.enrollment.findFirst.mockResolvedValue(null);
    expect(await removeFromClass({ classId: "cls1", userId: "u1" })).toEqual({ removed: false });
    expect(prismaMock.enrollment.update).not.toHaveBeenCalled();
  });

  it("lớp OPEN ⇒ 403", async () => {
    prismaMock.class.findUnique.mockResolvedValue({ ...klass, kind: "OPEN" });
    const err = await removeFromClass({ classId: "cls1", userId: "u1" }).catch((e) => e);
    expect(err.status).toBe(403);
  });
});

describe("resetLearnerProgress (§5.7 — phạm vi phải CHÍNH XÁC)", () => {
  beforeEach(() => {
    prismaMock.lessonProgress.deleteMany.mockResolvedValue({ count: 12 });
    prismaMock.quizAttempt.deleteMany.mockResolvedValue({ count: 4 });
    prismaMock.moduleUnlock.deleteMany.mockResolvedValue({ count: 1 });
    prismaMock.enrollment.updateMany.mockResolvedValue({ count: 1 });
  });

  it("xoá LessonProgress + QuizAttempt + ModuleUnlock trong phạm vi khóa", async () => {
    expect(await resetLearnerProgress({ courseId: "c1", userId: "u1" })).toEqual({
      progress: 12,
      attempts: 4,
      unlocks: 1,
    });
    expect(prismaMock.lessonProgress.deleteMany).toHaveBeenCalledWith({
      where: { userId: "u1", lesson: { module: { courseId: "c1" } } },
    });
    expect(prismaMock.quizAttempt.deleteMany).toHaveBeenCalledWith({
      where: { userId: "u1", lesson: { module: { courseId: "c1" } } },
    });
    expect(prismaMock.moduleUnlock.deleteMany).toHaveBeenCalledWith({
      where: { userId: "u1", module: { courseId: "c1" } },
    });
  });

  it("bỏ dấu tốt nghiệp (completedAt = null)", async () => {
    await resetLearnerProgress({ courseId: "c1", userId: "u1" });
    expect(prismaMock.enrollment.updateMany).toHaveBeenCalledWith({
      where: { userId: "u1", courseId: "c1" },
      data: { completedAt: null },
    });
  });

  it("KHÔNG xoá Submission (bài đã nộp + điểm giáo viên chấm là HỒ SƠ)", async () => {
    await resetLearnerProgress({ courseId: "c1", userId: "u1" });
    expect(prismaMock.submission.deleteMany).not.toHaveBeenCalled();
  });

  it("KHÔNG xoá LessonNote (ghi chú của học viên)", async () => {
    await resetLearnerProgress({ courseId: "c1", userId: "u1" });
    expect(prismaMock.lessonNote.deleteMany).not.toHaveBeenCalled();
  });

  it("KHÔNG xoá Certificate đã cấp", async () => {
    await resetLearnerProgress({ courseId: "c1", userId: "u1" });
    expect(prismaMock.certificate.deleteMany).not.toHaveBeenCalled();
    expect(prismaMock.certificate.delete).not.toHaveBeenCalled();
  });
});
```

- [ ] **Step 2: Chạy, xác nhận ĐỎ**

```bash
npx vitest run src/lib/class-lifecycle.admit.test.ts
```

Expected: FAIL — `admitToClass is not a function`.

- [ ] **Step 3: Thêm implementation vào `src/lib/class-lifecycle.ts`**

Thêm import ở đầu file:

```ts
import { assertSeatsAvailable, withSerializableRetry } from "@/lib/class-seats";
import { effectiveTier } from "@/lib/subscription-core";
```

Thêm vào cuối file:

```ts
export interface AdmitResult {
  /** Được nhận vào lớp lần này (tiêu ghế). */
  admitted: string[];
  /** Đã ở trong lớp rồi — bỏ qua, không tiêu ghế, không ghi membership trùng. */
  skipped: string[];
  /** Email chưa có tài khoản ⇒ đã tạo ClassInvite PENDING (chưa tiêu ghế). */
  invited: string[];
  /** Email thuộc tài khoản không thể là học viên (role teacher) — S7. */
  rejected: { email: string; reason: "TEACHER_ACCOUNT" }[];
}

const CLASS_ADMIT_SELECT = {
  id: true,
  kind: true,
  status: true,
  courseId: true,
  course: {
    select: {
      ownerId: true,
      openClassId: true,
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

/**
 * Nhận học viên vào lớp MANAGED — một trong hai chỗ TIÊU GHẾ (§5.1).
 *
 * **Cả lô ăn hoặc cả lô bỏ.** Kiểm trần đúng một lần với `adding` = số người thật
 * sự thêm mới (đã trừ người đã ở trong lớp), rồi ghi trong cùng transaction
 * `Serializable`. Thiếu ghế ⇒ ném ⇒ rollback, không nhận ai. Nhận nửa lô rồi báo
 * lỗi là trạng thái không ai giải thích được cho giáo viên.
 *
 * `classJoinedAt = now` cho MỌI người được nhận. §5.7 phân biệt "nhận vào lớp"
 * (reset mốc) với "chuyển lớp" (giữ mốc), nhưng ở pha 2 tối đa 1 lớp MANAGED nên
 * **không tồn tại đường lớp→lớp** — mọi lượt nhận đều là nhận mới. Pha 3 mở nhiều
 * lớp thì phải nhận lại việc phân biệt này (§13.10).
 *
 * Lớp OPEN không dùng `classJoinedAt` (nhánh 1 của resolver, không khoá lịch) nên
 * chuyển qua/về lớp OPEN không cần chạm mốc.
 */
export async function admitToClass(input: {
  classId: string;
  userIds: string[];
  actorId: string;
}): Promise<AdmitResult> {
  const empty: AdmitResult = { admitted: [], skipped: [], invited: [], rejected: [] };
  if (input.userIds.length === 0) return empty;

  const row = (await prisma.class.findUnique({
    where: { id: input.classId },
    select: CLASS_ADMIT_SELECT,
  })) as {
    id: string;
    kind: string;
    status: string;
    courseId: string;
    course: {
      ownerId: string | null;
      openClassId: string | null;
      owner: {
        tier: string | null;
        tierExpiresAt: Date | null;
        bonusSeats: number;
        bonusSeatsExpiresAt: Date | null;
      } | null;
    };
  } | null;
  if (!row) throw new DomainError("CLASS_NOT_FOUND", 404);
  if (row.kind === "OPEN") throw new DomainError("CLASS_OPEN_IMMUTABLE", 403);
  if (row.status === "ENDED") throw new DomainError("CLASS_ALREADY_ENDED", 409);

  const now = new Date();
  const ownerTier = effectiveTier(row.course.owner?.tier, row.course.owner?.tierExpiresAt, now);
  const unique = [...new Set(input.userIds)];

  return withSerializableRetry(() =>
    prisma.$transaction(
      async (tx) => {
        const existing = (await tx.enrollment.findMany({
          where: { courseId: row.courseId, userId: { in: unique } },
          select: { id: true, userId: true, classId: true },
        })) as { id: string; userId: string; classId: string }[];

        const byUser = new Map(existing.map((e) => [e.userId, e]));
        const skipped = unique.filter((u) => byUser.get(u)?.classId === input.classId);
        const toMove = unique.filter(
          (u) => byUser.has(u) && byUser.get(u)!.classId !== input.classId,
        );
        const toCreate = unique.filter((u) => !byUser.has(u));
        const adding = toMove.length + toCreate.length;

        // Trần LUÔN giải trên tier CHỦ KHÓA (S8) — admin bấm cũng không vượt được.
        await assertSeatsAvailable({
          ownerId: row.course.ownerId,
          ownerTier,
          bonusSeats: row.course.owner?.bonusSeats ?? 0,
          bonusExpiresAt: row.course.owner?.bonusSeatsExpiresAt ?? null,
          classId: input.classId,
          adding,
          asStudent: false,
          db: tx,
          now,
        });

        if (adding === 0) return { ...empty, skipped };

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

        // Đóng lịch sử ở lớp CŨ trước khi mở hàng mới, để một em không có hai
        // membership đang mở cùng lúc trong một khóa.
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
            ownerId: row.course.ownerId,
            userId,
          })),
        });

        return { admitted, skipped, invited: [], rejected: [] };
      },
      { isolationLevel: "Serializable" },
    ),
  );
}

/**
 * Gỡ một học viên khỏi lớp — **khác hẳn "hủy ghi danh"**:
 *   gỡ khỏi lớp   → về lớp OPEN, VẪN xem được bài, ghế trả về
 *   hủy ghi danh  → xoá Enrollment, MẤT quyền xem (`DELETE /api/courses/[id]/enroll`)
 * UI phải nói rõ hai thứ này, nếu không giáo viên bấm sai và đá học viên khỏi khóa.
 *
 * KHÔNG thu hồi chứng chỉ đã cấp (§13.8 luật 7) — chỉ đường CẤP MỚI mới bị gác.
 */
export async function removeFromClass(input: {
  classId: string;
  userId: string;
}): Promise<{ removed: boolean }> {
  const row = await loadClass(input.classId);
  assertManaged(row);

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
 *   ✅ LessonProgress   ✅ QuizAttempt   ✅ ModuleUnlock   ✅ Enrollment.completedAt → null
 *   ❌ Submission (bài đã nộp + điểm giáo viên đã chấm là HỒ SƠ, không phải tiến độ)
 *   ❌ LessonNote (ghi chú/highlight của học viên)
 *   ❌ Certificate (đã cấp thì không thu hồi)
 *
 * **Phải** xoá `QuizAttempt` vì `Quiz.maxAttempts` (D-226) đếm theo số lần đã làm —
 * giữ lại thì học viên học lại kỳ sau không làm được bài kiểm tra nào.
 *
 * Tách RIÊNG khỏi "đặt lại mốc lịch" (hai công tắc độc lập, Đ11): học viên xin
 * chuyển lớp giữa kỳ không được vì thế mà mất tiến độ.
 *
 * Route gọi hàm này phải ghi `AdminAuditLog` (`resource="class"`,
 * `action="class.progress.reset"`) — nó phá dữ liệu học tập.
 */
export async function resetLearnerProgress(input: {
  courseId: string;
  userId: string;
}): Promise<{ progress: number; attempts: number; unlocks: number }> {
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
    await tx.enrollment.updateMany({
      where: { userId: input.userId, courseId: input.courseId },
      data: { completedAt: null },
    });
    return { progress: progress.count, attempts: attempts.count, unlocks: unlocks.count };
  });
}
```

- [ ] **Step 4: Xác minh tên quan hệ `QuizAttempt.lesson` và `ModuleUnlock.module` có thật**

```bash
grep -n "model QuizAttempt" -A 14 prisma/schema.prisma
grep -n "model ModuleUnlock" -A 12 prisma/schema.prisma
```

Expected: `QuizAttempt` có `lessonId`/`lesson`, `ModuleUnlock` có `moduleId`/`module`. Nếu tên khác ⇒ sửa `where` cho khớp **trước** khi chạy test (đừng sửa test cho khớp code sai).

- [ ] **Step 5: Chạy, xác nhận XANH**

```bash
npx vitest run src/lib/class-lifecycle.admit.test.ts src/lib/class-lifecycle.test.ts
```

Expected: PASS, 16 + 21 test.

- [ ] **Step 6: Commit**

```bash
npx prettier --write src/lib/class-lifecycle.ts src/lib/class-lifecycle.admit.test.ts
git add src/lib/class-lifecycle.ts src/lib/class-lifecycle.admit.test.ts
git commit -m "feat(class): nhan/go hoc vien + dat lai tien do"
```

---

## Task 7: Vá lỗ 1.4 — `canViewOverview` / `canViewContent` (S1)

**Files:**

- Modify: `src/lib/course-access.ts`
- Modify: `src/utils/get-course-player.ts:155`
- Modify: `src/app/api/modules/[id]/route.ts:36`
- Modify: `src/app/api/modules/[id]/unlock/route.ts:41`
- Test: `src/lib/course-access.test.ts` (**viết lại phần view-access**)

**Interfaces:**

- Consumes: —
- Produces:
  - `canViewOverview(course, viewer, rel): boolean` — **luật cũ, đổi tên**
  - `canViewContent(course, viewer, rel): boolean` — mới
  - `canEnrollByRole(viewer: { role: string } | null): boolean`
  - `getCourseViewAccess(...)` giữ nguyên chữ ký, thêm trường `canViewContent: boolean` vào kết quả
  - `getLessonGate(...)` giữ nguyên chữ ký; `canView` giờ mang nghĩa **content**
  - `canViewCourse` **bị xoá** (mọi caller phải chọn một trong hai)

- [ ] **Step 1: Viết test đỏ**

Thêm vào `src/lib/course-access.test.ts` (giữ các describe khác):

```ts
import { canEnrollByRole, canViewContent, canViewOverview } from "./course-access";

const priv = { visibility: "PRIVATE" as const, ownerId: "own1" };
const pub = { visibility: "PUBLIC" as const, ownerId: "own1" };
const draft = { visibility: "DRAFT" as const, ownerId: "own1" };
const student = { id: "u1", email: "s@x.com", role: "student" };
const teacher = { id: "u2", email: "t@x.com", role: "teacher" };
const admin = { id: "u3", email: "a@x.com", role: "admin" };
const owner = { id: "own1", email: "o@x.com", role: "teacher" };
const NO = { invited: false, enrolled: false };
const INVITED = { invited: true, enrolled: false };
const ENROLLED = { invited: false, enrolled: true };

describe("canViewOverview (luật cũ, đổi tên)", () => {
  it.each([
    ["student được mời khóa PRIVATE", priv, student, INVITED, true],
    ["student đã ghi danh khóa PRIVATE", priv, student, ENROLLED, true],
    ["student không liên quan khóa PRIVATE", priv, student, NO, false],
    ["ai cũng xem được PUBLIC", pub, student, NO, true],
    ["DRAFT chỉ chủ/admin", draft, student, ENROLLED, false],
    ["chủ khóa xem DRAFT", draft, owner, NO, true],
    ["admin xem DRAFT", draft, admin, NO, true],
    ["khách vãng lai xem PUBLIC", pub, null, NO, true],
  ])("%s", (_l, course, viewer, rel, expected) => {
    expect(canViewOverview(course, viewer, rel)).toBe(expected);
  });
});

describe("canViewContent (vá lỗ 1.4)", () => {
  it("LỖ ĐÃ VÁ: student chỉ được MỜI khóa PRIVATE ⇒ KHÔNG lấy được nội dung", () => {
    expect(canViewOverview(priv, student, INVITED)).toBe(true);
    expect(canViewContent(priv, student, INVITED)).toBe(false);
  });

  it("student đã ghi danh ⇒ xem nội dung", () => {
    expect(canViewContent(priv, student, ENROLLED)).toBe(true);
  });

  it("S1: GIÁO VIÊN được mời khóa PRIVATE VẪN xem nội dung (họ không ghi danh được)", () => {
    expect(canViewContent(priv, teacher, INVITED)).toBe(true);
  });

  it("S1: ADMIN được mời khóa PRIVATE vẫn xem nội dung", () => {
    expect(canViewContent(priv, admin, INVITED)).toBe(true);
  });

  it("S1 không nới quá tay: giáo viên KHÔNG được mời vẫn không xem được khóa PRIVATE", () => {
    expect(canViewContent(priv, teacher, NO)).toBe(false);
  });

  it("PUBLIC vẫn mở cho mọi người (Guest Mode D-233 không hồi quy)", () => {
    expect(canViewContent(pub, null, NO)).toBe(true);
    expect(canViewContent(pub, student, NO)).toBe(true);
  });

  it("DRAFT vẫn chỉ chủ/admin", () => {
    expect(canViewContent(draft, student, ENROLLED)).toBe(false);
    expect(canViewContent(draft, owner, NO)).toBe(true);
  });

  it("khách vãng lai (chưa đăng nhập) khóa PRIVATE ⇒ không xem nội dung", () => {
    expect(canViewContent(priv, null, INVITED)).toBe(false);
  });
});

describe("canEnrollByRole", () => {
  it.each([
    [student, true],
    [admin, true],
    [teacher, false],
    [null, false],
  ])("%o ⇒ %s", (viewer, expected) => {
    expect(canEnrollByRole(viewer)).toBe(expected);
  });
});
```

- [ ] **Step 2: Chạy, xác nhận ĐỎ**

```bash
npx vitest run src/lib/course-access.test.ts
```

Expected: FAIL — `canViewOverview is not a function`.

- [ ] **Step 3: Thay `canViewCourse` bằng hai hàm trong `src/lib/course-access.ts`**

Xoá `canViewCourse` (dòng 21-31) và đặt vào chỗ đó:

```ts
/**
 * Ai được ghi danh, theo VAI TRÒ. `assertLearner` (`auth.ts:206`) ném 403 cho
 * role `teacher` — giáo viên soạn bài, không học (D-150). Khách chưa đăng nhập
 * cũng không ghi danh được.
 */
export function canEnrollByRole(viewer: { role: string } | null): boolean {
  return !!viewer && viewer.role !== "teacher";
}

/**
 * Được xem TRANG GIỚI THIỆU khóa (hero, mô tả, giảng viên) — **luật cũ của
 * `canViewCourse`, chỉ đổi tên**.
 *   PUBLIC  → ai cũng được
 *   DRAFT   → chỉ chủ/admin
 *   PRIVATE → chủ/admin, được mời, hoặc đã ghi danh
 *
 * Dùng cho: trang giới thiệu, danh sách khóa (`courseListWhere`), favorite, và
 * **route ghi danh** — người được mời phải ghi danh được, nếu không thì tính năng
 * chia sẻ khóa PRIVATE (`ShareCourseDialog`) chết hẳn.
 */
export function canViewOverview(
  course: { visibility: Visibility; ownerId: string | null },
  viewer: CourseViewer | null,
  rel: { invited: boolean; enrolled: boolean },
): boolean {
  const isOwnerOrAdmin = !!viewer && (viewer.role === "admin" || viewer.id === course.ownerId);
  if (isOwnerOrAdmin) return true;
  if (course.visibility === "PUBLIC") return true;
  if (course.visibility === "PRIVATE") return rel.invited || rel.enrolled;
  return false; // DRAFT
}

/**
 * Được xem NỘI DUNG BÀI HỌC. Đây là chỗ vá lỗ §1.4: trước đây một lời mời cho
 * xem trọn khóa PRIVATE mà không cần ghi danh ⇒ mời 200 email = 200 người học,
 * chiếm 0 ghế, mọi hàng rào sức chứa lách được hoàn toàn bằng lời mời.
 *
 * PRIVATE ⇒ phải **đã ghi danh**… TRỪ người mà hệ thống **không cho ghi danh**
 * (role `teacher`; S1). Lý do: `assertLearner` ném 403 cho họ ở route ghi danh,
 * nên nếu chỉ nhận `enrolled` thì giáo viên được mời xem khóa của đồng nghiệp
 * **không xem được và không có cách nào tự cứu** — đường vòng duy nhất là thêm làm
 * trợ giảng, mà `co_teachers_per_course` của gói free = 0. Và họ chưa từng là
 * đường lách: một tài khoản không ghi danh được thì vĩnh viễn 0 ghế, 0 dòng
 * roster, 0 chứng chỉ. Lỗ hổng thật là **học viên** xem nội dung mà không ghi danh.
 */
export function canViewContent(
  course: { visibility: Visibility; ownerId: string | null },
  viewer: CourseViewer | null,
  rel: { invited: boolean; enrolled: boolean },
): boolean {
  const isOwnerOrAdmin = !!viewer && (viewer.role === "admin" || viewer.id === course.ownerId);
  if (isOwnerOrAdmin) return true;
  if (course.visibility === "PUBLIC") return true;
  if (course.visibility !== "PRIVATE") return false; // DRAFT
  if (rel.enrolled) return true;
  return rel.invited && !!viewer && !canEnrollByRole(viewer);
}
```

- [ ] **Step 4: Cập nhật `getCourseViewAccess` (trả CẢ HAI mức)**

Trong `getCourseViewAccess`, thay khối tính `canView`:

```ts
const rel = {
  invited: course.invites.length > 0,
  enrolled: course.enrollments.length > 0,
};
const canView = isOwnerOrAdmin || canViewOverview(course, viewer, rel);
const canViewContentFlag = isOwnerOrAdmin || canViewContent(course, viewer, rel);
return {
  visibility: course.visibility,
  ownerId: course.ownerId,
  isOwnerOrAdmin,
  canView,
  canViewContent: canViewContentFlag,
};
```

và thêm `canViewContent: boolean;` vào kiểu trả về. **`canView` giữ nghĩa OVERVIEW** — mọi caller hiện tại (`courses/[id]` GET, `favorite`, `enroll`, `audio-plays`, `gradebook`) đang đúng với nghĩa đó, nên không phải sửa chúng.

- [ ] **Step 5: `getLessonGate` dùng `canViewContent`**

Trong `getLessonGate`, thay:

```ts
const canView =
  isOwnerOrAdmin ||
  canViewContent(mod.course, user, {
    invited: mod.course.invites.length > 0,
    enrolled: mod.course.enrollments.length > 0,
  });
```

`getLessonGate.canView` giờ mang nghĩa **content** — đúng với mọi người dùng nó (nội dung bài, ghi tiến độ, nộp bài, quiz, ghi chú, thảo luận).

- [ ] **Step 6: Ba call-site còn lại**

`src/utils/get-course-player.ts:155` — đổi `canViewCourse` → `canViewContent` (đây là player, tức nội dung):

```ts
!canViewContent(course, user, { invited: course.invites.length > 0, enrolled });
```

`src/app/api/modules/[id]/route.ts:36` và `src/app/api/modules/[id]/unlock/route.ts:41` — cả hai dùng `getCourseViewAccess`; đổi phép kiểm từ `access.canView` sang `access.canViewContent`.

`src/utils/get-course-overview.ts:198` — đổi `canViewCourse` → **`canViewOverview`** (đây là trang giới thiệu, được mời là xem được).

`src/utils/get-course.ts` — `courseListWhere` giữ nguyên luật overview; chỉ sửa comment nhắc tên hàm mới.

- [ ] **Step 7: Build để tìm caller còn sót**

```bash
npm run build 2>&1 | tail -30
```

Expected: build xanh. Nếu còn lỗi `canViewCourse` không tồn tại ⇒ đó chính là caller phải phân loại — **không** import lại tên cũ, hãy chọn overview hay content theo bề mặt.

- [ ] **Step 8: Chạy test**

```bash
npx vitest run src/lib/course-access.test.ts src/utils/get-course-player.test.ts src/utils/get-course-overview.test.ts 2>&1 | tail -20
```

Expected: PASS. Test cũ nào assert "được mời xem được nội dung" là **đang khoá lỗ hổng lại** ⇒ sửa kỳ vọng, và thêm một test đối chứng cho role teacher.

- [ ] **Step 9: Commit**

```bash
npx prettier --write src/lib/course-access.ts src/lib/course-access.test.ts src/utils/get-course-player.ts src/utils/get-course-overview.ts src/app/api/modules/\[id\]/route.ts src/app/api/modules/\[id\]/unlock/route.ts
git add -A
git commit -m "fix(access): va lo moi-la-xem-tron-khoa PRIVATE; giao vien duoc moi van xem duoc"
```

---

## Task 8: Xoá công thức ghế cũ (cửa sổ 30 ngày)

**Files:**

- Modify: `src/app/api/courses/[id]/enroll/route.ts` (xoá `:55-129`)
- Modify: `src/lib/usage-metering.ts`
- Modify: `src/app/courses/components/overview/EnrollCta.tsx`
- Test: `src/app/api/courses/[id]/enroll/route.test.ts` (**viết lại**), `src/lib/usage-metering.test.ts` (**viết lại**)

**Interfaces:**

- Consumes: `getSeatStatus` (Task 3).
- Produces: `countActiveStudents` và `claimActiveStudentWarning` **bị xoá**; `UsageSummary` bỏ trường `activeStudents`, thêm `seats: UsageLine`, `perClassLimit: number`, `periodLearners: number`, `bonusSeats: number`, `bonusExpiresAt: Date | null`.

- [ ] **Step 1: Viết lại `enroll/route.test.ts`**

~15 test cũ bám vào khối sức chứa sắp xoá. Bộ mới phải chứng minh:

```ts
it("ghi danh tự do KHÔNG kiểm sức chứa — lớp OPEN không có trần", async () => {
  // khóa PUBLIC, đã có 10000 ghi danh
  prismaMock.enrollment.count.mockResolvedValue(10000);
  // ... gọi POST
  // Expected: 201, và enrollment.count KHÔNG được gọi để gate
});

it("ghi danh tự do luôn vào lớp OPEN của khóa", async () => {
  // Expected: create/upsert với classId = openClassId
});

it("ghi danh lại KHÔNG đá học viên ra khỏi lớp MANAGED (update rỗng)", async () => {
  // Expected: upsert được gọi với update: {}
});

it("giáo viên (role teacher) vẫn bị assertLearner chặn 403", async () => {
  /* … */
});

it("khóa PRIVATE: người được mời ghi danh ĐƯỢC (canView = overview)", async () => {
  /* … */
});

it("khóa DRAFT: người ngoài ⇒ 404", async () => {
  /* … */
});

it("không còn thông báo cảnh báo 80%/100% cho chủ khóa", async () => {
  // Expected: createTransactionalNotification không được gọi ở đường POST
});
```

Giữ nguyên toàn bộ describe cho `DELETE` (tự huỷ ghi danh + staff removal) — task này không đụng tới.

- [ ] **Step 2: Chạy, xác nhận ĐỎ**

```bash
npx vitest run "src/app/api/courses/[id]/enroll/route.test.ts"
```

Expected: FAIL — route vẫn còn khối gate.

- [ ] **Step 3: Xoá khối sức chứa trong `enroll/route.ts`**

Thay toàn bộ từ `if (!already) {` đến hết `}` (dòng 55-129) bằng: **không gì cả**. Rồi xoá các import không còn dùng: `getLimitForTier`, `claimActiveStudentWarning`, `countActiveStudents`, `effectiveTier`, `FEATURES`. Giữ `createTransactionalNotification` (nhánh DELETE vẫn dùng).

Phần còn lại của `POST` trở thành:

```ts
// Ghi danh tự do luôn rơi vào lớp OPEN ("học tự do") của khóa và **luôn miễn
// phí**: ghế chỉ bị tiêu khi giáo viên nhận học viên vào lớp MANAGED, hoặc khi
// học viên chấp nhận lời mời vào lớp (§5.1). Tiền gắn với DỊCH VỤ (roster, sổ
// điểm, chấm bài), không gắn với VISIBILITY (Đ3).
//
// Phải giải TRƯỚC mọi transaction — getOrCreateOpenClass mở transaction riêng.
const openClassId = await getOrCreateOpenClass(courseId);

const enrollment = await prisma.enrollment.upsert({
  where: { userId_courseId: { userId: user.id, courseId } },
  // `update: {}` cố ý rỗng: ghi danh lại KHÔNG được đổi lớp của học viên đang
  // ở trong một lớp MANAGED — nếu không, mỗi lần bấm lại nút ghi danh sẽ đá
  // họ ra khỏi lớp thật về lớp học tự do.
  update: {},
  create: { userId: user.id, courseId, classId: openClassId, classJoinedAt: new Date() },
  select: enrollmentSelect,
});
return jsonOk(enrollment, 201);
```

Cũng xoá luôn phép đọc `already` (không còn dùng) và phép đọc `course` cho ownerTier.

- [ ] **Step 4: Xoá hai hàm trong `usage-metering.ts` và đổi `UsageSummary`**

Xoá `countActiveStudents` (dòng 36-47) và `claimActiveStudentWarning` (dòng 190-214). Xoá import `activeSince` khỏi `usage-metering-core`. Trong `getUsageSummary`, thay khối `activeStudents` bằng dữ liệu từ `getSeatStatus`:

```ts
import { getSeatStatus } from "@/lib/class-seats";

export interface UsageSummary {
  /** Ghế đang dùng = học viên trong các lớp MANAGED đang mở (Đ4). */
  seats: UsageLine;
  /** Trần cho MỘT lớp (đã cộng ngoại lệ nếu còn hạn). */
  perClassLimit: number;
  /** Lượt học viên trong kỳ thanh toán — CHỈ HIỂN THỊ, không chặn (Đ5). */
  periodLearners: number;
  bonusSeats: number;
  bonusExpiresAt: Date | null;
  bandwidthGb: UsageLine;
  storageMb: UsageLine;
  period: string;
}
```

và trong thân hàm gọi `getSeatStatus(ownerId, now)` thay cho `countActiveStudents` + hai `getLimitForTier` liên quan tới học sinh.

**Giữ nguyên** `OwnerUsage.activeNotifiedPct` (cột còn đó, chỉ ngừng ghi) — bỏ cột là một migration không cần thiết.

- [ ] **Step 5: Sửa `EnrollCta.tsx`**

Dòng 154-157: nhánh `403 → t("courses.overview.classFull")` giờ là **code chết cho sức chứa** — ghi danh tự do không còn 403 vì hết ghế. Nhưng 403 vẫn xảy ra vì role (giáo viên không học được, D-150). Đổi thành:

```ts
// 403 ở đây chỉ còn nghĩa "vai trò không được ghi danh" (giáo viên soạn bài,
// không học — D-150). Sức chứa KHÔNG còn chặn ghi danh tự do: ghế chỉ bị
// tiêu khi được nhận vào lớp MANAGED (§5.1).
setError(
  res.status === 403 ? t("courses.overview.enrollRoleBlocked") : t("courses.overview.enrollFailed"),
);
```

Thêm khoá i18n `courses.overview.enrollRoleBlocked` vi + en. **Giữ** khoá `classFull` (Task 17 dùng lại cho panel nhận vào lớp) — kiểm bằng `npm run check:i18n` nếu có script đó, nếu không thì grep.

- [ ] **Step 6: Chạy test + build**

```bash
npx vitest run "src/app/api/courses/[id]/enroll/route.test.ts" src/lib/usage-metering.test.ts 2>&1 | tail -20
npm run build 2>&1 | tail -20
```

Expected: PASS + build xanh. Build sẽ chỉ ra mọi nơi còn đọc `UsageSummary.activeStudents` (ít nhất `src/app/teach/usage/UsagePanel.tsx` — Task 18 xử lý; ở task này chỉ cần sửa tối thiểu để build xanh, đổi nhãn đầy đủ ở Task 18).

- [ ] **Step 7: Commit**

```bash
npx prettier --write src/app/api/courses/\[id\]/enroll/route.ts src/lib/usage-metering.ts src/app/courses/components/overview/EnrollCta.tsx
git add -A
git commit -m "refactor(seats): bo cua so 30 ngay, ghi danh tu do khong ton ghe"
```

---

## Task 9: Route lớp — CRUD + members + reset-progress

**Files:**

- Modify: `src/lib/validation.ts`
- Create: `src/app/api/courses/[id]/classes/route.ts` (+ `.test.ts`)
- Create: `src/app/api/classes/[id]/route.ts` (+ `.test.ts`)
- Create: `src/app/api/classes/[id]/members/route.ts` (+ `.test.ts`)
- Create: `src/app/api/classes/[id]/members/[userId]/route.ts` (+ `.test.ts`)
- Create: `src/app/api/classes/[id]/reset-progress/route.ts` (+ `.test.ts`)

**Interfaces:**

- Consumes: Task 4 (`listClasses`, `resolveClassForCourse`), Task 5, Task 6.
- Produces: `classCreateSchema`, `classUpdateSchema`, `classEndSchema`, `classMembersSchema`, `classResetProgressSchema`; helper `resolveClassCourse(classId)`.

- [ ] **Step 1: Thêm schema vào `src/lib/validation.ts`**

Đặt sau `courseInviteSchema`:

```ts
// ─── Lớp học (Class, pha 2) ─────────────────────────────────────────────────
export const SCHEDULE_ANCHORS = ["CLASS_START", "ENROLLMENT"] as const;

export const classCreateSchema = z.object({
  title: z.string().trim().min(1, "title is required").max(120),
  note: z.string().trim().max(2000).nullable().optional(),
  startsAt: z.coerce.date().nullable().optional(),
  endsAt: z.coerce.date().nullable().optional(),
  anchor: z.enum(SCHEDULE_ANCHORS).optional(),
});

// PATCH: chỉ field thực sự gửi lên mới được ghi. KHÔNG có `status` ở đây — kết
// thúc lớp đi qua `classEndSchema` vì nó kéo theo chuyển ghi danh + đóng lịch sử.
export const classUpdateSchema = classCreateSchema.partial();

export const classEndSchema = z.object({
  status: z.literal("ENDED"),
  mode: z.enum(["review", "remove"]).default("review"),
});

// Nhận học viên vào lớp: userIds (từ panel "Học tự do") và/hoặc emails (ô nhập).
// Phải có ít nhất một trong hai, và tổng không quá 200 mỗi lượt.
export const classMembersSchema = z
  .object({
    userIds: z.array(z.string().min(1)).max(200).optional(),
    emails: z.array(z.string().trim().toLowerCase().email()).max(200).optional(),
  })
  .refine((v) => (v.userIds?.length ?? 0) + (v.emails?.length ?? 0) > 0, {
    message: "userIds or emails is required",
  });

export const classResetProgressSchema = z.object({
  userId: z.string().min(1),
});
```

- [ ] **Step 2: Viết test đỏ cho `POST /api/courses/[id]/classes`**

```ts
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../../test/prisma-mock";

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));
vi.mock("@/lib/auth", async () => {
  const actual = await vi.importActual<typeof import("@/lib/auth")>("@/lib/auth");
  return { ...actual, requirePermission: vi.fn(), requireAuth: vi.fn() };
});
vi.mock("@/lib/class-lifecycle", () => ({ createManagedClass: vi.fn() }));
vi.mock("@/lib/class-roster", () => ({ listClasses: vi.fn() }));

import { AuthError, requirePermission } from "@/lib/auth";
import { createManagedClass } from "@/lib/class-lifecycle";
import { listClasses } from "@/lib/class-roster";
import { GET, POST } from "./route";

const req = (body?: unknown) =>
  new Request("http://x/api/courses/c1/classes", {
    method: body ? "POST" : "GET",
    ...(body ? { body: JSON.stringify(body) } : {}),
  }) as never;
const params = { params: Promise.resolve({ id: "c1" }) };

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  vi.mocked(requirePermission).mockResolvedValue({ user: { id: "t1", role: "teacher" } } as never);
  prismaMock.course.findUnique.mockResolvedValue({ id: "c1", ownerId: "t1" });
});

describe("POST /api/courses/[id]/classes — 4 vai (D-213)", () => {
  it("CHỦ KHÓA tạo được lớp", async () => {
    vi.mocked(createManagedClass).mockResolvedValue({ id: "cls1" });
    const res = await POST(req({ title: "Lớp sáng" }), params);
    expect(res.status).toBe(201);
    expect((await res.json()).data.id).toBe("cls1");
  });

  it("TRỢ GIẢNG ACCEPTED tạo được lớp (requirePermission dùng courseId, team-aware)", async () => {
    vi.mocked(requirePermission).mockResolvedValue({
      user: { id: "co1", role: "teacher" },
    } as never);
    vi.mocked(createManagedClass).mockResolvedValue({ id: "cls2" });
    const res = await POST(req({ title: "Lớp chiều" }), params);
    expect(res.status).toBe(201);
    expect(requirePermission).toHaveBeenCalledWith(expect.anything(), "create", "class", {
      courseId: "c1",
    });
  });

  it("ADMIN tạo được lớp", async () => {
    vi.mocked(requirePermission).mockResolvedValue({ user: { id: "a1", role: "admin" } } as never);
    vi.mocked(createManagedClass).mockResolvedValue({ id: "cls3" });
    expect((await POST(req({ title: "X" }), params)).status).toBe(201);
  });

  it("HỌC VIÊN ⇒ 403", async () => {
    vi.mocked(requirePermission).mockRejectedValue(new AuthError(403, "nope"));
    expect((await POST(req({ title: "X" }), params)).status).toBe(403);
  });

  it("khóa không tồn tại ⇒ 404 trước cả phép gác quyền", async () => {
    prismaMock.course.findUnique.mockResolvedValue(null);
    expect((await POST(req({ title: "X" }), params)).status).toBe(404);
  });

  it("title rỗng ⇒ 400 (zod)", async () => {
    expect((await POST(req({ title: "  " }), params)).status).toBe(400);
  });

  it("đã có lớp MANAGED ACTIVE ⇒ 409 CLASS_ACTIVE_EXISTS", async () => {
    const { DomainError } = await import("@/lib/domain-error");
    vi.mocked(createManagedClass).mockRejectedValue(new DomainError("CLASS_ACTIVE_EXISTS", 409));
    const res = await POST(req({ title: "X" }), params);
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe("CLASS_ACTIVE_EXISTS");
  });
});

describe("GET /api/courses/[id]/classes", () => {
  it("trả danh sách lớp cho nhóm giảng dạy", async () => {
    vi.mocked(listClasses).mockResolvedValue([
      {
        id: "cls1",
        kind: "MANAGED",
        status: "ACTIVE",
        title: "A",
        startsAt: null,
        endsAt: null,
        seatCount: 3,
      },
    ]);
    const res = await GET(req(), params);
    expect(res.status).toBe(200);
    expect((await res.json()).data).toHaveLength(1);
  });

  it("HỌC VIÊN ⇒ 403 (danh sách lớp là dữ liệu quản lý)", async () => {
    vi.mocked(requirePermission).mockRejectedValue(new AuthError(403, "nope"));
    expect((await GET(req(), params)).status).toBe(403);
  });
});
```

- [ ] **Step 3: Chạy, xác nhận ĐỎ**

```bash
npx vitest run "src/app/api/courses/[id]/classes/route.test.ts"
```

Expected: FAIL — không resolve được `./route`.

- [ ] **Step 4: Viết `src/app/api/courses/[id]/classes/route.ts`**

```ts
import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requirePermission } from "@/lib/auth";
import { createManagedClass } from "@/lib/class-lifecycle";
import { listClasses } from "@/lib/class-roster";
import { prisma } from "@/lib/prisma";
import { classCreateSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// ─── GET /api/courses/[id]/classes ────────────────────────────────────────────
// Danh sách lớp của một khóa (đã sort: MANAGED ACTIVE → MANAGED ENDED mới nhất
// trước → OPEN). Dữ liệu quản lý ⇒ gác như một phép GHI, không phải "read" —
// `requirePermission` cho `read` là công khai.
export async function GET(req: NextRequest, { params }: Params) {
  try {
    const { id: courseId } = await params;
    const course = await prisma.course.findUnique({
      where: { id: courseId },
      select: { id: true },
    });
    if (!course) return jsonError(404, "Course not found");

    await requirePermission(req, "update", "class", { courseId });
    return jsonOk(await listClasses(courseId));
  } catch (error) {
    return handleApiError(error, "GET /api/courses/[id]/classes");
  }
}

// ─── POST /api/courses/[id]/classes ───────────────────────────────────────────
// Tạo lớp MANAGED. Tối đa 1 lớp MANAGED đang ACTIVE mỗi khóa ở pha 2 (409 nếu
// vượt). Chủ khóa + trợ giảng ACCEPTED + admin (§5.8) — `{ courseId }` là
// team-aware, không `requireOwner`.
export async function POST(req: NextRequest, { params }: Params) {
  try {
    const { id: courseId } = await params;
    const course = await prisma.course.findUnique({
      where: { id: courseId },
      select: { id: true },
    });
    if (!course) return jsonError(404, "Course not found");

    const ctx = await requirePermission(req, "create", "class", { courseId });
    const body = classCreateSchema.parse(await req.json());

    const created = await createManagedClass({
      courseId,
      title: body.title,
      note: body.note ?? null,
      startsAt: body.startsAt ?? null,
      endsAt: body.endsAt ?? null,
      anchor: body.anchor,
      createdById: ctx.user?.id as string,
    });
    return jsonOk(created, 201);
  } catch (error) {
    return handleApiError(error, "POST /api/courses/[id]/classes");
  }
}
```

- [ ] **Step 5: Helper dùng chung cho mọi route `/api/classes/[id]/*` (S4)**

Create `src/lib/class-route-guard.ts`:

```ts
import "server-only";
import { DomainError } from "@/lib/domain-error";
import { prisma } from "@/lib/prisma";

/**
 * S4 — chống IDOR. Mọi route `/api/classes/[id]/*` phải **giải `courseId` TỪ
 * `classId`** rồi mới gọi `requirePermission({ courseId })`. Nếu authorize theo
 * một `courseId` do client gửi mà đọc/ghi theo `classId` cũng do client gửi thì
 * giáo viên khóa A tác động được lên lớp của khóa B.
 */
export async function resolveClassCourse(classId: string): Promise<{ courseId: string }> {
  const row = await prisma.class.findUnique({
    where: { id: classId },
    select: { courseId: true },
  });
  if (!row) throw new DomainError("CLASS_NOT_FOUND", 404);
  return row;
}
```

Test `src/lib/class-route-guard.test.ts`: lớp tồn tại ⇒ trả `courseId`; lớp không tồn tại ⇒ `DomainError` 404.

- [ ] **Step 6: Viết `src/app/api/classes/[id]/route.ts`**

```ts
import type { NextRequest } from "next/server";
import { handleApiError, jsonOk } from "@/lib/api-helpers";
import { requirePermission } from "@/lib/auth";
import { deleteClass, endClass, updateClass } from "@/lib/class-lifecycle";
import { resolveClassCourse } from "@/lib/class-route-guard";
import { classEndSchema, classUpdateSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// ─── PATCH /api/classes/[id] ──────────────────────────────────────────────────
// Hai việc trong một verb, phân biệt bằng có `status` hay không:
//   { status: "ENDED", mode }         → kết thúc lớp (chuyển ghi danh + đóng lịch sử)
//   { title?, note?, startsAt?, … }   → sửa thông tin
// Lớp OPEN không bao giờ sửa/kết thúc được → 403 (từ class-lifecycle).
export async function PATCH(req: NextRequest, { params }: Params) {
  try {
    const { id: classId } = await params;
    const { courseId } = await resolveClassCourse(classId);
    await requirePermission(req, "update", "class", { courseId });

    const body = await req.json();
    if (body && typeof body === "object" && "status" in body) {
      const { mode } = classEndSchema.parse(body);
      return jsonOk(await endClass(classId, mode));
    }
    await updateClass(classId, classUpdateSchema.parse(body));
    return jsonOk({ updated: true });
  } catch (error) {
    return handleApiError(error, "PATCH /api/classes/[id]");
  }
}

// ─── DELETE /api/classes/[id] ─────────────────────────────────────────────────
// Chỉ xoá được lớp CHƯA có ClassMembership (409 nếu đã có) — lịch sử tham gia là
// dữ liệu tính tiền. Lớp OPEN → 403.
export async function DELETE(req: NextRequest, { params }: Params) {
  try {
    const { id: classId } = await params;
    const { courseId } = await resolveClassCourse(classId);
    await requirePermission(req, "delete", "class", { courseId });
    await deleteClass(classId);
    return jsonOk({ deleted: true });
  } catch (error) {
    return handleApiError(error, "DELETE /api/classes/[id]");
  }
}
```

Test phải phủ: 4 vai × (PATCH sửa / PATCH kết thúc / DELETE); lớp OPEN ⇒ 403; lớp ENDED kết thúc lại ⇒ 409; lớp có lịch sử xoá ⇒ 409; `classId` không tồn tại ⇒ 404; **`mode` mặc định là `review`** khi body chỉ có `{status:"ENDED"}`.

- [ ] **Step 7: Viết `src/app/api/classes/[id]/members/route.ts`**

```ts
import type { NextRequest } from "next/server";
import { handleApiError, jsonOk } from "@/lib/api-helpers";
import { requirePermission } from "@/lib/auth";
import { admitToClass } from "@/lib/class-lifecycle";
import { resolveClassCourse } from "@/lib/class-route-guard";
import { createTransactionalNotification } from "@/lib/notifications";
import { prisma } from "@/lib/prisma";
import { classMembersSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// ─── POST /api/classes/[id]/members ───────────────────────────────────────────
// Nhận học viên vào lớp — MỘT trong hai chỗ TIÊU GHẾ (§5.1).
//
// Tự rẽ theo email (§5.4):
//   đã có tài khoản (role student/admin) → nhận vào lớp ngay, TIÊU GHẾ
//   là tài khoản giáo viên               → rejected (S7: assertLearner cấm họ học)
//   chưa có tài khoản                    → ClassInvite PENDING, CHƯA tiêu ghế
//
// Ghế chỉ bị tiêu khi CHẤP NHẬN, không phải khi MỜI — nếu không, giáo viên "giữ
// chỗ" bằng 200 lời mời không ai nhận và trần thành vô nghĩa.
export async function POST(req: NextRequest, { params }: Params) {
  try {
    const { id: classId } = await params;
    const { courseId } = await resolveClassCourse(classId);
    const ctx = await requirePermission(req, "create", "class", { courseId });
    const body = classMembersSchema.parse(await req.json());

    const emails = body.emails ?? [];
    const known = emails.length
      ? await prisma.user.findMany({
          where: { email: { in: emails } },
          select: { id: true, email: true, role: true },
        })
      : [];

    const rejected = known
      .filter((u) => u.role === "teacher")
      .map((u) => ({ email: u.email, reason: "TEACHER_ACCOUNT" as const }));
    const fromEmails = known.filter((u) => u.role !== "teacher").map((u) => u.id);
    const knownEmails = new Set(known.map((u) => u.email));
    const unknownEmails = emails.filter((e) => !knownEmails.has(e));

    const result = await admitToClass({
      classId,
      userIds: [...(body.userIds ?? []), ...fromEmails],
      actorId: ctx.user?.id as string,
    });

    // Lời mời cho email chưa có tài khoản — tạo SAU khi phép kiểm ghế đã đi qua,
    // để một lô bị chặn vì hết ghế không để lại lời mời rác.
    for (const email of unknownEmails) {
      await prisma.classInvite.upsert({
        where: { classId_email: { classId, email } },
        update: { status: "PENDING", respondedAt: null, invitedById: ctx.user?.id ?? null },
        create: { classId, courseId, email, invitedById: ctx.user?.id ?? null },
      });
    }

    // Thông báo cho từng em được nhận. Best-effort: một thông báo lỗi không được
    // làm hỏng việc nhận lớp đã commit.
    const course = await prisma.course.findUnique({
      where: { id: courseId },
      select: { title: true, slug: true },
    });
    for (const userId of result.admitted) {
      try {
        await createTransactionalNotification({
          userId,
          title: "Bạn đã được thêm vào lớp",
          body: `Bạn đã được thêm vào một lớp của khóa "${course?.title ?? ""}".`,
          ctaUrl: course ? `/courses/${course.slug}/learn` : "/my-learning",
          icon: "GroupsOutlined",
          data: { courseId, classId },
          createdBy: ctx.user?.id ?? null,
        });
      } catch (err) {
        console.error("[class:members] student notification failed:", err);
      }
    }

    return jsonOk({ ...result, invited: unknownEmails, rejected });
  } catch (error) {
    return handleApiError(error, "POST /api/classes/[id]/members");
  }
}
```

Test phải phủ: 4 vai; email của tài khoản teacher ⇒ `rejected` chứ không nổ (S7); email chưa có tài khoản ⇒ `invited` + `classInvite.upsert`; hết ghế ⇒ 403 `FEATURE_LOCKED` kèm `limit`/`current` **và không có lời mời nào được tạo**; lớp ENDED ⇒ 409; `classId` khóa khác ⇒ vẫn authorize theo `courseId` đã giải (không rò).

- [ ] **Step 8: Viết `src/app/api/classes/[id]/members/[userId]/route.ts`**

```ts
import type { NextRequest } from "next/server";
import { handleApiError, jsonOk } from "@/lib/api-helpers";
import { requirePermission } from "@/lib/auth";
import { removeFromClass } from "@/lib/class-lifecycle";
import { resolveClassCourse } from "@/lib/class-route-guard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string; userId: string }> };

// ─── DELETE /api/classes/[id]/members/[userId] ────────────────────────────────
// GỠ KHỎI LỚP ≠ HỦY GHI DANH. Ở đây học viên chuyển về lớp OPEN: VẪN xem lại được
// bài, mất chấm bài / roster / thông báo lớp, ghế trả về ngay. Muốn xoá hẳn quyền
// xem thì dùng `DELETE /api/courses/[id]/enroll?userId=`.
// Chứng chỉ đã cấp KHÔNG bị thu hồi (§13.8 luật 7).
export async function DELETE(req: NextRequest, { params }: Params) {
  try {
    const { id: classId, userId } = await params;
    const { courseId } = await resolveClassCourse(classId);
    await requirePermission(req, "delete", "class", { courseId });
    return jsonOk(await removeFromClass({ classId, userId }));
  } catch (error) {
    return handleApiError(error, "DELETE /api/classes/[id]/members/[userId]");
  }
}
```

Test: 4 vai; người không ở trong lớp ⇒ `{removed:false}` 200 (idempotent); lớp OPEN ⇒ 403.

- [ ] **Step 9: Viết `src/app/api/classes/[id]/reset-progress/route.ts`**

```ts
import type { NextRequest } from "next/server";
import { logAdminAction } from "@/lib/admin-audit";
import { handleApiError, jsonOk } from "@/lib/api-helpers";
import { requirePermission } from "@/lib/auth";
import { resetLearnerProgress } from "@/lib/class-lifecycle";
import { resolveClassCourse } from "@/lib/class-route-guard";
import { prisma } from "@/lib/prisma";
import { classResetProgressSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// ─── POST /api/classes/[id]/reset-progress ────────────────────────────────────
// "Đặt lại tiến độ" cho một học viên (Đ11) — công tắc TÁCH RIÊNG khỏi "đặt lại mốc
// lịch". Xoá LessonProgress + QuizAttempt + ModuleUnlock + bỏ dấu tốt nghiệp;
// GIỮ Submission (hồ sơ) + LessonNote + Certificate. Audited: nó phá dữ liệu học tập.
//
// Khác `POST /api/admin/courses/[id]/reset-progress` (admin-only, chỉ xoá
// LessonProgress, có scope theo lessonId) — đó là công cụ hẹp hơn, giữ nguyên.
export async function POST(req: NextRequest, { params }: Params) {
  try {
    const { id: classId } = await params;
    const { courseId } = await resolveClassCourse(classId);
    const ctx = await requirePermission(req, "delete", "class", { courseId });
    const { userId } = classResetProgressSchema.parse(await req.json());

    const result = await resetLearnerProgress({ courseId, userId });

    const target = await prisma.user.findUnique({
      where: { id: userId },
      select: { email: true },
    });
    await logAdminAction({
      actor: { id: ctx.user?.id as string, email: ctx.user?.email as string },
      action: "class.progress.reset",
      resource: "class",
      targetId: userId,
      targetLabel: target?.email ?? null,
      detail: { courseId, classId, ...result },
    });

    return jsonOk(result);
  } catch (error) {
    return handleApiError(error, "POST /api/classes/[id]/reset-progress");
  }
}
```

Test: 4 vai; ghi audit đúng `action`/`resource`; `userId` thiếu ⇒ 400.

- [ ] **Step 10: Chạy toàn bộ test của task + build**

```bash
npx vitest run "src/app/api/courses/[id]/classes" "src/app/api/classes" src/lib/class-route-guard.test.ts 2>&1 | tail -25
npm run build 2>&1 | tail -20
```

Expected: PASS + build xanh.

- [ ] **Step 11: Commit**

```bash
npx prettier --write src/lib/validation.ts src/lib/class-route-guard.ts src/lib/class-route-guard.test.ts "src/app/api/courses/[id]/classes/route.ts" "src/app/api/classes"
git add -A
git commit -m "feat(api): route vong doi lop + nhan/go hoc vien + dat lai tien do"
```

---

## Task 10: Route `ClassInvite` (S7 — ba bẫy)

**Files:**

- Modify: `src/lib/validation.ts` (thêm `classInviteCreateSchema`)
- Create: `src/app/api/classes/[id]/invites/route.ts` (+ `.test.ts`)
- Create: `src/app/api/class-invites/route.ts` (+ `.test.ts`)
- Create: `src/app/api/class-invites/[id]/route.ts` (+ `.test.ts`)
- Create: `src/app/api/class-invites/[id]/accept/route.ts` (+ `.test.ts`)
- Create: `src/app/api/class-invites/[id]/decline/route.ts` (+ `.test.ts`)

**Interfaces:**

- Consumes: `assertSeatsAvailable`, `withSerializableRetry` (Task 3).
- Produces: `acceptClassInvite(inviteId: string, user: { id: string; email: string; role: string }): Promise<{ classId: string; courseId: string }>` trong `src/lib/class-invite-service.ts`.

- [ ] **Step 1: Viết test đỏ cho `acceptClassInvite` (ba bẫy S7)**

Create `src/lib/class-invite-service.test.ts`:

```ts
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../test/prisma-mock";

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));
vi.mock("@/lib/class-seats", () => ({
  assertSeatsAvailable: vi.fn(),
  withSerializableRetry: vi.fn((fn: () => unknown) => fn()),
}));

import { assertSeatsAvailable } from "@/lib/class-seats";
import { acceptClassInvite } from "./class-invite-service";

const student = { id: "u1", email: "s@x.com", role: "student" };
const teacher = { id: "u2", email: "t@x.com", role: "teacher" };

const invite = {
  id: "inv1",
  classId: "cls1",
  courseId: "c1",
  email: "s@x.com",
  status: "PENDING",
  class: {
    kind: "MANAGED",
    status: "ACTIVE",
    course: {
      ownerId: "own1",
      owner: { tier: "premium", tierExpiresAt: null, bonusSeats: 0, bonusSeatsExpiresAt: null },
    },
  },
};

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  prismaMock.classInvite.findUnique.mockResolvedValue(invite);
  prismaMock.enrollment.findUnique.mockResolvedValue(null);
});

describe("acceptClassInvite", () => {
  it("học viên chấp nhận ⇒ tạo Enrollment vào lớp + ClassMembership + đóng lời mời", async () => {
    expect(await acceptClassInvite("inv1", student)).toEqual({ classId: "cls1", courseId: "c1" });
    expect(prismaMock.enrollment.upsert).toHaveBeenCalled();
    expect(prismaMock.classMembership.create).toHaveBeenCalledWith({
      data: { classId: "cls1", courseId: "c1", ownerId: "own1", userId: "u1" },
    });
    expect(prismaMock.classInvite.update).toHaveBeenCalledWith({
      where: { id: "inv1" },
      data: { status: "ACCEPTED", respondedAt: expect.any(Date) },
    });
  });

  it("S7a: tài khoản GIÁO VIÊN chấp nhận ⇒ 403, KHÔNG tạo Enrollment (D-150)", async () => {
    prismaMock.classInvite.findUnique.mockResolvedValue({ ...invite, email: "t@x.com" });
    const err = await acceptClassInvite("inv1", teacher).catch((e) => e);
    expect(err.status).toBe(403);
    expect(prismaMock.enrollment.upsert).not.toHaveBeenCalled();
  });

  it("S7b: KHÔNG đòi quyền xem khóa — chính lời mời là giấy phép", async () => {
    // Khóa PRIVATE, người này KHÔNG có CourseInvite. Vẫn phải nhận được.
    await expect(acceptClassInvite("inv1", student)).resolves.toBeTruthy();
    // Không hề gọi getCourseViewAccess — không import nó ở đây là bằng chứng đủ.
  });

  it("email lời mời KHÁC email người đang đăng nhập ⇒ 403", async () => {
    const err = await acceptClassInvite("inv1", { ...student, email: "other@x.com" }).catch(
      (e) => e,
    );
    expect(err.status).toBe(403);
  });

  it("lời mời đã ACCEPTED ⇒ 409, không tiêu ghế lần hai", async () => {
    prismaMock.classInvite.findUnique.mockResolvedValue({ ...invite, status: "ACCEPTED" });
    const err = await acceptClassInvite("inv1", student).catch((e) => e);
    expect(err.status).toBe(409);
    expect(assertSeatsAvailable).not.toHaveBeenCalled();
  });

  it("lớp đã ENDED ⇒ 409", async () => {
    prismaMock.classInvite.findUnique.mockResolvedValue({
      ...invite,
      class: { ...invite.class, status: "ENDED" },
    });
    expect((await acceptClassInvite("inv1", student).catch((e) => e)).status).toBe(409);
  });

  it("hết ghế ⇒ lỗi từ assertSeatsAvailable với asStudent:true (403 TRƠN, không upsell)", async () => {
    vi.mocked(assertSeatsAvailable).mockRejectedValue(
      Object.assign(new Error("full"), { status: 403 }),
    );
    await expect(acceptClassInvite("inv1", student)).rejects.toBeTruthy();
    expect(assertSeatsAvailable).toHaveBeenCalledWith(
      expect.objectContaining({ asStudent: true, adding: 1 }),
    );
    expect(prismaMock.enrollment.upsert).not.toHaveBeenCalled();
  });

  it("đã ở trong lớp rồi ⇒ đóng lời mời, KHÔNG tiêu ghế thêm", async () => {
    prismaMock.enrollment.findUnique.mockResolvedValue({ id: "e1", classId: "cls1" });
    await acceptClassInvite("inv1", student);
    expect(assertSeatsAvailable).toHaveBeenCalledWith(expect.objectContaining({ adding: 0 }));
    expect(prismaMock.classInvite.update).toHaveBeenCalled();
  });

  it("lời mời không tồn tại ⇒ 404", async () => {
    prismaMock.classInvite.findUnique.mockResolvedValue(null);
    expect((await acceptClassInvite("nope", student).catch((e) => e)).status).toBe(404);
  });
});
```

- [ ] **Step 2: Chạy, xác nhận ĐỎ**

```bash
npx vitest run src/lib/class-invite-service.test.ts
```

Expected: FAIL — không resolve được `./class-invite-service`.

- [ ] **Step 3: Viết `src/lib/class-invite-service.ts`**

```ts
import "server-only";
import { assertSeatsAvailable, withSerializableRetry } from "@/lib/class-seats";
import { DomainError } from "@/lib/domain-error";
import { prisma } from "@/lib/prisma";
import { effectiveTier } from "@/lib/subscription-core";

/**
 * Học viên chấp nhận lời mời vào lớp — chỗ TIÊU GHẾ thứ hai (§5.1).
 *
 * Ba bẫy của S7, cả ba đều là bug nếu bỏ sót:
 *
 * 1. **Phải chặn role `teacher`.** `assertLearner` cấm giáo viên ghi danh (D-150);
 *    nếu đường này không chặn thì nó tạo ra đúng cái `Enrollment` mà cả hệ thống
 *    còn lại giả định không tồn tại.
 * 2. **KHÔNG đi qua `getCourseViewAccess.canView`.** Người được mời vào lớp của
 *    khóa PRIVATE chưa có `CourseInvite` sẽ bị 404 — chính lời mời LÀ giấy phép,
 *    không phải điều kiện. Đó là lý do file này không import `course-access`.
 * 3. **Hết ghế thì `403` TRƠN, không upsell** (`asStudent: true`, §5.3): học viên
 *    không sửa được gói của giáo viên.
 */
export async function acceptClassInvite(
  inviteId: string,
  user: { id: string; email: string; role: string },
): Promise<{ classId: string; courseId: string }> {
  const invite = (await prisma.classInvite.findUnique({
    where: { id: inviteId },
    select: {
      id: true,
      classId: true,
      courseId: true,
      email: true,
      status: true,
      class: {
        select: {
          kind: true,
          status: true,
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
        },
      },
    },
  })) as {
    id: string;
    classId: string;
    courseId: string;
    email: string;
    status: string;
    class: {
      kind: string;
      status: string;
      course: {
        ownerId: string | null;
        owner: {
          tier: string | null;
          tierExpiresAt: Date | null;
          bonusSeats: number;
          bonusSeatsExpiresAt: Date | null;
        } | null;
      };
    };
  } | null;

  if (!invite) throw new DomainError("CLASS_INVITE_NOT_FOUND", 404);
  // Giáo viên soạn bài, không học (D-150) — chặn TRƯỚC mọi thứ khác.
  if (user.role === "teacher") throw new DomainError("TEACHERS_CANNOT_ENROLL", 403);
  if (invite.email !== user.email) throw new DomainError("CLASS_INVITE_NOT_YOURS", 403);
  if (invite.status !== "PENDING") throw new DomainError("CLASS_INVITE_ALREADY_ANSWERED", 409);
  if (invite.class.kind === "OPEN") throw new DomainError("CLASS_OPEN_IMMUTABLE", 403);
  if (invite.class.status === "ENDED") throw new DomainError("CLASS_ALREADY_ENDED", 409);

  const now = new Date();
  const ownerTier = effectiveTier(
    invite.class.course.owner?.tier,
    invite.class.course.owner?.tierExpiresAt,
    now,
  );

  return withSerializableRetry(() =>
    prisma.$transaction(
      async (tx) => {
        const existing = await tx.enrollment.findUnique({
          where: { userId_courseId: { userId: user.id, courseId: invite.courseId } },
          select: { id: true, classId: true },
        });
        const already = existing?.classId === invite.classId;

        await assertSeatsAvailable({
          ownerId: invite.class.course.ownerId,
          ownerTier,
          bonusSeats: invite.class.course.owner?.bonusSeats ?? 0,
          bonusExpiresAt: invite.class.course.owner?.bonusSeatsExpiresAt ?? null,
          classId: invite.classId,
          adding: already ? 0 : 1,
          asStudent: true,
          db: tx,
          now,
        });

        if (!already) {
          await tx.enrollment.upsert({
            where: { userId_courseId: { userId: user.id, courseId: invite.courseId } },
            update: { classId: invite.classId, classJoinedAt: now },
            create: {
              userId: user.id,
              courseId: invite.courseId,
              classId: invite.classId,
              classJoinedAt: now,
            },
          });
          await tx.classMembership.updateMany({
            where: {
              courseId: invite.courseId,
              userId: user.id,
              classId: { not: invite.classId },
              leftAt: null,
            },
            data: { leftAt: now },
          });
          await tx.classMembership.create({
            data: {
              classId: invite.classId,
              courseId: invite.courseId,
              ownerId: invite.class.course.ownerId,
              userId: user.id,
            },
          });
        }

        await tx.classInvite.update({
          where: { id: invite.id },
          data: { status: "ACCEPTED", respondedAt: now },
        });

        return { classId: invite.classId, courseId: invite.courseId };
      },
      { isolationLevel: "Serializable" },
    ),
  );
}
```

- [ ] **Step 4: Chạy, xác nhận XANH**

```bash
npx vitest run src/lib/class-invite-service.test.ts
```

Expected: PASS, 9 test.

- [ ] **Step 5: Thêm schema + 5 route**

`src/lib/validation.ts`:

```ts
export const classInviteCreateSchema = z.object({
  emails: z.array(z.string().trim().toLowerCase().email()).min(1).max(200),
});
```

`src/app/api/classes/[id]/invites/route.ts` — `GET` trả lời mời của lớp (gác `requirePermission(req,"update","class",{courseId})` sau `resolveClassCourse`); `POST` tạo/upsert `PENDING` cho từng email, **không tiêu ghế**.

`src/app/api/class-invites/route.ts` — `GET`: lời mời `PENDING` của **chính người đang đăng nhập** (`requireAuth`, lọc theo `email`), kèm `class.title` + `course.title`/`slug`. Không cần `requirePermission` (dữ liệu của chính họ).

`src/app/api/class-invites/[id]/route.ts` — `DELETE` thu hồi: `resolveClassCourse(invite.classId)` rồi `requirePermission(req,"delete","class",{courseId})`.

`src/app/api/class-invites/[id]/accept/route.ts`:

```ts
export async function POST(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const user = await requireAuth(req);
    const result = await acceptClassInvite(id, user);
    return jsonOk(result);
  } catch (error) {
    return handleApiError(error, "POST /api/class-invites/[id]/accept");
  }
}
```

`src/app/api/class-invites/[id]/decline/route.ts` — `requireAuth`, kiểm email khớp, đặt `status: "DECLINED"`, `respondedAt`. Không tiêu ghế, không tạo gì.

- [ ] **Step 6: Test 5 route (4 vai + các nhánh)**

Mỗi file route một `.test.ts`. Bắt buộc có:

- `accept`: học viên đúng email ⇒ 200; học viên khác email ⇒ 403; role teacher ⇒ 403; chưa đăng nhập ⇒ 401; lời mời đã trả lời ⇒ 409.
- `invites` POST: chủ khóa ⇒ 200; trợ giảng ⇒ 200; admin ⇒ 200; học viên ⇒ 403; **tạo lời mời KHÔNG gọi `assertSeatsAvailable`**.
- `class-invites` GET: chỉ trả lời mời của chính mình (không rò lời mời người khác).
- `decline`: đúng người ⇒ 200 và `status=DECLINED`; người khác ⇒ 403.

- [ ] **Step 7: Chạy + build + commit**

```bash
npx vitest run src/lib/class-invite-service.test.ts "src/app/api/class-invites" "src/app/api/classes/[id]/invites" 2>&1 | tail -25
npm run build 2>&1 | tail -20
npx prettier --write src/lib/class-invite-service.ts src/lib/class-invite-service.test.ts src/lib/validation.ts "src/app/api/class-invites" "src/app/api/classes/[id]/invites"
git add -A
git commit -m "feat(api): ClassInvite - moi vao lop, chap nhan tieu ghe"
```

---

## Task 11: `PATCH /api/admin/users/[id]/seats` — cấp thêm ghế

**Files:**

- Modify: `src/lib/validation.ts`
- Create: `src/app/api/admin/users/[id]/seats/route.ts` (+ `.test.ts`)

**Interfaces:**

- Consumes: `logAdminAction` (action `"user.seats"`, resource `"seat_grant"` — đã đăng ký ở Task 1).
- Produces: route trả `{ bonusSeats: number; bonusSeatsExpiresAt: string | null }`.

- [ ] **Step 1: Thêm schema**

```ts
// Cấp thêm ghế (§3.6) — NGOẠI LỆ của admin, KHÔNG phải giá trị gói: không vào
// FEATURE_REGISTRY, không vào Plan/PlanFeature, không lên /admin/plans.
// `days` BẮT BUỘC: không có giá trị vĩnh viễn, đúng lý do D-184 tồn tại.
// `seats` là GÁN TUYỆT ĐỐI (0 = thu hồi), không cộng dồn — cộng dồn thì không có
// cách nào rút lại.
export const adminGrantSeatsSchema = z.object({
  seats: z.number().int().min(0).max(10000),
  days: z.number().int().min(1).max(3650),
  reason: z.string().trim().min(1, "reason is required").max(500),
});
```

- [ ] **Step 2: Viết test đỏ**

```ts
describe("PATCH /api/admin/users/[id]/seats", () => {
  it("admin cấp 40 ghế trong 60 ngày ⇒ gán tuyệt đối + hạn = now+60d", async () => {
    /* … */
  });
  it("seats: 0 THU HỒI (gán tuyệt đối, không cộng dồn)", async () => {
    // đang có bonusSeats=40 ⇒ sau khi gọi với seats:0 phải là 0
  });
  it("thiếu days ⇒ 400", async () => {
    /* … */
  });
  it("thiếu reason ⇒ 400", async () => {
    /* … */
  });
  it("KHÔNG phải admin (teacher) ⇒ 403", async () => {
    /* … */
  });
  it("chưa đăng nhập ⇒ 401", async () => {
    /* … */
  });
  it("user không tồn tại ⇒ 404", async () => {
    /* … */
  });
  it("ghi AdminAuditLog với action=user.seats, resource=seat_grant, có reason", async () => {
    /* … */
  });
});
```

- [ ] **Step 3: Viết route**

```ts
import type { NextRequest } from "next/server";
import { logAdminAction } from "@/lib/admin-audit";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requireAdmin } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { adminGrantSeatsSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// ─── PATCH /api/admin/users/[id]/seats ────────────────────────────────────────
// Cấp thêm ghế cho một chủ khóa (§3.6). Bắt chước nguyên `grantTierByAdmin`:
//   1. `days` bắt buộc — không có giá trị vĩnh viễn (lý do D-184).
//   2. KHÔNG vào FEATURE_REGISTRY / Plan / PlanFeature: đây là NGOẠI LỆ, không
//      phải giá trị gói.
//   3. Hết hạn KHÔNG đuổi ai — trần chỉ chặn lúc nhận thêm người.
//   4. Cộng vào CẢ HAI trần (mỗi lớp và tài khoản) cùng một số: hai giá trị gốc
//      vốn bằng nhau nên cộng cùng số giữ chúng bằng nhau.
// Admin-only; audited (`reason` bắt buộc — hàng rào chống biến việc này thành lối
// mòn bán hàng, R5).
export async function PATCH(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const admin = await requireAdmin(req);
    const { seats, days, reason } = adminGrantSeatsSchema.parse(await req.json());

    const target = await prisma.user.findUnique({
      where: { id },
      select: { id: true, email: true, bonusSeats: true, bonusSeatsExpiresAt: true },
    });
    if (!target) return jsonError(404, "User not found");

    const expiresAt = new Date(Date.now() + days * 86_400_000);
    const updated = await prisma.user.update({
      where: { id },
      // GÁN TUYỆT ĐỐI: seats: 0 là thu hồi.
      data: { bonusSeats: seats, bonusSeatsExpiresAt: seats > 0 ? expiresAt : null },
      select: { bonusSeats: true, bonusSeatsExpiresAt: true },
    });

    await logAdminAction({
      actor: admin,
      action: "user.seats",
      resource: "seat_grant",
      targetId: id,
      targetLabel: target.email,
      detail: {
        from: target.bonusSeats,
        to: updated.bonusSeats,
        days,
        reason,
        expiresAt: updated.bonusSeatsExpiresAt?.toISOString() ?? null,
      },
    });

    return jsonOk({
      bonusSeats: updated.bonusSeats,
      bonusSeatsExpiresAt: updated.bonusSeatsExpiresAt?.toISOString() ?? null,
    });
  } catch (error) {
    return handleApiError(error, "PATCH /api/admin/users/[id]/seats");
  }
}
```

- [ ] **Step 4: Chạy + commit**

```bash
npx vitest run "src/app/api/admin/users/[id]/seats/route.test.ts"
npx prettier --write "src/app/api/admin/users/[id]/seats" src/lib/validation.ts
git add -A
git commit -m "feat(admin): cap them ghe co han cho chu khoa (audited)"
```

---

> **Task 12–20 ở file thứ ba:** `docs/superpowers/plans/2026-07-30-class-lifecycle-phase2-part3.md`
