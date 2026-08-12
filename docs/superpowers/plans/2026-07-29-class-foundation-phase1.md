# Pha 1 — Nền tảng Lớp học (Class Foundation) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Đặt nền schema cho mô hình Lớp học (`Class`) và chuyển toàn bộ dữ liệu ghi danh hiện có vào một lớp MANAGED "Lớp mặc định" — **không đổi một hành vi nào mà người dùng nhìn thấy**.

**Architecture:** Ba PR merge tuần tự theo khuôn expand → backfill → contract. PR1 thêm bảng/cột **nullable** (không code nào đọc). PR2 thêm helper + nối vào đường tạo khóa + chạy script backfill. PR3 mới `SET NOT NULL`. Mỗi PR merge vào `master` là Vercel tự deploy, nên gộp lại = production 500 trong khoảng giữa.

**Tech Stack:** Next.js 16 App Router, Prisma 7 (`@prisma/adapter-pg`) trên PostgreSQL/Supabase, TypeScript, Vitest.

**Spec:** `docs/superpowers/specs/2026-07-29-class-cohort-management-design.md` (§3.1–3.3, §7 pha 1, §8)

## Global Constraints

- **Nhánh:** `feat/class-cohort-management` (đã tồn tại, spec đã commit `ee34769`). KHÔNG làm trên `master`.
- **Commit:** tác giả `lcdkhoa <lcdkhoa@hotmail.com>`. **KHÔNG** thêm trailer `Co-Authored-By:` (CLAUDE.md ghi đè hành vi mặc định).
- **Migration viết tay.** `prisma migrate dev` KHÔNG chạy được ở repo này (shadow DB replay hỏng ở một migration cũ tham chiếu schema `auth` của Supabase). Viết tay `prisma/migrations/<timestamp>_<name>/migration.sql`, áp bằng `npm run db:migrate:deploy`.
- **KHÔNG chạy `npm run db:seed`** — đã được ghi nhận là mìn (nó ghi đè ma trận gói cước).
- **KHÔNG chạy `npm run format`** — nó format lại toàn repo (~873 file do CRLF). Chỉ chạy Prettier trên đúng file mình sửa.
- **Test bắt buộc** với code mới, ngưỡng ~70% trên phần code mới (D-234). File mới trong `src/lib/`, `src/app/api/**`, `scripts/` ⇒ **phải** có `.test.ts` cùng thư mục.
- **D-213 (bắt buộc):** đơn vị nào rẽ theo vai trò phải phủ đủ `student` / `teacher-owner` / `co-teacher ACCEPTED` / `admin`; assert **hành vi quan sát được**, không assert lời gọi mock.
- **Chạy `npm run build`** trước khi push — `tsc --noEmit` cục bộ bỏ qua semantic check toàn repo do `.next/dev/types` cũ (D-200), nên type lỗi chỉ lộ ở build thật.
- Test dùng `prismaMock` từ `test/prisma-mock.ts` — nó là Proxy lazy, **model mới tự có mock, không phải khai báo gì thêm**.
- Pha 1 **không** ghi `completedAt` ở luồng runtime (việc đó thuộc pha 2) — pha này chỉ tạo cột và backfill giá trị lịch sử.

---

## File Structure

| File                                                                       | Trách nhiệm                                                                                            | PR   |
| -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ | ---- |
| `prisma/schema.prisma`                                                     | 3 enum + `Class` + `ClassMembership` + cột mới trên `Course`/`Enrollment`                              | 1, 3 |
| `prisma/migrations/20260729100000_class_foundation/migration.sql`          | expand: bảng + cột nullable                                                                            | 1    |
| `prisma/migrations/20260729300000_class_foundation_not_null/migration.sql` | contract: `SET NOT NULL`                                                                               | 3    |
| `src/lib/class-service.ts`                                                 | `getOrCreateOpenClass` — đảm bảo mọi khóa có đúng một lớp OPEN                                         | 2    |
| `src/lib/class-service.test.ts`                                            | test cho trên                                                                                          | 2    |
| `src/lib/class-backfill.ts`                                                | `backfillCourseClasses`, `backfillCourseCompletedAt` — logic chuyển đổi, thuần DB, test được bằng mock | 2    |
| `src/lib/class-backfill.test.ts`                                           | test cho trên                                                                                          | 2    |
| `scripts/backfill-classes.ts`                                              | driver mỏng: lặp mọi khóa, gọi 2 hàm trên, in tiến trình                                               | 2    |
| `src/app/api/courses/route.ts`                                             | tạo khóa + lớp OPEN trong một transaction                                                              | 2    |
| `src/app/api/courses/route.test.ts`                                        | test cho trên                                                                                          | 2    |

Tách `class-backfill.ts` (logic) khỏi `scripts/backfill-classes.ts` (driver) là có chủ ý: script chạy một lần trên production, nên logic của nó phải test được bằng `prismaMock` chứ không phải "chạy thử xem sao".

---

## Task 1: Schema + migration expand (PR 1)

**Files:**

- Modify: `prisma/schema.prisma`
- Create: `prisma/migrations/20260729100000_class_foundation/migration.sql`

**Interfaces:**

- Consumes: —
- Produces: model `Class`, `ClassMembership`; `Course.openClassId` (nullable, unique), `Course.classes`, `Course.openClass`; `Enrollment.classId` / `classJoinedAt` / `completedAt` (tất cả nullable ở PR này); enum `ClassKind` / `ClassStatus` / `ScheduleAnchor`.

- [ ] **Step 1: Thêm 3 enum vào `prisma/schema.prisma`**

Đặt cạnh các enum khác (quanh dòng 1340, cạnh `TeacherInviteStatus`):

```prisma
enum ClassKind {
  OPEN
  MANAGED

  @@schema("littlehouse")
}

enum ClassStatus {
  ACTIVE
  ENDED

  @@schema("littlehouse")
}

enum ScheduleAnchor {
  CLASS_START
  ENROLLMENT

  @@schema("littlehouse")
}
```

- [ ] **Step 2: Thêm model `Class` và `ClassMembership`**

