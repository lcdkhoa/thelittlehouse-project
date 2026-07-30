# Pha 2 — Vòng đời Lớp học + Ghế (Class Lifecycle & Seats) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Giáo viên tạo/kết thúc được lớp MANAGED và tự nhận học viên vào lớp; ghế tính theo **lớp đang mở** (bỏ hẳn cửa sổ 30 ngày); vá lỗ "được mời là xem trọn khóa PRIVATE".

**Architecture:** Bốn lib mới (`class-seats-core` thuần, `class-seats`, `class-roster`, `class-lifecycle`) là nơi duy nhất chứa luật; 11 file route mỏng gọi vào chúng. Đọc roster/sổ điểm/chứng chỉ/thông báo chuyển sang `ClassMembership` (ai đã từng ở đâu), còn `Enrollment.classId` chỉ dùng để gating + đếm ghế (ai đang ở đâu). Một migration thêm mới + một PR.

**Tech Stack:** Next.js 16 App Router, Prisma 7 (`@prisma/adapter-pg`) trên PostgreSQL/Supabase, TypeScript, Vitest + RTL, MUI 9.

**Spec:** `docs/superpowers/specs/2026-07-29-class-cohort-management-design.md` — **§13 là phần chuẩn cho pha này** và **ghi đè** §5.5 / §8.2 / §5.7 ở ba điểm nêu tại §13.10.

## Global Constraints

- **Nhánh:** `feat/class-lifecycle-phase2` (đã tạo, spec §13 đã commit `42d142b`). KHÔNG làm trên `master`.
- **Commit:** tác giả `lcdkhoa <lcdkhoa@hotmail.com>`. **KHÔNG** có trailer `Co-Authored-By:`.
- **Migration viết tay** dưới `prisma/migrations/<timestamp>_<name>/migration.sql`, áp bằng `npm run db:migrate:deploy`. `prisma migrate dev` KHÔNG chạy được ở repo này.
- **KHÔNG chạy `npm run db:seed`** (ghi đè ma trận gói cước). **KHÔNG chạy `npm run format`** (format lại ~873 file do CRLF) — chỉ `npx prettier --write` đúng file mình sửa.
- **KHÔNG đụng** `coverage-baseline.json` hay floor 90% trong `vitest.config.ts`. Ngưỡng cho pha này: **~70% trên code mới** (D-234).
- **D-213 bắt buộc:** đơn vị nào rẽ theo vai trò phải phủ đủ `student` / `teacher-owner` / `co-teacher ACCEPTED` / `admin`; assert **hành vi quan sát được**, không assert lời gọi mock.
- **i18n:** mọi chuỗi người dùng thấy phải có **vi + en** (`src/i18n/messages/{vi,en}.ts`). Không hardcode chuỗi trong component.
- **`npm run build`** trước khi push — `tsc --noEmit` cục bộ bỏ qua semantic check toàn repo do `.next/dev/types` cũ (D-200).
- **`npm test` mất ~9–11 phút** ⇒ chạy nền, ghi ra file tự chọn (output background task bị cắt còn 2KB). Reporter `basic` KHÔNG còn trong Vitest 4.
- Test dùng `prismaMock` từ `test/prisma-mock.ts` — Proxy lazy, **model mới tự có mock**, không phải khai gì.
- **8 luật S1–S8 (§13.7) và 7 luật vừa (§13.8) là bắt buộc.** Vi phạm là bug, không phải lựa chọn.

---

## File Structure

| File                                                                                                              | Trách nhiệm                                                                                                                              | Task |
| ----------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- | ---- |
| `prisma/schema.prisma`                                                                                            | `ClassInvite` + `ClassInviteStatus`; `User.bonusSeats`/`bonusSeatsExpiresAt`; `Notification.classId`                                     | 1    |
| `prisma/migrations/20260730100000_class_lifecycle/migration.sql`                                                  | migration thêm mới (không đổi ràng buộc cũ)                                                                                              | 1    |
| `src/configs/admin-audit-actions.ts`                                                                              | action `class.progress.reset`, `user.seats`; resource `class`, `seat_grant`                                                              | 1    |
| `src/lib/auth.ts`                                                                                                 | thêm `"class"` vào union `Resource`; thêm `canEnrollByRole`                                                                              | 1, 7 |
| `src/lib/class-seats-core.ts` (+`.test.ts`)                                                                       | **thuần**: `effectiveSeatLimit`, `fitsSeats`, `seatsRemaining`, `billingPeriodRange`                                                     | 2    |
| `src/lib/class-seats.ts` (+`.test.ts`)                                                                            | đếm ghế, `getSeatStatus`, `assertSeatsAvailable`, `withSerializableRetry`                                                                | 3    |
| `src/lib/class-roster.ts` (+`.test.ts`)                                                                           | `listClasses`, `getClassMemberIds` (dedupe), `getOpenLearners`, `hasManagedMembership`, `resolveClassForCourse`                          | 4    |
| `src/lib/class-lifecycle.ts` (+`.test.ts`)                                                                        | `createManagedClass`, `updateClass`, `endClass`, `deleteClass`                                                                           | 5    |
| `src/lib/class-lifecycle.ts` (tiếp)                                                                               | `admitToClass`, `removeFromClass`, `resetLearnerProgress`                                                                                | 6    |
| `src/lib/course-access.ts`                                                                                        | tách `canViewOverview` / `canViewContent` (S1)                                                                                           | 7    |
| `src/utils/get-course-player.ts`, `src/app/api/modules/[id]/route.ts`, `src/app/api/modules/[id]/unlock/route.ts` | dùng `canViewContent`                                                                                                                    | 7    |
| `src/app/api/courses/[id]/enroll/route.ts`                                                                        | **xoá** khối sức chứa `:55-129`                                                                                                          | 8    |
| `src/lib/usage-metering.ts`                                                                                       | xoá `countActiveStudents`, `claimActiveStudentWarning`                                                                                   | 8    |
| `src/app/courses/components/overview/EnrollCta.tsx`                                                               | bỏ nhánh `403 → classFull` chết                                                                                                          | 8    |
| `src/lib/validation.ts`                                                                                           | `classCreateSchema`, `classUpdateSchema`, `classMembersSchema`, `classInviteSchema`, `classResetProgressSchema`, `adminGrantSeatsSchema` | 9–11 |
| `src/app/api/courses/[id]/classes/route.ts` (+test)                                                               | GET/POST lớp                                                                                                                             | 9    |
| `src/app/api/classes/[id]/route.ts` (+test)                                                                       | PATCH/DELETE lớp                                                                                                                         | 9    |
| `src/app/api/classes/[id]/members/route.ts` (+test)                                                               | POST nhận vào lớp                                                                                                                        | 9    |
| `src/app/api/classes/[id]/members/[userId]/route.ts` (+test)                                                      | DELETE gỡ khỏi lớp                                                                                                                       | 9    |
| `src/app/api/classes/[id]/reset-progress/route.ts` (+test)                                                        | POST đặt lại tiến độ                                                                                                                     | 9    |
| `src/app/api/classes/[id]/invites/route.ts` (+test)                                                               | GET/POST lời mời lớp                                                                                                                     | 10   |
| `src/app/api/class-invites/route.ts` (+test)                                                                      | GET lời mời của tôi                                                                                                                      | 10   |
| `src/app/api/class-invites/[id]/route.ts` (+test)                                                                 | DELETE thu hồi                                                                                                                           | 10   |
| `src/app/api/class-invites/[id]/accept/route.ts` (+test)                                                          | POST chấp nhận ⇒ tiêu ghế                                                                                                                | 10   |
| `src/app/api/class-invites/[id]/decline/route.ts` (+test)                                                         | POST từ chối                                                                                                                             | 10   |
| `src/app/api/admin/users/[id]/seats/route.ts` (+test)                                                             | PATCH cấp thêm ghế                                                                                                                       | 11   |
| `src/lib/gradebook.ts`, `src/lib/course-progress.ts`, `src/lib/teacher-hub.ts`, `src/lib/cert-service.ts`         | đọc theo `ClassMembership`                                                                                                               | 12   |
| `src/lib/notifications.ts`, `src/app/api/courses/[id]/announcements/route.ts`                                     | `classId` (S6)                                                                                                                           | 13   |
| `src/lib/owner-transfer-core.ts`                                                                                  | hai phép kiểm ghế                                                                                                                        | 14   |
| `src/app/api/lessons/[id]/submissions/route.ts`, `src/lib/teacher-hub.ts`                                         | lằn ranh Đ9                                                                                                                              | 15   |
| `src/app/teach/classroom/[courseId]/{layout,access}.ts(x)` + `components/ClassBar.tsx`                            | bộ chọn lớp `?class=`                                                                                                                    | 16   |
| `src/app/teach/classroom/[courseId]/students/*`                                                                   | roster + `OpenLearnersPanel` + `AdmitByEmailField` + dialog đặt lại                                                                      | 17   |
| `src/app/teach/usage/UsagePanel.tsx`, `/admin/users`                                                              | hai con số ghế + bộ lọc + dialog cấp ghế                                                                                                 | 18   |
| `src/app/courses/components/overview/ClassInviteBanner.tsx`, `/my-learning`                                       | phía học viên                                                                                                                            | 19   |
| `docs/changelogs.html`, `MEMORY.md`                                                                               | đóng phiên                                                                                                                               | 20   |