Đặt ngay trước `model Enrollment` (quanh dòng 1097):

```prisma
/// Một LỚP của một giáo trình (Course). Mỗi khóa luôn có đúng một lớp OPEN
/// (học tự do, không tốn ghế, sinh tự động) và 0..n lớp MANAGED do giáo viên
/// tạo. Xem docs/superpowers/specs/2026-07-29-class-cohort-management-design.md
model Class {
  id            String         @id @default(cuid())
  courseId      String
  course        Course         @relation("CourseClasses", fields: [courseId], references: [id], onDelete: Cascade)
  kind          ClassKind      @default(MANAGED)
  status        ClassStatus    @default(ACTIVE)
  // null = lớp OPEN. UI render nhãn i18n cho lớp OPEN, không lưu chuỗi vào DB
  // (luật i18n của dự án: mọi chữ người dùng thấy phải có vi + en).
  title         String?
  note          String?
  // null cho lớp OPEN. Bắt buộc (chặn ở zod, pha 3) khi anchor = CLASS_START
  // và khóa có module lịch tương đối.
  startsAt      DateTime?
  endsAt        DateTime?
  anchor        ScheduleAnchor @default(CLASS_START)
  createdById   String?
  enrollments   Enrollment[]
  // Mặt còn lại của Course.openClassId — cột @unique bên Course là thứ đảm bảo
  // "đúng một lớp OPEN mỗi khóa" ở mức DB.
  openForCourse Course?        @relation("CourseOpenClass")
  createdAt     DateTime       @default(now())
  updatedAt     DateTime       @updatedAt

  @@index([courseId, status])
  @@map("classes")
  @@schema("littlehouse")
}

/// Lịch sử tham gia lớp (append-only). CỐ Ý KHÔNG có quan hệ FK — cùng lý do
/// với AdminAuditLog: xoá lớp/người dùng không được phép xoá lịch sử tính tiền,
/// nếu không "xoá lớp cũ" thành đường lách bộ đếm lượt cộng dồn.
/// Roster và sổ điểm LUÔN đọc bảng này, không đọc Enrollment.classId — vì sau
/// khi kết thúc lớp học viên đã chuyển sang lớp OPEN.
model ClassMembership {
  id       String    @id @default(cuid())
  classId  String
  courseId String
  // Snapshot chủ khóa lúc tham gia. Nullable vì Course.ownerId là onDelete: SetNull.
  ownerId  String?
  userId   String
  joinedAt DateTime  @default(now())
  leftAt   DateTime?

  @@index([classId, userId])
  @@index([ownerId, joinedAt])
  @@map("class_memberships")
  @@schema("littlehouse")
}
```

- [ ] **Step 3: Thêm cột mới vào `model Course`**

Trong `model Course`, thêm cạnh `enrollments Enrollment[]`:

```prisma
  classes        Class[]               @relation("CourseClasses")
  // Lớp "học tự do" của khóa. @unique là ràng buộc DB đảm bảo mỗi khóa có tối đa
  // một lớp OPEN, đồng thời là con trỏ tra cứu thẳng (không phải quét kind).
  openClassId    String?               @unique
  openClass      Class?                @relation("CourseOpenClass", fields: [openClassId], references: [id], onDelete: SetNull)
```

- [ ] **Step 4: Thêm cột mới vào `model Enrollment`**

```prisma
  // PR1 để nullable; PR3 (task 7) mới SET NOT NULL sau khi backfill xong.
  classId       String?
  class         Class?   @relation(fields: [classId], references: [id])
  classJoinedAt DateTime?
  // Tốt nghiệp khóa. ĐÓNG BĂNG: đã set thì không bao giờ xoá, kể cả khi giáo
  // viên thêm bài bắt buộc mới. KHÔNG tham gia công thức tính ghế.
  completedAt   DateTime?
```

và thêm index:

```prisma
  @@index([classId])
```

- [ ] **Step 5: Viết migration SQL**

Tạo `prisma/migrations/20260729100000_class_foundation/migration.sql`:

```sql
-- Pha 1 (expand) của epic Class/Cohort.
-- Additive hoàn toàn: 3 enum + 2 bảng + 4 cột nullable. Không cột nào NOT NULL,
-- không dữ liệu nào bị đụng, nên code đang chạy trên production vẫn hoạt động
-- bình thường sau khi migration này áp.
--
-- Hand-authored vì `prisma migrate dev` không chạy được ở repo này: shadow DB
-- replay hỏng ở một migration cũ tham chiếu schema `auth` của Supabase.

-- CreateEnum
CREATE TYPE "littlehouse"."ClassKind" AS ENUM ('OPEN', 'MANAGED');
CREATE TYPE "littlehouse"."ClassStatus" AS ENUM ('ACTIVE', 'ENDED');
CREATE TYPE "littlehouse"."ScheduleAnchor" AS ENUM ('CLASS_START', 'ENROLLMENT');

-- CreateTable
CREATE TABLE "littlehouse"."classes" (
    "id" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "kind" "littlehouse"."ClassKind" NOT NULL DEFAULT 'MANAGED',
    "status" "littlehouse"."ClassStatus" NOT NULL DEFAULT 'ACTIVE',
    "title" TEXT,
    "note" TEXT,
    "startsAt" TIMESTAMP(3),
    "endsAt" TIMESTAMP(3),
    "anchor" "littlehouse"."ScheduleAnchor" NOT NULL DEFAULT 'CLASS_START',
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "classes_pkey" PRIMARY KEY ("id")
);

-- CreateTable: KHÔNG có foreign key, cố ý (xem docstring model ClassMembership).
CREATE TABLE "littlehouse"."class_memberships" (
    "id" TEXT NOT NULL,
    "classId" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "ownerId" TEXT,
    "userId" TEXT NOT NULL,
    "joinedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "leftAt" TIMESTAMP(3),

    CONSTRAINT "class_memberships_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "classes_courseId_status_idx" ON "littlehouse"."classes"("courseId", "status");
CREATE INDEX "class_memberships_classId_userId_idx" ON "littlehouse"."class_memberships"("classId", "userId");
CREATE INDEX "class_memberships_ownerId_joinedAt_idx" ON "littlehouse"."class_memberships"("ownerId", "joinedAt");

-- AlterTable: courses
ALTER TABLE "littlehouse"."courses" ADD COLUMN "openClassId" TEXT;
CREATE UNIQUE INDEX "courses_openClassId_key" ON "littlehouse"."courses"("openClassId");

-- AlterTable: enrollments (tất cả nullable ở PR này)
ALTER TABLE "littlehouse"."enrollments" ADD COLUMN "classId" TEXT;
ALTER TABLE "littlehouse"."enrollments" ADD COLUMN "classJoinedAt" TIMESTAMP(3);
ALTER TABLE "littlehouse"."enrollments" ADD COLUMN "completedAt" TIMESTAMP(3);
CREATE INDEX "enrollments_classId_idx" ON "littlehouse"."enrollments"("classId");

-- AddForeignKey
ALTER TABLE "littlehouse"."classes" ADD CONSTRAINT "classes_courseId_fkey"
    FOREIGN KEY ("courseId") REFERENCES "littlehouse"."courses"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "littlehouse"."courses" ADD CONSTRAINT "courses_openClassId_fkey"
    FOREIGN KEY ("openClassId") REFERENCES "littlehouse"."classes"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "littlehouse"."enrollments" ADD CONSTRAINT "enrollments_classId_fkey"
    FOREIGN KEY ("classId") REFERENCES "littlehouse"."classes"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;
```