Bốn lib tách theo **trách nhiệm**, không theo tầng: `-core` là số học thuần (test bằng bảng, không mock), `class-seats` chỉ biết đếm và chặn, `class-roster` chỉ biết đọc danh sách, `class-lifecycle` chỉ biết viết. Không lib nào biết HTTP; route không lib nào chứa luật.

> **Ghi chú về mức chi tiết:** Task 1–15 (server/lib) có code đầy đủ vì đó là chỗ sai thì mất dữ liệu. Task 16–19 (UI) cho **hợp đồng component** — path, props, khoá i18n, logic quyết định — chứ không viết trọn JSX: JSX phải khớp component chị em đã nêu tên trong từng task, và viết trọn ra đây chỉ tạo bản sao sẽ lệch.

---

## Task 0: Mốc đỏ có sẵn + áp migration

**Files:** không sửa file nào.

**Interfaces:**

- Consumes: —
- Produces: file `/tmp`-scratch `baseline-red.txt` để các task sau so sánh.

- [x] **Step 1: Chốt test đỏ có sẵn trên master (KHÔNG phải lỗi của pha này)**

```bash
npx vitest run src/app/teach/components/TeachNav.test.tsx src/components/PricingTable/PricingTable.test.tsx src/lib/entitlements.test.ts src/lib/course-backup-export.test.ts 2>&1 | tail -30
```

**ĐÃ ĐO (2026-07-30 @ `906684d`) — mốc thật là 4 đỏ / 3 file, KHÔNG phải 7/4 như dự kiến:**

| File                       | Dự kiến | Đo được                            |
| -------------------------- | ------- | ---------------------------------- |
| `TeachNav`                 | 1       | **1** (`:24`)                      |
| `course-backup-export`     | 1       | **1** (`:82`)                      |
| `entitlements`             | 2       | **2** (`:189`, `:264` — drift 4k)  |
| `PricingTable`             | 3       | **0 — đã XANH**                    |
| **Tổng**                   | 7       | **4 đỏ / 27 xanh / 31 test**       |

Số đỏ **giảm** nên an toàn đi tiếp: mốc này tồn tại để bắt đỏ **mới**, và cả 4 đỏ còn lại đều nằm trong tập đã biết với đúng nguyên nhân đã ghi. `PricingTable` được sửa ở đâu đó mà MEMORY.md chưa cập nhật (đã sửa lại memory). Nếu về sau đo ra **nhiều hơn 4** ⇒ dừng, báo owner.

- [ ] **Step 2: Xác minh giả định trước khi đổi luật đọc**

```bash
npx tsx --conditions=react-server -e "0"   # kiểm tsx chạy được
```

Rồi viết script tạm `scripts/tmp-preflight.ts` (xoá sau) in ra: số `Submission` của người **không** có `ClassMembership` ở lớp MANAGED (phải **0**), số `LessonProgress` không có `Enrollment` và role của chủ nhân (phải chỉ là role `teacher`). Nếu khác kỳ vọng ⇒ **dừng**, báo owner trước khi làm Task 12/15.

---

## Task 1: Schema + migration + registry

**Files:**

- Modify: `prisma/schema.prisma`
- Create: `prisma/migrations/20260730100000_class_lifecycle/migration.sql`
- Modify: `src/configs/admin-audit-actions.ts`
- Modify: `src/lib/auth.ts` (union `Resource`)

**Interfaces:**

- Consumes: model `Class` (pha 1).
- Produces: model `ClassInvite`; enum `ClassInviteStatus`; `User.bonusSeats: number`, `User.bonusSeatsExpiresAt: Date | null`; `Notification.classId: string | null`; `Class.invites: ClassInvite[]`; audit action `"class.progress.reset" | "user.seats"`; audit resource `"class" | "seat_grant"`; `Resource` có `"class"`.

- [ ] **Step 1: Thêm enum + model vào `prisma/schema.prisma`**

Đặt enum cạnh `ClassKind`/`ClassStatus`/`ScheduleAnchor`; đặt model ngay sau `model ClassMembership`.

```prisma
enum ClassInviteStatus {
  PENDING
  ACCEPTED
  DECLINED

  @@schema("littlehouse")
}

/// Lời mời một EMAIL vào một LỚP. Khác CourseInvite (cơ chế ShareCourseDialog,
/// chỉ mở quyền xem khóa PRIVATE, tốn 0 ghế): chấp nhận ClassInvite là TIÊU MỘT
/// GHẾ của chủ khóa. CÓ quan hệ FK — lời mời vào lớp đã xoá là vô nghĩa; đây là
/// điểm khác có chủ ý so với ClassMembership (lịch sử tính tiền, không được xoá).
model ClassInvite {
  id          String            @id @default(cuid())
  classId     String
  class       Class             @relation(fields: [classId], references: [id], onDelete: Cascade)
  courseId    String
  email       String
  status      ClassInviteStatus @default(PENDING)
  invitedById String?
  respondedAt DateTime?
  createdAt   DateTime          @default(now())
  updatedAt   DateTime          @updatedAt

  @@unique([classId, email])
  @@index([email, status])
  @@map("class_invites")
  @@schema("littlehouse")
}
```

- [ ] **Step 2: Thêm quan hệ ngược + 3 cột**

Trong `model Class`, thêm dưới `enrollments`:

```prisma
  invites       ClassInvite[]
```

Trong `model User`, thêm cạnh `tierExpiresAt`:

```prisma
  // Ngoại lệ của admin (§3.6): cộng vào CẢ trần mỗi lớp và trần tài khoản, cùng
  // một số. GÁN TUYỆT ĐỐI (seats: 0 = thu hồi), không cộng dồn. Hết hạn KHÔNG
  // đuổi ai — trần chỉ chặn lúc nhận thêm người.
  bonusSeats          Int       @default(0)
  bonusSeatsExpiresAt DateTime?
```

Trong `model Notification`, thêm dưới `course`:

```prisma
  // Lớp nhận thông báo (§6). null = DỮ LIỆU CŨ; thông báo mới bắt buộc có classId
  // (chặn ở zod). Đọc quyền xem theo ClassMembership, kể cả hàng đã leftAt — nếu
  // đọc theo Enrollment.classId thì lớp kết thúc là học viên mất sạch lịch sử.
  classId   String?
  class     Class?                @relation(fields: [classId], references: [id], onDelete: Cascade)
```

Trong `model Class` thêm quan hệ ngược cho notification:

```prisma
  notifications ClassInvite[] // ❌ SAI — xem Step 3
```

- [ ] **Step 3: Sửa quan hệ ngược cho đúng (đọc kỹ — dễ sai)**

Trong `model Class` phải có **hai** quan hệ ngược riêng biệt:

```prisma
  invites       ClassInvite[]
  notifications Notification[]
```

- [ ] **Step 4: Viết migration SQL**

Create `prisma/migrations/20260730100000_class_lifecycle/migration.sql`:

```sql
-- Pha 2 Lớp học: TOÀN BỘ là thêm mới. Không đổi ràng buộc nào của bảng cũ, nên
-- code đang chạy trên production không nhìn thấy gì và không có khoảng 500 nào.
CREATE TYPE "littlehouse"."ClassInviteStatus" AS ENUM ('PENDING', 'ACCEPTED', 'DECLINED');

CREATE TABLE "littlehouse"."class_invites" (
    "id" TEXT NOT NULL,
    "classId" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "status" "littlehouse"."ClassInviteStatus" NOT NULL DEFAULT 'PENDING',
    "invitedById" TEXT,
    "respondedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "class_invites_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "class_invites_classId_email_key" ON "littlehouse"."class_invites"("classId", "email");
CREATE INDEX "class_invites_email_status_idx" ON "littlehouse"."class_invites"("email", "status");

ALTER TABLE "littlehouse"."class_invites"
  ADD CONSTRAINT "class_invites_classId_fkey" FOREIGN KEY ("classId")
  REFERENCES "littlehouse"."classes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "littlehouse"."users"
  ADD COLUMN "bonusSeats" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "bonusSeatsExpiresAt" TIMESTAMP(3);

ALTER TABLE "littlehouse"."notifications" ADD COLUMN "classId" TEXT;
CREATE INDEX "notifications_classId_idx" ON "littlehouse"."notifications"("classId");
ALTER TABLE "littlehouse"."notifications"
  ADD CONSTRAINT "notifications_classId_fkey" FOREIGN KEY ("classId")
  REFERENCES "littlehouse"."classes"("id") ON DELETE CASCADE ON UPDATE CASCADE;
```

Thêm `@@index([classId])` vào `model Notification` trong schema để khớp index trên.

- [ ] **Step 5: Đăng ký audit action + resource**

Trong `src/configs/admin-audit-actions.ts`, thêm vào `ADMIN_AUDIT_ACTIONS` (giữ thứ tự alphabet): `"class.progress.reset"` (sau `"cert.revoke.reject"`) và `"user.seats"` (sau `"user.delete"`). Thêm vào `ADMIN_AUDIT_RESOURCES`: `"class"`, `"seat_grant"`.

**Không** đụng `"course.progress.reset"` đang có: route admin `src/app/api/admin/courses/[id]/reset-progress/route.ts` là công cụ **hẹp hơn** (chỉ xoá `LessonProgress`, có scope theo `lessonId`). Việc mới của giáo viên xoá thêm `QuizAttempt` + `ModuleUnlock` + `completedAt` ⇒ phải phân biệt được trên `/admin/audits`, nên là action riêng.

- [ ] **Step 6: Thêm `"class"` vào union `Resource`**

`src/lib/auth.ts`, sau `| "course"`:

```ts
  | "class"
```

`requirePermission` **không dùng** tham số `_resource` (`auth.ts:161`, có gạch dưới) ⇒ đây là thay đổi tài liệu/kiểu, không đổi hành vi.

- [ ] **Step 7: Sinh client + build**

```bash
npm run db:generate && npm run build 2>&1 | tail -20
```

Expected: build xanh.

- [ ] **Step 8: Áp migration lên production**

```bash
npm run db:migrate:deploy 2>&1 | tail -20
```

Expected: `1 migration applied`. **Áp TRƯỚC khi merge là an toàn**: không code nào đọc cột mới.

- [ ] **Step 9: Commit**

```bash
git add prisma/schema.prisma prisma/migrations src/configs/admin-audit-actions.ts src/lib/auth.ts
git commit -m "feat(db): ClassInvite + bonusSeats + Notification.classId (pha 2)"
```

---

## Task 2: `class-seats-core.ts` — số học thuần

**Files:**

- Create: `src/lib/class-seats-core.ts`
- Test: `src/lib/class-seats-core.test.ts`

**Interfaces:**

- Consumes: —
- Produces:
  - `effectiveSeatLimit(planLimit: number, bonusSeats: number, bonusExpiresAt: Date | null | undefined, now: Date): number`
  - `seatsRemaining(limit: number, current: number): number`
  - `fitsSeats(limit: number, current: number, adding: number): boolean`
  - `type BillingInterval = "MONTH" | "QUARTER" | "YEAR"`
  - `billingPeriodRange(paidAt: Date | null | undefined, interval: string | null | undefined, now: Date): { from: Date; to: Date }`

- [ ] **Step 1: Viết test đỏ**