- [ ] **Step 6: Sinh lại Prisma client và kiểm tra tên trường `class` không bị Prisma từ chối**

Run: `npm run db:generate`
Expected: PASS, không lỗi.

⚠️ Nếu Prisma báo lỗi vì tên trường quan hệ `class` (từ khoá JS), đổi tên trường quan hệ trên `Enrollment` thành `klass` **và giữ nguyên scalar `classId`**, rồi chạy lại. Ghi lại lựa chọn vào comment trong schema để các task sau dùng đúng tên.

- [ ] **Step 7: Kiểm tra build còn xanh**

Run: `npm run build`
Expected: PASS. Không code nào đọc cột mới nên build phải xanh nguyên.

- [ ] **Step 8: Commit**

```bash
git add prisma/schema.prisma prisma/migrations/20260729100000_class_foundation/
git -c user.name=lcdkhoa -c user.email=lcdkhoa@hotmail.com commit -m "feat(db): them model Class + ClassMembership, cot nullable tren Course/Enrollment (pha 1 expand)"
```

- [ ] **Step 9: Áp migration lên DB thật, RỒI mới merge PR 1**

Run: `npm run db:migrate:deploy`
Expected: `Applied 1 migration`.

> ⚠️ **Thứ tự bắt buộc:** áp migration **TRƯỚC**, merge PR sau. Migration này thuần additive nên code cũ vẫn chạy được với schema mới; ngược lại thì không.

---

## Task 2: `getOrCreateOpenClass` (PR 2)

**Files:**

- Create: `src/lib/class-service.ts`
- Test: `src/lib/class-service.test.ts`

**Interfaces:**

- Consumes: model `Class`, `Course.openClassId` từ Task 1.
- Produces: `getOrCreateOpenClass(courseId: string): Promise<string>` — trả về id của lớp OPEN, tạo nếu chưa có. Ném `Error("Course not found")` khi khóa không tồn tại.

- [ ] **Step 1: Viết test đỏ**

Tạo `src/lib/class-service.test.ts`:

```ts
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../test/prisma-mock";

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));

import { getOrCreateOpenClass } from "./class-service";

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
});

describe("getOrCreateOpenClass", () => {
  it("trả về lớp OPEN đã có, không tạo thêm", async () => {
    prismaMock.course.findUnique.mockResolvedValue({ openClassId: "cls-open" });

    expect(await getOrCreateOpenClass("c1")).toBe("cls-open");
    expect(prismaMock.class.create).not.toHaveBeenCalled();
  });

  it("tạo lớp OPEN và trỏ Course.openClassId sang nó khi chưa có", async () => {
    prismaMock.course.findUnique
      .mockResolvedValueOnce({ openClassId: null }) // lượt đọc ngoài transaction
      .mockResolvedValueOnce({ openClassId: null }); // đọc lại bên trong transaction
    prismaMock.class.create.mockResolvedValue({ id: "cls-new" });

    expect(await getOrCreateOpenClass("c1")).toBe("cls-new");
    expect(prismaMock.class.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ courseId: "c1", kind: "OPEN" }) }),
    );
    expect(prismaMock.course.update).toHaveBeenCalledWith({
      where: { id: "c1" },
      data: { openClassId: "cls-new" },
    });
  });

  it("không tạo trùng khi một lượt gọi song song đã tạo trước (đọc lại trong transaction)", async () => {
    prismaMock.course.findUnique
      .mockResolvedValueOnce({ openClassId: null }) // ngoài transaction: chưa có
      .mockResolvedValueOnce({ openClassId: "cls-raced" }); // trong transaction: đã có

    expect(await getOrCreateOpenClass("c1")).toBe("cls-raced");
    expect(prismaMock.class.create).not.toHaveBeenCalled();
  });

  it("ném lỗi khi khóa không tồn tại", async () => {
    prismaMock.course.findUnique.mockResolvedValue(null);

    await expect(getOrCreateOpenClass("nope")).rejects.toThrow("Course not found");
  });
});
```

- [ ] **Step 2: Chạy test cho chắc là ĐỎ**

Run: `npx vitest run src/lib/class-service.test.ts`
Expected: FAIL — `Failed to resolve import "./class-service"`.

- [ ] **Step 3: Viết implementation tối thiểu**

Tạo `src/lib/class-service.ts`:

```ts
import "server-only";
import { prisma } from "@/lib/prisma";

/**
 * Trả về id lớp OPEN ("học tự do") của một khóa, tạo nếu chưa có.
 *
 * Mỗi khóa phải có đúng một lớp OPEN: đó là nơi mọi ghi danh tự do rơi vào, và
 * là nơi học viên được chuyển về khi giáo viên kết thúc lớp (để họ vẫn xem lại
 * được bài). Khóa không có lớp OPEN sẽ làm lần ghi danh tự do đầu tiên nổ.
 *
 * Chống đua: đọc lại bên trong transaction trước khi tạo. Cột
 * `Course.openClassId @unique` là hàng rào cuối ở mức DB.
 */
export async function getOrCreateOpenClass(courseId: string): Promise<string> {
  const course = await prisma.course.findUnique({
    where: { id: courseId },
    select: { openClassId: true },
  });
  if (!course) throw new Error("Course not found");
  if (course.openClassId) return course.openClassId;

  return prisma.$transaction(async (tx) => {
    const fresh = await tx.course.findUnique({
      where: { id: courseId },
      select: { openClassId: true },
    });
    if (fresh?.openClassId) return fresh.openClassId;

    // title cố ý để null: UI render nhãn i18n cho lớp OPEN.
    const created = await tx.class.create({
      data: { courseId, kind: "OPEN", status: "ACTIVE" },
      select: { id: true },
    });
    await tx.course.update({ where: { id: courseId }, data: { openClassId: created.id } });
    return created.id;
  });
}
```

- [ ] **Step 4: Chạy test cho chắc là XANH**

Run: `npx vitest run src/lib/class-service.test.ts`
Expected: PASS, 4 test.

- [ ] **Step 5: Commit**

```bash
git add src/lib/class-service.ts src/lib/class-service.test.ts
git -c user.name=lcdkhoa -c user.email=lcdkhoa@hotmail.com commit -m "feat(class): getOrCreateOpenClass — moi khoa co dung mot lop OPEN"
```

---

## Task 3: Tạo khóa thì sinh luôn lớp OPEN (PR 2)

**Files:**

- Modify: `src/app/api/courses/route.ts:61-65`
- Test: `src/app/api/courses/route.test.ts`

**Interfaces:**

- Consumes: `Class` model (Task 1).
- Produces: mọi `Course` tạo qua API đều có `openClassId` khác null ngay khi trả về.

**Bối cảnh:** grep toàn repo đã xác nhận đây là **chỗ duy nhất** tạo `Course` — `course-backup-restore` chỉ diff-sync vào một khóa đã tồn tại (`restoreCourseBackup(courseId, backup)`), `prisma/seed.ts` không tạo khóa nào.

- [ ] **Step 1: Viết test đỏ**

File `src/app/api/courses/route.test.ts` **đã tồn tại**. Nó đã có sẵn: `prismaMock` + `resetPrismaMock`, mock `@/lib/auth` (kèm `AuthError` thật), mock `@/lib/entitlements`, các biến `mockedRequirePermission` / `mockedGetAuthContext` / `mockedRequireWithin`, và helper `makeReq(body?)` dựng `NextRequest` giả. **Dùng lại đúng những thứ đó**, đừng dựng khuôn mock mới.

Thêm test này vào `describe` của `POST`:

```ts
it("tạo khóa kèm một lớp OPEN và trỏ openClassId sang nó", async () => {
  mockedRequirePermission.mockResolvedValue({
    user: { id: "u-teacher", role: "teacher" },
  } as never);
  prismaMock.course.create.mockResolvedValue({ id: "c-new", title: "Khóa mới" });
  prismaMock.class.create.mockResolvedValue({ id: "cls-open" });

  const res = await POST(makeReq({ title: "Khóa mới", excerpt: "x", slug: "khoa-moi" }));

  expect(res.status).toBe(201);
  expect(prismaMock.class.create).toHaveBeenCalledWith(
    expect.objectContaining({ data: expect.objectContaining({ courseId: "c-new", kind: "OPEN" }) }),
  );
  expect(prismaMock.course.update).toHaveBeenCalledWith({
    where: { id: "c-new" },
    data: { openClassId: "cls-open" },
  });
});
```

- [ ] **Step 2: Chạy test cho chắc là ĐỎ**

Run: `npx vitest run src/app/api/courses/route.test.ts -t "lớp OPEN"`
Expected: FAIL — `prismaMock.class.create` chưa từng được gọi.

- [ ] **Step 3: Bọc việc tạo khóa vào một transaction**

Sửa `src/app/api/courses/route.ts`, thay khối `prisma.course.create` (dòng 61-65) bằng:

```ts
// Khóa và lớp OPEN của nó phải sinh ra CÙNG LÚC: một khóa không có lớp OPEN
// sẽ làm lần ghi danh tự do đầu tiên nổ vì không có classId hợp lệ.
const created = await prisma.$transaction(async (tx) => {
  const course = await tx.course.create({
    data: { ...data, ownerId: ctx.user!.id },
    select: COURSE_CARD_SELECT,
  });
  const openClass = await tx.class.create({
    data: { courseId: course.id, kind: "OPEN", status: "ACTIVE" },
    select: { id: true },
  });
  await tx.course.update({ where: { id: course.id }, data: { openClassId: openClass.id } });
  return course;
});
return jsonOk(created, 201);
```

- [ ] **Step 4: Chạy cả bộ test của route**

Run: `npx vitest run src/app/api/courses/route.test.ts`
Expected: PASS toàn bộ — bao gồm các test cũ về `max_private_courses` và series.

- [ ] **Step 5: Commit**

```bash
git add src/app/api/courses/route.ts src/app/api/courses/route.test.ts
git -c user.name=lcdkhoa -c user.email=lcdkhoa@hotmail.com commit -m "feat(courses): tao khoa sinh luon lop OPEN trong cung transaction"
```

---

## Task 4: Logic backfill lớp (PR 2)

**Files:**

- Create: `src/lib/class-backfill.ts`
- Test: `src/lib/class-backfill.test.ts`

**Interfaces:**

- Consumes: `getOrCreateOpenClass` (Task 2), model `Class` / `ClassMembership` (Task 1).
- Produces: `backfillCourseClasses(courseId: string): Promise<{ openClassId: string; managedClassId: string | null; movedEnrollments: number }>`