```ts
import { describe, expect, it } from "vitest";
import {
  billingPeriodRange,
  effectiveSeatLimit,
  fitsSeats,
  seatsRemaining,
} from "./class-seats-core";

const NOW = new Date("2026-07-30T10:00:00Z");

describe("effectiveSeatLimit", () => {
  it.each([
    ["ngoại lệ còn hạn thì cộng vào", 60, 40, new Date("2026-09-30T00:00:00Z"), 100],
    ["ngoại lệ hết hạn thì không cộng", 60, 40, new Date("2026-07-01T00:00:00Z"), 60],
    ["không có ngày hết hạn thì không cộng", 60, 40, null, 60],
    ["bonus 0 thì không cộng", 60, 0, new Date("2026-09-30T00:00:00Z"), 60],
    ["trần gói âm được kẹp về 0", -5, 0, null, 0],
    ["trần 0 + ngoại lệ còn hạn", 0, 10, new Date("2026-09-30T00:00:00Z"), 10],
  ])("%s", (_label, planLimit, bonus, expiresAt, expected) => {
    expect(effectiveSeatLimit(planLimit, bonus, expiresAt, NOW)).toBe(expected);
  });

  it("đúng mốc hết hạn tính là ĐÃ hết (so sánh >)", () => {
    expect(effectiveSeatLimit(60, 40, NOW, NOW)).toBe(60);
  });
});

describe("fitsSeats / seatsRemaining", () => {
  it.each([
    [60, 59, 1, true],
    [60, 60, 1, false],
    [60, 55, 5, true],
    [60, 55, 6, false],
    [60, 61, 0, true], // đã vượt trần nhưng không nhận thêm ai ⇒ không chặn
  ])("limit=%i current=%i adding=%i ⇒ %s", (limit, current, adding, ok) => {
    expect(fitsSeats(limit, current, adding)).toBe(ok);
  });

  it("còn lại không bao giờ âm dù đang vượt trần", () => {
    expect(seatsRemaining(60, 200)).toBe(0);
    expect(seatsRemaining(60, 55)).toBe(5);
  });
});

describe("billingPeriodRange", () => {
  it("kỳ THÁNG bao được now", () => {
    const r = billingPeriodRange(new Date("2026-07-10T00:00:00Z"), "MONTH", NOW);
    expect(r.from.toISOString()).toBe("2026-07-10T00:00:00.000Z");
    expect(r.to.toISOString()).toBe("2026-08-09T00:00:00.000Z");
  });

  it("kỳ QUÝ = 90 ngày", () => {
    const r = billingPeriodRange(new Date("2026-06-01T00:00:00Z"), "QUARTER", NOW);
    expect(r.to.getTime() - r.from.getTime()).toBe(90 * 86400000);
  });

  it("kỳ NĂM = 365 ngày", () => {
    const r = billingPeriodRange(new Date("2026-01-01T00:00:00Z"), "YEAR", NOW);
    expect(r.to.getTime() - r.from.getTime()).toBe(365 * 86400000);
  });

  it("chưa có đơn nào ⇒ fallback năm dương lịch", () => {
    const r = billingPeriodRange(null, null, NOW);
    expect(r.from.toISOString()).toBe("2026-01-01T00:00:00.000Z");
    expect(r.to.toISOString()).toBe("2027-01-01T00:00:00.000Z");
  });

  it("kỳ đã trôi qua (hết hạn, không gia hạn) ⇒ fallback năm dương lịch", () => {
    const r = billingPeriodRange(new Date("2025-01-01T00:00:00Z"), "MONTH", NOW);
    expect(r.from.toISOString()).toBe("2026-01-01T00:00:00.000Z");
  });

  it("interval lạ ⇒ fallback năm dương lịch, không nổ", () => {
    const r = billingPeriodRange(new Date("2026-07-10T00:00:00Z"), "WEEK", NOW);
    expect(r.from.toISOString()).toBe("2026-01-01T00:00:00.000Z");
  });
});
```

- [ ] **Step 2: Chạy, xác nhận ĐỎ**

```bash
npx vitest run src/lib/class-seats-core.test.ts
```

Expected: FAIL — `Failed to resolve import "./class-seats-core"`.

- [ ] **Step 3: Viết implementation**

```ts
/**
 * Số học thuần của trần ghế (§13.5). KHÔNG import prisma, KHÔNG "server-only" —
 * mọi phép tính ở đây phải test được bằng bảng, không cần mock.
 *
 * Ghế = số học viên trong các lớp MANAGED đang mở. Không có tham số thời gian
 * nào trong công thức: thứ quyết định "em này còn là học sinh của tôi không" là
 * giáo viên, không phải đồng hồ (Đ4, thay trục 30 ngày của D-272).
 */

const DAY_MS = 86_400_000;

const TERM_DAYS: Record<string, number> = {
  MONTH: 30,
  QUARTER: 90,
  YEAR: 365,
};

/**
 * Trần hiệu dụng = trần của gói + ngoại lệ admin CÒN HIỆU LỰC (§3.6).
 *
 * Mốc hết hạn so bằng `>` (đúng mốc là đã hết). Hết hạn **không đuổi ai** — trần
 * chỉ được kiểm lúc nhận thêm người, nên một tài khoản đang vượt trần vẫn giữ
 * nguyên học viên, chỉ là không thêm được nữa.
 */
export function effectiveSeatLimit(
  planLimit: number,
  bonusSeats: number,
  bonusExpiresAt: Date | null | undefined,
  now: Date,
): number {
  const base = Math.max(0, planLimit);
  const alive = bonusSeats > 0 && !!bonusExpiresAt && bonusExpiresAt.getTime() > now.getTime();
  return base + (alive ? bonusSeats : 0);
}

/** Còn nhận thêm được bao nhiêu người. Không bao giờ âm (có thể đang vượt trần). */
export function seatsRemaining(limit: number, current: number): number {
  return Math.max(0, limit - current);
}

/**
 * Cả lô có vừa không. `adding = 0` luôn vừa — một tài khoản đang vượt trần vẫn
 * được phép làm những việc không nhận thêm người (sửa tên lớp, gỡ học viên).
 */
export function fitsSeats(limit: number, current: number, adding: number): boolean {
  if (adding <= 0) return true;
  return current + adding <= limit;
}

export type BillingInterval = "MONTH" | "QUARTER" | "YEAR";

/**
 * Kỳ thanh toán hiện tại của một chủ khóa, dùng cho **chỉ số lượt cộng dồn chỉ
 * để hiển thị** (Đ12: kỳ của GÓI, không dùng lại `periodKey` theo tháng của băng
 * thông).
 *
 * Cửa sổ = `[paidAt, paidAt + độ dài kỳ)`. Nếu `now` nằm ngoài cửa sổ đó (đã hết
 * hạn và không gia hạn) hoặc chưa có đơn nào hoặc `interval` không nhận ra thì
 * **fallback năm dương lịch** — nói "kỳ thanh toán" cho một tài khoản đã rơi về
 * free là vô nghĩa, và năm dương lịch là mốc người dùng tự hiểu được.
 */
export function billingPeriodRange(
  paidAt: Date | null | undefined,
  interval: string | null | undefined,
  now: Date,
): { from: Date; to: Date } {
  const days = interval ? TERM_DAYS[interval] : undefined;
  if (paidAt && days) {
    const from = paidAt;
    const to = new Date(paidAt.getTime() + days * DAY_MS);
    if (now.getTime() >= from.getTime() && now.getTime() < to.getTime()) return { from, to };
  }
  const year = now.getUTCFullYear();
  return {
    from: new Date(Date.UTC(year, 0, 1)),
    to: new Date(Date.UTC(year + 1, 0, 1)),
  };
}
```

- [ ] **Step 4: Chạy, xác nhận XANH**

```bash
npx vitest run src/lib/class-seats-core.test.ts
```

Expected: PASS, 17 test.

- [ ] **Step 5: Commit**

```bash
npx prettier --write src/lib/class-seats-core.ts src/lib/class-seats-core.test.ts
git add src/lib/class-seats-core.ts src/lib/class-seats-core.test.ts
git commit -m "feat(class): lo so hoc thuan cho tran ghe"
```

---

## Task 3: `class-seats.ts` — đếm ghế, chặn, và S3 (P2034)

**Files:**

- Create: `src/lib/class-seats.ts`
- Test: `src/lib/class-seats.test.ts`

**Interfaces:**

- Consumes: `effectiveSeatLimit`, `fitsSeats`, `seatsRemaining`, `billingPeriodRange` (Task 2); `getLimitForTier` (`@/lib/entitlements`); `effectiveTier` (`@/lib/subscription-core`); `FeatureError` (`@/lib/entitlements-core`); `resolveRequiredPlan` + `getCatalog` (`@/lib/entitlements-core` / `@/lib/entitlements`); `AuthError` (`@/lib/auth`); `FEATURES` (`@/configs/features`).
- Produces:
  - `type SeatTx = Prisma.TransactionClient | typeof prisma`
  - `countOwnerSeats(ownerId: string, db?: SeatTx): Promise<number>`
  - `countClassSeats(classId: string, db?: SeatTx): Promise<number>`
  - `getSeatStatus(ownerId: string, now?: Date): Promise<SeatStatus>` với `interface SeatStatus { accountUsed: number; accountLimit: number; perClassLimit: number; bonusSeats: number; bonusExpiresAt: Date | null; periodLearners: number; periodFrom: Date; periodTo: Date }`
  - `assertSeatsAvailable(input: { ownerId: string | null; ownerTier: string; bonusSeats: number; bonusExpiresAt: Date | null; classId: string; adding: number; asStudent: boolean; db?: SeatTx; now?: Date }): Promise<void>`
  - `withSerializableRetry<T>(fn: () => Promise<T>): Promise<T>`

- [ ] **Step 1: Viết test đỏ**

```ts
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../test/prisma-mock";

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));
vi.mock("@/lib/entitlements", () => ({ getLimitForTier: vi.fn() }));

import { getLimitForTier } from "@/lib/entitlements";
import { AuthError } from "@/lib/auth";
import { FeatureError } from "@/lib/entitlements-core";
import {
  assertSeatsAvailable,
  countClassSeats,
  countOwnerSeats,
  withSerializableRetry,
} from "./class-seats";

const base = {
  ownerId: "own1",
  ownerTier: "premium",
  bonusSeats: 0,
  bonusExpiresAt: null,
  classId: "cls1",
  adding: 1,
  asStudent: false,
};

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  vi.mocked(getLimitForTier).mockResolvedValue(60);
});

describe("countOwnerSeats", () => {
  it("chỉ đếm ghi danh trong lớp MANAGED đang ACTIVE của chính chủ khóa", async () => {
    prismaMock.enrollment.count.mockResolvedValue(7);
    expect(await countOwnerSeats("own1")).toBe(7);
    expect(prismaMock.enrollment.count).toHaveBeenCalledWith({
      where: {
        class: { kind: "MANAGED", status: "ACTIVE", course: { ownerId: "own1" } },
      },
    });
  });
});

describe("countClassSeats", () => {
  it("đếm mọi ghi danh của lớp", async () => {
    prismaMock.enrollment.count.mockResolvedValue(3);
    expect(await countClassSeats("cls1")).toBe(3);
    expect(prismaMock.enrollment.count).toHaveBeenCalledWith({ where: { classId: "cls1" } });
  });
});

describe("assertSeatsAvailable", () => {
  it("còn ghế cả hai trần ⇒ đi qua", async () => {
    prismaMock.enrollment.count.mockResolvedValue(5);
    await expect(assertSeatsAvailable(base)).resolves.toBeUndefined();
  });

  it("GIÁO VIÊN chạm trần MỖI LỚP ⇒ FeatureError kèm limit/current", async () => {
    prismaMock.enrollment.count.mockResolvedValueOnce(60).mockResolvedValueOnce(60);
    await expect(assertSeatsAvailable(base)).rejects.toBeInstanceOf(FeatureError);
  });

  it("GIÁO VIÊN chạm trần TÀI KHOẢN ⇒ FeatureError", async () => {
    // ghế lớp còn (1), ghế tài khoản hết (60)
    prismaMock.enrollment.count.mockResolvedValueOnce(1).mockResolvedValueOnce(60);
    const err = await assertSeatsAvailable(base).catch((e) => e);
    expect(err).toBeInstanceOf(FeatureError);
    expect(err.limit).toBe(60);
    expect(err.current).toBe(60);
  });

  it("HỌC VIÊN chạm trần ⇒ AuthError 403 TRƠN, không upsell", async () => {
    prismaMock.enrollment.count.mockResolvedValue(60);
    const err = await assertSeatsAvailable({ ...base, asStudent: true }).catch((e) => e);
    expect(err).toBeInstanceOf(AuthError);
    expect(err.status).toBe(403);
    expect(err).not.toBeInstanceOf(FeatureError);
  });

  it("cả lô không vừa ⇒ chặn cả lô (adding=5, còn 3 ghế)", async () => {
    prismaMock.enrollment.count.mockResolvedValue(57);
    await expect(assertSeatsAvailable({ ...base, adding: 5 })).rejects.toBeInstanceOf(FeatureError);
  });

  it("adding=0 không bao giờ chặn, dù đang vượt trần", async () => {
    prismaMock.enrollment.count.mockResolvedValue(500);
    await expect(assertSeatsAvailable({ ...base, adding: 0 })).resolves.toBeUndefined();
  });

  it("ngoại lệ ghế còn hạn nới CẢ HAI trần", async () => {
    prismaMock.enrollment.count.mockResolvedValue(60);
    await expect(
      assertSeatsAvailable({
        ...base,
        bonusSeats: 40,
        bonusExpiresAt: new Date(Date.now() + 86400000),
      }),
    ).resolves.toBeUndefined();
  });

  it("S8: ADMIN bấm cũng KHÔNG vượt trần của chủ khóa (trần giải trên ownerTier)", async () => {
    prismaMock.enrollment.count.mockResolvedValue(60);
    // Không có tham số nào cho phép bỏ qua; ownerTier là đầu vào duy nhất.
    await expect(assertSeatsAvailable({ ...base, ownerTier: "free" })).rejects.toBeInstanceOf(
      FeatureError,
    );
    expect(getLimitForTier).toHaveBeenCalledWith("free", expect.any(String));
  });

  it("khóa mồ côi (ownerId null) ⇒ trần rơi về free, không nổ", async () => {
    prismaMock.enrollment.count.mockResolvedValue(0);
    await expect(
      assertSeatsAvailable({ ...base, ownerId: null, ownerTier: "free" }),
    ).resolves.toBeUndefined();
    // Không đếm ghế tài khoản khi không có chủ.
    expect(prismaMock.enrollment.count).toHaveBeenCalledTimes(1);
  });
});

describe("withSerializableRetry (S3)", () => {
  it("thử lại một lần khi P2034 rồi thành công", async () => {
    const p2034 = Object.assign(new Error("write conflict"), { code: "P2034" });
    const fn = vi.fn().mockRejectedValueOnce(p2034).mockResolvedValueOnce("ok");
    expect(await withSerializableRetry(fn)).toBe("ok");
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it("P2034 hai lần liên tiếp ⇒ DomainError 409, KHÔNG phải 500", async () => {
    const p2034 = Object.assign(new Error("write conflict"), { code: "P2034" });
    const fn = vi.fn().mockRejectedValue(p2034);
    const err = await withSerializableRetry(fn).catch((e) => e);
    expect(err.status).toBe(409);
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it("lỗi khác không thử lại, ném nguyên", async () => {
    const boom = new Error("boom");
    const fn = vi.fn().mockRejectedValue(boom);
    await expect(withSerializableRetry(fn)).rejects.toBe(boom);
    expect(fn).toHaveBeenCalledTimes(1);
  });
});
```