> ⚠️ **Điểm dễ sai nhất của cả epic:** ghi danh hiện có phải vào lớp **MANAGED**, KHÔNG vào lớp OPEN. Nếu vào OPEN thì ngày pha 2 lên, ghế đang dùng của mọi giáo viên = 0, học sinh thật rơi hết vào diện "học tự do" và mất roster + sổ điểm + chứng chỉ + thông báo. Đó không phải chuyển đổi dữ liệu, đó là mất tính năng hàng loạt.

- [ ] **Step 1: Viết test đỏ**

Tạo `src/lib/class-backfill.test.ts`:

```ts
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../test/prisma-mock";

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));
vi.mock("./class-service", () => ({ getOrCreateOpenClass: vi.fn() }));

import { backfillCourseClasses } from "./class-backfill";
import { getOrCreateOpenClass } from "./class-service";

const mockedOpen = vi.mocked(getOrCreateOpenClass);

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  mockedOpen.mockResolvedValue("cls-open");
});

describe("backfillCourseClasses", () => {
  it("đưa ghi danh hiện có vào lớp MANAGED, KHÔNG vào lớp OPEN", async () => {
    prismaMock.course.findUnique.mockResolvedValue({ id: "c1", ownerId: "u-owner" });
    prismaMock.enrollment.findMany.mockResolvedValue([
      { id: "e1", userId: "s1", enrolledAt: new Date("2026-01-01") },
      { id: "e2", userId: "s2", enrolledAt: new Date("2026-02-01") },
    ]);
    prismaMock.class.create.mockResolvedValue({ id: "cls-managed" });

    const result = await backfillCourseClasses("c1");

    expect(prismaMock.class.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ kind: "MANAGED" }) }),
    );
    expect(result.managedClassId).toBe("cls-managed");
    expect(result.movedEnrollments).toBe(2);
    // KHÔNG được gán vào lớp OPEN
    expect(prismaMock.enrollment.update).not.toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ classId: "cls-open" }) }),
    );
  });

  it("đặt classJoinedAt = enrolledAt của chính ghi danh đó", async () => {
    prismaMock.course.findUnique.mockResolvedValue({ id: "c1", ownerId: "u-owner" });
    prismaMock.enrollment.findMany.mockResolvedValue([
      { id: "e1", userId: "s1", enrolledAt: new Date("2026-01-01T00:00:00Z") },
    ]);
    prismaMock.class.create.mockResolvedValue({ id: "cls-managed" });

    await backfillCourseClasses("c1");

    expect(prismaMock.enrollment.update).toHaveBeenCalledWith({
      where: { id: "e1" },
      data: { classId: "cls-managed", classJoinedAt: new Date("2026-01-01T00:00:00Z") },
    });
  });

  it("sinh một ClassMembership cho mỗi ghi danh, mang snapshot ownerId", async () => {
    prismaMock.course.findUnique.mockResolvedValue({ id: "c1", ownerId: "u-owner" });
    prismaMock.enrollment.findMany.mockResolvedValue([
      { id: "e1", userId: "s1", enrolledAt: new Date("2026-01-01") },
    ]);
    prismaMock.class.create.mockResolvedValue({ id: "cls-managed" });

    await backfillCourseClasses("c1");

    expect(prismaMock.classMembership.createMany).toHaveBeenCalledWith({
      data: [
        {
          classId: "cls-managed",
          courseId: "c1",
          ownerId: "u-owner",
          userId: "s1",
          joinedAt: new Date("2026-01-01"),
        },
      ],
    });
  });

  it("khóa không có ghi danh nào thì chỉ tạo lớp OPEN, không tạo lớp MANAGED", async () => {
    prismaMock.course.findUnique.mockResolvedValue({ id: "c1", ownerId: "u-owner" });
    prismaMock.enrollment.findMany.mockResolvedValue([]);

    const result = await backfillCourseClasses("c1");

    expect(result.managedClassId).toBeNull();
    expect(result.movedEnrollments).toBe(0);
    expect(prismaMock.class.create).not.toHaveBeenCalled();
  });

  it("khóa không có chủ (ownerId null) vẫn backfill được, ownerId snapshot là null", async () => {
    prismaMock.course.findUnique.mockResolvedValue({ id: "c1", ownerId: null });
    prismaMock.enrollment.findMany.mockResolvedValue([
      { id: "e1", userId: "s1", enrolledAt: new Date("2026-01-01") },
    ]);
    prismaMock.class.create.mockResolvedValue({ id: "cls-managed" });

    await backfillCourseClasses("c1");

    expect(prismaMock.classMembership.createMany).toHaveBeenCalledWith({
      data: [expect.objectContaining({ ownerId: null })],
    });
  });

  it("chạy lại lần hai là no-op (idempotent) vì chỉ lấy ghi danh chưa có classId", async () => {
    prismaMock.course.findUnique.mockResolvedValue({ id: "c1", ownerId: "u-owner" });
    prismaMock.enrollment.findMany.mockResolvedValue([]); // đã gán hết ở lần chạy trước

    const result = await backfillCourseClasses("c1");

    expect(result.movedEnrollments).toBe(0);
    expect(prismaMock.class.create).not.toHaveBeenCalled();
    // lớp OPEN vẫn được đảm bảo tồn tại
    expect(mockedOpen).toHaveBeenCalledWith("c1");
  });

  it("ném lỗi khi khóa không tồn tại", async () => {
    prismaMock.course.findUnique.mockResolvedValue(null);
    await expect(backfillCourseClasses("nope")).rejects.toThrow("Course not found");
  });
});
```

- [ ] **Step 2: Chạy test cho chắc là ĐỎ**

Run: `npx vitest run src/lib/class-backfill.test.ts`
Expected: FAIL — `Failed to resolve import "./class-backfill"`.

- [ ] **Step 3: Viết implementation**

Tạo `src/lib/class-backfill.ts`:

```ts
import "server-only";
import { prisma } from "@/lib/prisma";
import { getOrCreateOpenClass } from "./class-service";

/**
 * Chuyển đổi dữ liệu ghi danh hiện có sang mô hình Lớp (pha 1 của epic
 * Class/Cohort). Chạy MỘT LẦN qua scripts/backfill-classes.ts.
 *
 * ⚠️ Ghi danh hiện có phải vào lớp MANAGED, KHÔNG vào lớp OPEN. Lớp OPEN không
 * có roster, không có sổ điểm, không cấp chứng chỉ, không nhận thông báo lớp —
 * đẩy học sinh thật vào đó là mất tính năng hàng loạt, không phải migration.
 *
 * Idempotent: chỉ đụng những ghi danh CHƯA có classId, nên chạy lại an toàn.
 */
export async function backfillCourseClasses(courseId: string): Promise<{
  openClassId: string;
  managedClassId: string | null;
  movedEnrollments: number;
}> {
  const course = await prisma.course.findUnique({
    where: { id: courseId },
    select: { id: true, ownerId: true },
  });
  if (!course) throw new Error("Course not found");

  // Mọi khóa đều phải có lớp OPEN, kể cả khóa chưa ai ghi danh.
  const openClassId = await getOrCreateOpenClass(courseId);

  const pending = await prisma.enrollment.findMany({
    where: { courseId, classId: null },
    select: { id: true, userId: true, enrolledAt: true },
  });
  if (pending.length === 0) {
    return { openClassId, managedClassId: null, movedEnrollments: 0 };
  }

  const managed = await prisma.class.create({
    data: {
      courseId,
      kind: "MANAGED",
      status: "ACTIVE",
      title: "Lớp mặc định",
      anchor: "CLASS_START",
    },
    select: { id: true },
  });

  // Mỗi ghi danh có classJoinedAt RIÊNG (= enrolledAt của chính nó) nên không
  // gộp được thành một updateMany. N truy vấn là chấp nhận được cho script chạy
  // một lần; nếu dữ liệu thật lớn tới mức chậm khó chịu thì đổi sang một câu
  // `UPDATE ... SET "classJoinedAt" = "enrolledAt"` bằng $executeRaw.
  for (const e of pending) {
    await prisma.enrollment.update({
      where: { id: e.id },
      data: { classId: managed.id, classJoinedAt: e.enrolledAt },
    });
  }

  await prisma.classMembership.createMany({
    data: pending.map((e) => ({
      classId: managed.id,
      courseId,
      ownerId: course.ownerId,
      userId: e.userId,
      joinedAt: e.enrolledAt,
    })),
  });

  return { openClassId, managedClassId: managed.id, movedEnrollments: pending.length };
}
```

> `title: "Lớp mặc định"` là chuỗi tiếng Việt lưu trong DB — **ngoại lệ có ý thức** cho lớp backfill: nó là tên do hệ thống đặt hộ mà giáo viên sẽ sửa lại, không phải nhãn UI cố định. Lớp OPEN thì vẫn để `title = null` và render nhãn i18n.

- [ ] **Step 4: Chạy test cho chắc là XANH**

Run: `npx vitest run src/lib/class-backfill.test.ts`
Expected: PASS, 7 test.

- [ ] **Step 5: Commit**

```bash
git add src/lib/class-backfill.ts src/lib/class-backfill.test.ts
git -c user.name=lcdkhoa -c user.email=lcdkhoa@hotmail.com commit -m "feat(class): backfill ghi danh hien co vao lop MANAGED mac dinh"
```

---

## Task 5: Backfill `completedAt` (PR 2)

**Files:**

- Modify: `src/lib/class-backfill.ts`
- Test: `src/lib/class-backfill.test.ts`

**Interfaces:**

- Consumes: `Enrollment.completedAt` (Task 1).
- Produces: `backfillCourseCompletedAt(courseId: string): Promise<number>` — trả về số ghi danh được đánh dấu tốt nghiệp.

**Vì sao cần:** `completedAt` là cột mới nên mọi hàng cũ đều null. Người đã học xong từ lâu **sẽ không bao giờ** chạm lại bài học để được đánh dấu, nên nếu không backfill thì tab "Đã hoàn thành" ở pha 2 rỗng trơn.

**Định nghĩa "tốt nghiệp"** phải khớp `isCourseComplete` (`src/lib/cert-service.ts:28-37`): hoàn thành **đủ số bài BẮT BUỘC** của khóa. Khóa có 0 bài bắt buộc thì **không ai** tốt nghiệp (hàm gốc trả `false` khi `requiredTotal === 0`).

- [ ] **Step 1: Viết test đỏ**

Thêm vào `src/lib/class-backfill.test.ts`:

```ts
import { backfillCourseCompletedAt } from "./class-backfill";

describe("backfillCourseCompletedAt", () => {
  it("đánh dấu tốt nghiệp cho học viên đã xong đủ bài bắt buộc", async () => {
    prismaMock.lesson.count.mockResolvedValue(3); // 3 bài bắt buộc
    prismaMock.lessonProgress.groupBy.mockResolvedValue([
      { userId: "s1", _count: { _all: 3 } }, // đủ
      { userId: "s2", _count: { _all: 2 } }, // thiếu
    ]);
    prismaMock.enrollment.updateMany.mockResolvedValue({ count: 1 });

    expect(await backfillCourseCompletedAt("c1")).toBe(1);
    expect(prismaMock.enrollment.updateMany).toHaveBeenCalledWith({
      where: { courseId: "c1", userId: { in: ["s1"] }, completedAt: null },
      data: { completedAt: expect.any(Date) },
    });
  });

  it("khóa không có bài bắt buộc nào thì không ai tốt nghiệp (khớp isCourseComplete)", async () => {
    prismaMock.lesson.count.mockResolvedValue(0);

    expect(await backfillCourseCompletedAt("c1")).toBe(0);
    expect(prismaMock.lessonProgress.groupBy).not.toHaveBeenCalled();
    expect(prismaMock.enrollment.updateMany).not.toHaveBeenCalled();
  });

  it("không ai đủ điều kiện thì không ghi gì", async () => {
    prismaMock.lesson.count.mockResolvedValue(3);
    prismaMock.lessonProgress.groupBy.mockResolvedValue([{ userId: "s1", _count: { _all: 1 } }]);

    expect(await backfillCourseCompletedAt("c1")).toBe(0);
    expect(prismaMock.enrollment.updateMany).not.toHaveBeenCalled();
  });
});
```