- [ ] **Step 2: Chạy, xác nhận ĐỎ**

```bash
npx vitest run src/lib/class-seats.test.ts
```

Expected: FAIL — không resolve được `./class-seats`.

- [ ] **Step 3: Viết implementation**

```ts
import "server-only";
import type { Prisma } from "@prisma/client";
import { FEATURES } from "@/configs/features";
import { AuthError } from "@/lib/auth";
import { DomainError } from "@/lib/domain-error";
import { getLimitForTier } from "@/lib/entitlements";
import { FeatureError } from "@/lib/entitlements-core";
import { prisma } from "@/lib/prisma";
import { billingPeriodRange, effectiveSeatLimit, fitsSeats } from "@/lib/class-seats-core";
import { effectiveTier } from "@/lib/subscription-core";

/**
 * Đếm ghế và chặn khi hết ghế (§5.1, §5.2). Đây là chỗ DUY NHẤT biết luật §5.3
 * "hai lỗi khác nhau cho cùng một luật": học viên nhận 403 trơn (không sửa được
 * gói của giáo viên), giáo viên nhận FEATURE_LOCKED kèm limit/current (sửa được).
 *
 * KHÔNG dùng `requireWithinForTier` vì nó không cộng `bonusSeats`; nhưng ném
 * CÙNG `FeatureError` nên `handleApiError` không phải đổi.
 */

type Db = Prisma.TransactionClient | typeof prisma;
export type SeatTx = Db;

/** Ghế đang dùng của một chủ khóa: lớp MANAGED đang ACTIVE, mọi khóa họ sở hữu. */
export async function countOwnerSeats(ownerId: string, db: Db = prisma): Promise<number> {
  return db.enrollment.count({
    where: { class: { kind: "MANAGED", status: "ACTIVE", course: { ownerId } } },
  });
}

/** Ghế của một lớp. CHỈ gọi cho lớp MANAGED — lớp OPEN không có trần (§5.2). */
export async function countClassSeats(classId: string, db: Db = prisma): Promise<number> {
  return db.enrollment.count({ where: { classId } });
}

export interface SeatStatus {
  accountUsed: number;
  accountLimit: number;
  perClassLimit: number;
  bonusSeats: number;
  bonusExpiresAt: Date | null;
  /** Lượt học viên trong kỳ thanh toán — CHỈ ĐỂ HIỂN THỊ, không chặn (Đ5). */
  periodLearners: number;
  periodFrom: Date;
  periodTo: Date;
}

/** Mọi con số `/teach/usage` cần. Chỉ đọc: không bao giờ gate, không bao giờ ghi. */
export async function getSeatStatus(ownerId: string, now: Date = new Date()): Promise<SeatStatus> {
  const owner = await prisma.user.findUnique({
    where: { id: ownerId },
    select: { tier: true, tierExpiresAt: true, bonusSeats: true, bonusSeatsExpiresAt: true },
  });
  const tier = effectiveTier(owner?.tier, owner?.tierExpiresAt, now);
  const bonusSeats = owner?.bonusSeats ?? 0;
  const bonusExpiresAt = owner?.bonusSeatsExpiresAt ?? null;

  const lastPaid = await prisma.order.findFirst({
    where: { userId: ownerId, status: "PAID" },
    orderBy: { paidAt: "desc" },
    select: { paidAt: true, interval: true },
  });
  const { from, to } = billingPeriodRange(lastPaid?.paidAt, lastPaid?.interval, now);

  const [accountUsed, accountBase, perClassBase, periodRows] = await Promise.all([
    countOwnerSeats(ownerId),
    getLimitForTier(tier, FEATURES.MAX_ACTIVE_STUDENTS),
    getLimitForTier(tier, FEATURES.MAX_STUDENTS_PER_COURSE),
    prisma.classMembership.findMany({
      where: { ownerId, joinedAt: { gte: from, lt: to } },
      select: { userId: true },
      distinct: ["userId"],
    }),
  ]);

  return {
    accountUsed,
    accountLimit: effectiveSeatLimit(accountBase, bonusSeats, bonusExpiresAt, now),
    perClassLimit: effectiveSeatLimit(perClassBase, bonusSeats, bonusExpiresAt, now),
    bonusSeats,
    bonusExpiresAt,
    periodLearners: periodRows.length,
    periodFrom: from,
    periodTo: to,
  };
}

/**
 * Chặn khi không đủ ghế cho CẢ LÔ. Kiểm hai trần: mỗi lớp và tài khoản.
 *
 * S8: trần LUÔN giải trên `ownerTier` (tier của CHỦ KHÓA) — admin bấm cũng không
 * vượt được trần của giáo viên free. Không có tham số nào cho phép bỏ qua; D-196
 * ("admin bypass mọi thứ") là về QUYỀN, không phải về trần của người khác.
 *
 * Khóa mồ côi (`ownerId = null`, do `Course.ownerId onDelete: SetNull`): bỏ phép
 * kiểm trần tài khoản (không có tài khoản nào để tính) và giữ trần mỗi lớp theo
 * `ownerTier` đã giải, mà `effectiveTier(undefined, …)` trả `"free"` ⇒ 15.
 */
export async function assertSeatsAvailable(input: {
  ownerId: string | null;
  ownerTier: string;
  bonusSeats: number;
  bonusExpiresAt: Date | null;
  classId: string;
  adding: number;
  asStudent: boolean;
  db?: Db;
  now?: Date;
}): Promise<void> {
  if (input.adding <= 0) return;
  const db = input.db ?? prisma;
  const now = input.now ?? new Date();

  const perClassBase = await getLimitForTier(input.ownerTier, FEATURES.MAX_STUDENTS_PER_COURSE);
  const perClassLimit = effectiveSeatLimit(
    perClassBase,
    input.bonusSeats,
    input.bonusExpiresAt,
    now,
  );
  const classUsed = await countClassSeats(input.classId, db);
  if (!fitsSeats(perClassLimit, classUsed, input.adding)) {
    throw seatError(input.asStudent, FEATURES.MAX_STUDENTS_PER_COURSE, perClassLimit, classUsed);
  }

  if (!input.ownerId) return;
  const accountBase = await getLimitForTier(input.ownerTier, FEATURES.MAX_ACTIVE_STUDENTS);
  const accountLimit = effectiveSeatLimit(accountBase, input.bonusSeats, input.bonusExpiresAt, now);
  const accountUsed = await countOwnerSeats(input.ownerId, db);
  if (!fitsSeats(accountLimit, accountUsed, input.adding)) {
    throw seatError(input.asStudent, FEATURES.MAX_ACTIVE_STUDENTS, accountLimit, accountUsed);
  }
}

/**
 * §5.3 — cùng một luật, hai lỗi, cố ý:
 *   học viên  → 403 trơn (họ không sửa được gói của giáo viên ⇒ upsell là vô nghĩa)
 *   giáo viên → FEATURE_LOCKED + limit/current (họ sửa được ⇒ hiện CTA nâng gói)
 */
function seatError(asStudent: boolean, feature: string, limit: number, current: number): Error {
  if (asStudent) return new AuthError(403, "This class has reached its capacity");
  return new FeatureError(feature, null, {
    message: "You have reached your plan limit",
    limit,
    current,
  });
}

/**
 * S3 — `Serializable` thất bại (P2034) phải thành 409 chứ không phải 500.
 *
 * `handleApiError` chỉ map P2025/P2002. Hai lượt nhận học viên đồng thời ở HAI
 * KHÓA KHÁC NHAU của cùng chủ khóa đều đọc-ghi `enrollments` ⇒ Postgres SSI abort
 * một cái. Thử lại đúng MỘT lần (xung đột thật thì lần hai cũng trượt, lặp vô hạn
 * chỉ giữ connection).
 */
export async function withSerializableRetry<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    if (!isSerializationFailure(err)) throw err;
    try {
      return await fn();
    } catch (retryErr) {
      if (!isSerializationFailure(retryErr)) throw retryErr;
      throw new DomainError("CLASS_WRITE_CONFLICT", 409);
    }
  }
}

function isSerializationFailure(err: unknown): boolean {
  return (err as { code?: string } | null)?.code === "P2034";
}
```

- [ ] **Step 4: Chạy, xác nhận XANH**

```bash
npx vitest run src/lib/class-seats.test.ts
```

Expected: PASS, 14 test.

- [ ] **Step 5: Commit**

```bash
npx prettier --write src/lib/class-seats.ts src/lib/class-seats.test.ts
git add src/lib/class-seats.ts src/lib/class-seats.test.ts
git commit -m "feat(class): dem ghe + chan theo tier chu khoa + retry P2034"
```

---

## Task 4: `class-roster.ts` — đọc danh sách (S2 dedupe, S4 chống IDOR)

**Files:**

- Create: `src/lib/class-roster.ts`
- Test: `src/lib/class-roster.test.ts`

**Interfaces:**

- Consumes: `prisma`.
- Produces:
  - `interface ClassSummary { id: string; kind: "OPEN" | "MANAGED"; status: "ACTIVE" | "ENDED"; title: string | null; startsAt: Date | null; endsAt: Date | null; seatCount: number }`
  - `listClasses(courseId: string): Promise<ClassSummary[]>`
  - `resolveClassForCourse(classId: string, courseId: string): Promise<ClassSummary | null>`
  - `pickDefaultClass(classes: ClassSummary[]): ClassSummary | null`
  - `getClassMemberIds(classId: string): Promise<string[]>`
  - `getOpenLearners(courseId: string): Promise<{ id: string; name: string | null; email: string; image: string | null; enrolledAt: Date }[]>`
  - `hasManagedMembership(userId: string, courseId: string): Promise<boolean>`
  - `getManagedMemberIds(courseId: string): Promise<string[]>`

- [ ] **Step 1: Viết test đỏ**

```ts
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../test/prisma-mock";

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));

import {
  getClassMemberIds,
  getManagedMemberIds,
  hasManagedMembership,
  pickDefaultClass,
  resolveClassForCourse,
} from "./class-roster";

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
});

const cls = (over: Record<string, unknown> = {}) => ({
  id: "cls1",
  courseId: "c1",
  kind: "MANAGED",
  status: "ACTIVE",
  title: "Lớp sáng",
  startsAt: null,
  endsAt: null,
  updatedAt: new Date("2026-07-01"),
  _count: { enrollments: 3 },
  ...over,
});

describe("getClassMemberIds (S2 — dedupe)", () => {
  it("lớp ACTIVE chỉ lấy membership đang mở (leftAt null)", async () => {
    prismaMock.class.findUnique.mockResolvedValue({ status: "ACTIVE" });
    prismaMock.classMembership.findMany.mockResolvedValue([{ userId: "u1" }, { userId: "u2" }]);

    expect(await getClassMemberIds("cls1")).toEqual(["u1", "u2"]);
    expect(prismaMock.classMembership.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { classId: "cls1", leftAt: null } }),
    );
  });

  it("lớp ENDED lấy TOÀN BỘ membership (sổ điểm kỳ vừa dạy phải còn đủ)", async () => {
    prismaMock.class.findUnique.mockResolvedValue({ status: "ENDED" });
    prismaMock.classMembership.findMany.mockResolvedValue([{ userId: "u1" }]);

    await getClassMemberIds("cls1");
    expect(prismaMock.classMembership.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { classId: "cls1" } }),
    );
  });

  it("DEDUPE: nhận → gỡ → nhận lại sinh 2 hàng, roster chỉ ra MỘT userId", async () => {
    prismaMock.class.findUnique.mockResolvedValue({ status: "ENDED" });
    prismaMock.classMembership.findMany.mockResolvedValue([
      { userId: "u1" },
      { userId: "u1" },
      { userId: "u2" },
    ]);

    expect(await getClassMemberIds("cls1")).toEqual(["u1", "u2"]);
  });

  it("lớp không tồn tại ⇒ danh sách rỗng, không nổ", async () => {
    prismaMock.class.findUnique.mockResolvedValue(null);
    expect(await getClassMemberIds("nope")).toEqual([]);
  });
});

describe("resolveClassForCourse (S4 — chống IDOR)", () => {
  it("lớp thuộc khóa ⇒ trả về", async () => {
    prismaMock.class.findUnique.mockResolvedValue(cls());
    expect((await resolveClassForCourse("cls1", "c1"))?.id).toBe("cls1");
  });

  it("lớp thuộc khóa KHÁC ⇒ null (không rò roster khóa khác)", async () => {
    prismaMock.class.findUnique.mockResolvedValue(cls({ courseId: "c-other" }));
    expect(await resolveClassForCourse("cls1", "c1")).toBeNull();
  });

  it("lớp không tồn tại ⇒ null", async () => {
    prismaMock.class.findUnique.mockResolvedValue(null);
    expect(await resolveClassForCourse("cls1", "c1")).toBeNull();
  });
});

describe("pickDefaultClass (§13.8 luật 1)", () => {
  const open = { id: "o", kind: "OPEN", status: "ACTIVE", title: null } as never;
  const active = { id: "a", kind: "MANAGED", status: "ACTIVE", title: "A" } as never;
  const ended1 = { id: "e1", kind: "MANAGED", status: "ENDED", title: "E1" } as never;
  const ended2 = { id: "e2", kind: "MANAGED", status: "ENDED", title: "E2" } as never;

  it("ưu tiên lớp MANAGED đang ACTIVE", () => {
    expect(pickDefaultClass([open, ended1, active])?.id).toBe("a");
  });

  it("không có ACTIVE thì lấy MANAGED ENDED ĐẦU DANH SÁCH (đã sort mới nhất trước)", () => {
    expect(pickDefaultClass([open, ended2, ended1])?.id).toBe("e2");
  });

  it("chỉ còn lớp OPEN thì mới lấy OPEN", () => {
    expect(pickDefaultClass([open])?.id).toBe("o");
  });

  it("danh sách rỗng ⇒ null", () => {
    expect(pickDefaultClass([])).toBeNull();
  });
});

describe("hasManagedMembership / getManagedMemberIds", () => {
  it("từng vào lớp MANAGED (kể cả đã leftAt) ⇒ true", async () => {
    prismaMock.class.findMany.mockResolvedValue([{ id: "cls1" }]);
    prismaMock.classMembership.findFirst.mockResolvedValue({ id: "m1" });
    expect(await hasManagedMembership("u1", "c1")).toBe(true);
  });

  it("khóa không có lớp MANAGED nào ⇒ false, không truy vấn membership", async () => {
    prismaMock.class.findMany.mockResolvedValue([]);
    expect(await hasManagedMembership("u1", "c1")).toBe(false);
    expect(prismaMock.classMembership.findFirst).not.toHaveBeenCalled();
  });

  it("getManagedMemberIds dedupe theo userId", async () => {
    prismaMock.class.findMany.mockResolvedValue([{ id: "cls1" }, { id: "cls2" }]);
    prismaMock.classMembership.findMany.mockResolvedValue([
      { userId: "u1" },
      { userId: "u1" },
      { userId: "u2" },
    ]);
    expect(await getManagedMemberIds("c1")).toEqual(["u1", "u2"]);
  });
});
```