- [ ] **Step 2: Chạy test cho chắc là ĐỎ**

Run: `npx vitest run src/lib/class-backfill.test.ts -t "backfillCourseCompletedAt"`
Expected: FAIL — `backfillCourseCompletedAt is not a function`.

- [ ] **Step 3: Viết implementation**

Thêm vào cuối `src/lib/class-backfill.ts`:

```ts
/**
 * Đánh dấu `completedAt` cho những ghi danh đã hoàn thành khóa từ trước khi cột
 * này tồn tại. Định nghĩa "hoàn thành" khớp `isCourseComplete`
 * (src/lib/cert-service.ts:28) — đủ số bài BẮT BUỘC; khóa 0 bài bắt buộc thì
 * không ai tốt nghiệp.
 *
 * Làm theo tập hợp (một groupBy + một updateMany) chứ không lặp từng học viên:
 * cách lặp là 2 truy vấn/người, không chịu nổi trên dữ liệu thật.
 */
export async function backfillCourseCompletedAt(courseId: string): Promise<number> {
  const requiredTotal = await prisma.lesson.count({
    where: { module: { courseId }, optional: false },
  });
  if (requiredTotal === 0) return 0;

  const done = await prisma.lessonProgress.groupBy({
    by: ["userId"],
    where: {
      status: "COMPLETED",
      lesson: { optional: false, module: { courseId } },
    },
    _count: { _all: true },
  });

  const graduated = done.filter((row) => row._count._all >= requiredTotal).map((row) => row.userId);
  if (graduated.length === 0) return 0;

  const res = await prisma.enrollment.updateMany({
    where: { courseId, userId: { in: graduated }, completedAt: null },
    data: { completedAt: new Date() },
  });
  return res.count;
}
```

- [ ] **Step 4: Chạy test cho chắc là XANH**

Run: `npx vitest run src/lib/class-backfill.test.ts`
Expected: PASS, 10 test.

- [ ] **Step 5: Commit**

```bash
git add src/lib/class-backfill.ts src/lib/class-backfill.test.ts
git -c user.name=lcdkhoa -c user.email=lcdkhoa@hotmail.com commit -m "feat(class): backfill completedAt theo dinh nghia isCourseComplete"
```

---

## Task 6: Script chạy backfill (PR 2)

**Files:**

- Create: `scripts/backfill-classes.ts`

**Interfaces:**

- Consumes: `backfillCourseClasses`, `backfillCourseCompletedAt` (Task 4, 5).
- Produces: lệnh chạy một lần `npx tsx scripts/backfill-classes.ts`.

Không có test riêng: toàn bộ logic đã được test ở Task 4 và 5; file này là driver mỏng (lặp + in). Theo mẫu `scripts/apply-pricing-d272.ts` đã có trong repo.

- [ ] **Step 1: Viết script**

Tạo `scripts/backfill-classes.ts`:

```ts
/**
 * Backfill một lần cho pha 1 epic Class/Cohort.
 *
 *   npx tsx scripts/backfill-classes.ts            # chạy thật
 *   npx tsx scripts/backfill-classes.ts --dry-run  # chỉ in, không ghi
 *
 * Chạy SAU khi PR2 đã deploy, TRƯỚC khi merge PR3 (SET NOT NULL).
 * Idempotent — chạy lại nhiều lần an toàn.
 */
import { config as loadEnv } from "dotenv";

loadEnv({ path: ".env.local" });
loadEnv();

import { prisma } from "../src/lib/prisma";
import { backfillCourseClasses, backfillCourseCompletedAt } from "../src/lib/class-backfill";

async function main() {
  const dryRun = process.argv.includes("--dry-run");
  const courses = await prisma.course.findMany({ select: { id: true, title: true } });
  console.log(`${courses.length} khóa cần xử lý${dryRun ? " (DRY RUN)" : ""}\n`);

  let totalMoved = 0;
  let totalGraduated = 0;

  for (const course of courses) {
    if (dryRun) {
      const pending = await prisma.enrollment.count({
        where: { courseId: course.id, classId: null },
      });
      console.log(`  [dry] ${course.title}: ${pending} ghi danh sẽ chuyển`);
      totalMoved += pending;
      continue;
    }

    const { managedClassId, movedEnrollments } = await backfillCourseClasses(course.id);
    const graduated = await backfillCourseCompletedAt(course.id);
    totalMoved += movedEnrollments;
    totalGraduated += graduated;
    console.log(
      `  ✓ ${course.title}: ${movedEnrollments} ghi danh → ${managedClassId ?? "(chỉ lớp OPEN)"}` +
        `, ${graduated} tốt nghiệp`,
    );
  }

  console.log(`\nXong. ${totalMoved} ghi danh đã chuyển, ${totalGraduated} đánh dấu tốt nghiệp.`);

  const orphans = await prisma.enrollment.count({ where: { classId: null } });
  if (orphans > 0) {
    console.error(`\n⚠️  CÒN ${orphans} ghi danh chưa có classId — KHÔNG được merge PR3.`);
    process.exitCode = 1;
  } else {
    console.log("✓ Không còn ghi danh nào thiếu classId — có thể merge PR3.");
  }
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
```

- [ ] **Step 2: Chạy thử chế độ dry-run trên DB thật**

Run: `npx tsx scripts/backfill-classes.ts --dry-run`
Expected: in ra danh sách khóa + số ghi danh sẽ chuyển, **không ghi gì vào DB**.

- [ ] **Step 3: Kiểm tra lint + build**

Run: `npm run lint && npm run build`
Expected: PASS cả hai.

- [ ] **Step 4: Commit**