- [ ] **Step 2: Chạy, xác nhận ĐỎ**

```bash
npx vitest run src/lib/class-roster.test.ts
```

Expected: FAIL — không resolve được `./class-roster`.

- [ ] **Step 3: Viết implementation**

```ts
import "server-only";
import { prisma } from "@/lib/prisma";

/**
 * Đọc danh sách lớp và thành viên lớp.
 *
 * PHÂN VAI (§3.3) — sai chỗ này là mất dữ liệu, không phải chậm:
 *   `Enrollment.classId` → gating + đếm ghế (ai đang ở đâu NGAY LÚC NÀY)
 *   `ClassMembership`    → roster, sổ điểm, tính lượt (ai ĐÃ TỪNG ở đâu)
 * Roster/sổ điểm LUÔN lấy từ `ClassMembership`: sau khi kết thúc lớp, học viên đã
 * chuyển sang lớp OPEN, nên đọc theo `Enrollment.classId` sẽ cho sổ điểm RỖNG và
 * giáo viên mất sạch hồ sơ kỳ vừa dạy.
 */

export interface ClassSummary {
  id: string;
  kind: "OPEN" | "MANAGED";
  status: "ACTIVE" | "ENDED";
  /** null = lớp OPEN. UI render nhãn i18n, DB không lưu chuỗi. */
  title: string | null;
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
  startsAt: true,
  endsAt: true,
  updatedAt: true,
  _count: { select: { enrollments: true } },
} as const;

type ClassRow = {
  id: string;
  courseId: string;
  kind: string;
  status: string;
  title: string | null;
  startsAt: Date | null;
  endsAt: Date | null;
  updatedAt: Date;
  _count: { enrollments: number };
};

function toSummary(row: ClassRow): ClassSummary {
  return {
    id: row.id,
    kind: row.kind as ClassSummary["kind"],
    status: row.status as ClassSummary["status"],
    title: row.title,
    startsAt: row.startsAt,
    endsAt: row.endsAt,
    seatCount: row._count.enrollments,
  };
}

/**
 * Mọi lớp của một khóa, sắp theo đúng thứ tự UI cần: MANAGED ACTIVE trước, rồi
 * MANAGED ENDED mới nhất trước, cuối cùng là lớp OPEN.
 */
export async function listClasses(courseId: string): Promise<ClassSummary[]> {
  const rows = (await prisma.class.findMany({
    where: { courseId },
    select: CLASS_SELECT,
  })) as ClassRow[];

  return rows
    .sort((a, b) => rank(a) - rank(b) || b.updatedAt.getTime() - a.updatedAt.getTime())
    .map(toSummary);
}

function rank(row: { kind: string; status: string }): number {
  if (row.kind === "MANAGED" && row.status === "ACTIVE") return 0;
  if (row.kind === "MANAGED") return 1;
  return 2; // OPEN
}

/**
 * S4 — chống IDOR. Trả `null` khi lớp không tồn tại HOẶC không thuộc khóa đang
 * được phân quyền. Mọi entry point nhận `classId` từ client (`?class=`, route
 * param) phải đi qua đây; authorize theo `params.courseId` mà đọc theo `classId`
 * client truyền là để giáo viên khóa A đọc roster lớp của khóa B.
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
 * §13.8 luật 1 — MANAGED ACTIVE → MANAGED vừa ENDED gần nhất → OPEN.
 * Nếu mặc định rơi về OPEN ngay sau khi bấm "Kết thúc lớp" thì sổ điểm hiện rỗng
 * và giáo viên tưởng mất sạch điểm cả kỳ. Nhận danh sách ĐÃ sort từ `listClasses`.
 */
export function pickDefaultClass(classes: ClassSummary[]): ClassSummary | null {
  return classes[0] ?? null;
}

/**
 * S2 — DEDUPE BẮT BUỘC. `ClassMembership` là append-only, KHÔNG có ràng buộc
 * unique, và chu trình HỢP LỆ nhận → gỡ → nhận lại sinh hai hàng cùng
 * (classId, userId). Prisma không khai được partial unique index (§3.1) nên không
 * có hàng rào ở mức DB ⇒ phải dedupe tại đây. Map 1-1 sẽ cho một em hai dòng
 * trong sổ điểm.
 *
 * Lớp ACTIVE ⇒ chỉ membership đang mở. Lớp ENDED ⇒ toàn bộ (§3.3).
 */
export async function getClassMemberIds(classId: string): Promise<string[]> {
  const klass = await prisma.class.findUnique({
    where: { id: classId },
    select: { status: true },
  });
  if (!klass) return [];

  const rows = await prisma.classMembership.findMany({
    where: klass.status === "ENDED" ? { classId } : { classId, leftAt: null },
    select: { userId: true },
    orderBy: { joinedAt: "asc" },
  });
  return [...new Set(rows.map((r) => r.userId))];
}

/** Học viên đang ở lớp OPEN của khóa — nguồn cho panel "Học tự do" (§13.2). */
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
 * Đã TỪNG ở một lớp MANAGED của khóa này — kể cả hàng đã `leftAt`.
 *
 * "Từng vào lớp là vĩnh viễn đủ điều kiện" (§13.8 luật 7) là cố ý: sai về phía an
 * toàn. Học viên học xong kỳ, lớp kết thúc, họ chuyển sang lớp OPEN — không được
 * vì thế mà mất chứng chỉ.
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

/** Mọi userId đã từng ở một lớp MANAGED của khóa, dedupe. */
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
```

- [ ] **Step 4: Chạy, xác nhận XANH**

```bash
npx vitest run src/lib/class-roster.test.ts
```

Expected: PASS, 13 test.

- [ ] **Step 5: Commit**

```bash
npx prettier --write src/lib/class-roster.ts src/lib/class-roster.test.ts
git add src/lib/class-roster.ts src/lib/class-roster.test.ts
git commit -m "feat(class): doc roster theo ClassMembership + dedupe + chong IDOR"
```

---

> **Phần còn lại của plan (Task 5–20) nằm ở file thứ hai** —
> `docs/superpowers/plans/2026-07-30-class-lifecycle-phase2-part2.md`.
> Tách vì một file duy nhất vượt giới hạn ghi một lượt; hai file đọc tuần tự,
> Task 5 tiếp ngay sau Task 4.