```bash
git add scripts/backfill-classes.ts
git -c user.name=lcdkhoa -c user.email=lcdkhoa@hotmail.com commit -m "chore(class): script backfill mot lan cho pha 1"
```

- [ ] **Step 5: Merge PR 2, RỒI mới chạy backfill thật**

```bash
npm run build                     # phải xanh trước khi push
git push -u origin feat/class-cohort-management
```

Sau khi PR2 đã merge và Vercel deploy xong:

Run: `npx tsx scripts/backfill-classes.ts`
Expected: kết thúc bằng `✓ Không còn ghi danh nào thiếu classId — có thể merge PR3.`

> ⚠️ Nếu dòng cuối là cảnh báo `⚠️ CÒN n ghi danh…` thì **dừng lại**, tìm nguyên nhân, **không** merge PR3.

---

## Task 7: Migration contract — `SET NOT NULL` (PR 3)

**Files:**

- Modify: `prisma/schema.prisma`
- Create: `prisma/migrations/20260729300000_class_foundation_not_null/migration.sql`

**Interfaces:**

- Consumes: dữ liệu đã backfill sạch (Task 6).
- Produces: `Enrollment.classId: String` và `Enrollment.classJoinedAt: DateTime` (không còn nullable) — mọi code sau này được phép giả định chúng luôn có giá trị.

- [ ] **Step 1: Kiểm tra dữ liệu đã sạch (bắt buộc, không được bỏ qua)**

Run:

```bash
npx tsx -e "import {prisma} from './src/lib/prisma'; prisma.enrollment.count({where:{OR:[{classId:null},{classJoinedAt:null}]}}).then(n=>{console.log('con thieu:',n);process.exit(n?1:0)})"
```

Expected: `con thieu: 0` và exit code 0. Nếu khác 0 thì **dừng**, quay lại Task 6.

- [ ] **Step 2: Sửa schema — bỏ dấu `?`**

Trong `model Enrollment`:

```prisma
  classId       String
  class         Class    @relation(fields: [classId], references: [id])
  classJoinedAt DateTime
```

(`completedAt` **giữ nguyên** `DateTime?` — nó vốn là nullable đúng nghĩa: chưa tốt nghiệp.)

- [ ] **Step 3: Viết migration SQL**

Tạo `prisma/migrations/20260729300000_class_foundation_not_null/migration.sql`:

```sql
-- Pha 1 (contract) của epic Class/Cohort.
-- Chỉ chạy SAU khi scripts/backfill-classes.ts báo "không còn ghi danh nào
-- thiếu classId". Nếu còn hàng null, câu lệnh này sẽ thất bại — đó là hành vi
-- mong muốn, không phải lỗi.

ALTER TABLE "littlehouse"."enrollments" ALTER COLUMN "classId" SET NOT NULL;
ALTER TABLE "littlehouse"."enrollments" ALTER COLUMN "classJoinedAt" SET NOT NULL;
```

- [ ] **Step 4: Sinh lại client và kiểm tra build**

Run: `npm run db:generate && npm run build`
Expected: PASS cả hai.

- [ ] **Step 5: Chạy toàn bộ test**

Run: `npm test`
Expected: PASS. Đặc biệt các bộ đụng `Enrollment` — `enroll/route.test.ts`, `course-access.test.ts` — phải còn xanh vì pha 1 không đổi hành vi nào.

- [ ] **Step 6: Commit**

```bash
git add prisma/schema.prisma prisma/migrations/20260729300000_class_foundation_not_null/
git -c user.name=lcdkhoa -c user.email=lcdkhoa@hotmail.com commit -m "feat(db): SET NOT NULL cho Enrollment.classId/classJoinedAt (pha 1 contract)"
```

- [ ] **Step 7: Áp migration rồi merge PR 3**

Run: `npm run db:migrate:deploy`
Expected: `Applied 1 migration`.

- [ ] **Step 8: Ghi Decision Log**

Thêm một object `D-287` vào **cuối** mảng `DECISIONS[]` trong `docs/changelogs.html` bằng cách `Edit` phần đuôi `];` (KHÔNG đọc cả file — nó ~100k token):

```js
  { id: 287, date: "2026-07-29", title: "Nền tảng Lớp học (Class) — pha 1",
    decision: "Thêm `Class` (OPEN/MANAGED) + `ClassMembership` + `Course.openClassId` + `Enrollment.{classId,classJoinedAt,completedAt}`. Ghi danh hiện có backfill vào lớp **MANAGED** 'Lớp mặc định', KHÔNG vào lớp OPEN. Triển khai 3 PR expand→backfill→contract.",
    notes: "Không đổi hành vi người dùng — đây là đầu cầu migration cho epic thay trục tính phí 30 ngày (D-272) bằng mô hình lớp học kiểu Moodle. Spec: docs/superpowers/specs/2026-07-29-class-cohort-management-design.md" },
```

```bash
git add docs/changelogs.html
git -c user.name=lcdkhoa -c user.email=lcdkhoa@hotmail.com commit -m "docs(changelog): D-287 nen tang Lop hoc pha 1"
```

---

## Kiểm tra cuối pha

- [ ] `npm run lint` xanh
- [ ] `npm run build` xanh
- [ ] `npm test` xanh
- [ ] Mọi khóa trên production đều có `openClassId` khác null:
      `SELECT COUNT(*) FROM littlehouse.courses WHERE "openClassId" IS NULL;` → `0`
- [ ] Không ghi danh nào thiếu `classId`:
      `SELECT COUNT(*) FROM littlehouse.enrollments WHERE "classId" IS NULL;` → `0`
- [ ] Mọi ghi danh nằm trong lớp **MANAGED**, không phải OPEN:
      `SELECT c.kind, COUNT(*) FROM littlehouse.enrollments e JOIN littlehouse.classes c ON e."classId" = c.id GROUP BY c.kind;` → chỉ có dòng `MANAGED`
- [ ] Mở thử `/courses`, `/teach`, `/teach/classroom/<id>/students`, player một bài — **không có gì khác trước**
