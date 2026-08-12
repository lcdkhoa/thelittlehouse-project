# Owner Transfer Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Cho phép owner của một khóa học chuyển quyền sở hữu sang một tài khoản giáo viên khác qua luồng hai bước có xác nhận, có preflight hạn mức, dọn dẹp dữ liệu trong một transaction, và audit đầy đủ.

**Architecture:** Một model mới `CourseOwnerTransfer` giữ lời mời. Lõi quyết định là hàm thuần `evaluateTransfer` (chặn cứng / cảnh báo / hệ quả), tách khỏi lớp thu thập dữ liệu Prisma trong `src/lib/owner-transfer.ts`. Hành động nhận khóa là một `prisma.$transaction` duy nhất: đổi `ownerId`, chuyển media, copy cấu hình hiển thị, dọn cấu hình chứng chỉ, xử lý co-teacher, ghi audit. Bốn route API + một trang chấp nhận riêng.

**Tech Stack:** Next.js 16 App Router, React 19, MUI 9 + Emotion, Prisma 7 (PostgreSQL/Supabase, schema `littlehouse`), Better Auth, zod, Upstash rate limit.

**Spec:** `docs/superpowers/specs/2026-07-26-owner-transfer-design.md` — đọc trước khi bắt đầu. Mọi số hiệu mục (§5.1, §7.1, §8.4…) dưới đây trỏ vào spec đó.

## Trạng thái bàn giao (2026-07-26)

Spec đã được owner chốt. **Chưa viết một dòng code nào** — repo còn nguyên, Task 1 là việc đầu tiên.

Bốn quyết định chính sách owner đã duyệt, đừng mở lại:

1. **Chứng chỉ:** chặn cứng nếu khóa đang bật chứng chỉ **và** đã có học viên **và** người nhận thiếu `course_certificate`. Owner cũ phải tự tắt trước. Khóa chưa có học viên thì chỉ cảnh báo + tự tắt.
2. **Co-teacher:** grandfather các row cũ; owner cũ được ở lại vượt hạn mức nhưng **đúng một row, một người, một lần**, và tổng số phải hiện rõ cho người nhận.
3. **Ảnh:** **KHÔNG** gắn `courseId` cho ảnh trong đợt này. Chỉ khai báo hạn chế (§7.1) + cảnh báo hai chiều. Lý do bắt buộc phải hiểu trước khi định "sửa cho gọn": `CourseSettingsDialog` là **học viên** tải ảnh nền của chính họ, gắn courseId ở đó sẽ âm thầm dịch quota của học viên sang giáo viên.
4. **Tab cũ mất quyền:** toast cục bộ trong handler lưu. **KHÔNG** bắt 403 tập trung ở `api-fetch.ts`, **KHÔNG** thêm mã lỗi vào `AuthError`.

## Prompt khởi động cho phiên sau

Dán nguyên khối này vào một phiên mới:

```text
Thực hiện tính năng Owner Transfer (chuyển quyền sở hữu khóa học) cho project này.

Đọc theo thứ tự, đừng bỏ bước:
1. CLAUDE.md — đặc biệt mục "Testing (ĐANG TẠM DỪNG)": KHÔNG viết test, KHÔNG chạy test.
   Cổng chất lượng của mỗi task là `npm run lint` + `npm run build`, cả hai phải xanh.
2. docs/superpowers/specs/2026-07-26-owner-transfer-design.md — spec đầy đủ, đã được owner chốt.
3. docs/superpowers/plans/2026-07-26-owner-transfer.md — kế hoạch 12 task, có code thật cho từng
   bước. Đọc mục "Trạng thái bàn giao" trước tiên: 4 quyết định chính sách ở đó đã chốt, đừng mở lại.

Cách làm: theo skill superpowers:executing-plans, làm tuần tự Task 1 → Task 12, mỗi task commit
riêng. Sau mỗi task báo tôi kết quả `lint`/`build` trước khi sang task kế.

Ràng buộc tuyệt đối:
- Commit tác giả `lcdkhoa <lcdkhoa@hotmail.com>`, KHÔNG thêm trailer Co-Authored-By.
- KHÔNG chạm: src/lib/api-fetch.ts, src/lib/auth.ts, src/app/api/media/upload-image/route.ts,
  và các call site của ImagePickerDialog. Lý do trong spec §7.1 và §9.1 — đọc trước khi nghĩ là
  tôi bỏ sót.
- Code comment viết tiếng Anh; trả lời tôi bằng tiếng Việt.
- Kế hoạch có vài chỗ ghi "kiểm tên field trong schema trước khi viết" — làm thật, đừng đoán. Nếu
  code trong kế hoạch lệch với repo thì sửa CODE theo repo, đừng sửa repo theo kế hoạch, và báo tôi
  chỗ lệch đó.
- Phản biện kế hoạch khi thấy sai: nó do tôi viết ở phiên trước, không phải chân lý.

Task 1 sửa prisma/schema.prisma nên phải chạy migration thật vào DB. Trước khi chạy
`npm run db:migrate:deploy`, hỏi tôi xác nhận.
```

## Global Constraints

- **KHÔNG viết test, KHÔNG chạy test.** Owner đã tạm dừng toàn bộ testing từ 2026-07-25 (CLAUDE.md). Cổng chất lượng duy nhất của **mỗi** task: `npm run lint` **và** `npm run build`, cả hai phải xanh. Nợ test được ghi ở §14 của spec, trả sau.
- Mọi write API đi qua `requirePermission(req, action, resource, opts)` (`src/lib/auth.ts`). Không tự kiểm quyền bằng tay.
- Response envelope: `jsonOk(data)` / `jsonError(status, message, extra?)`; mọi handler bọc try/catch và `return handleApiError(error, "<METHOD> <path>")` (`src/lib/api-helpers.ts`).
- Route chạm DB: `export const runtime = "nodejs"` + `export const dynamic = "force-dynamic"`.
- Validate input bằng zod, schema khai trong `src/lib/validation.ts`. Không parse tay.
- Module chỉ chạy trên server: `import "server-only"` ở dòng đầu.
- Prisma: mọi model `@@schema("littlehouse")` + `@@map(...)` snake_case. Sau khi sửa schema phải `npm run db:generate`.
- MUI 9: chỉ dùng `sx`, không dùng system props. Không hardcode màu/kích thước — lấy từ `theme.palette.*` / `theme.typography.*`.
- Tái dụng component `Modern*` sẵn có. **Repo không có `ModernConfirmDialog`** — hộp xác nhận là `ModernDialog` + prop `footer`. Gọi API từ client qua `apiClient` (`src/utils/api-client.ts`), thông báo qua `useSnackbar`.
- i18n: thêm key vào **cả** `src/i18n/messages/vi.ts` và `src/i18n/messages/en.ts`. Không hardcode chuỗi trong component.
- Comment trong code viết bằng **tiếng Anh**. Không viết comment giải thích "thay đổi này làm gì" — chỉ ghi ràng buộc mà code không tự nói được.
- **Git:** mọi commit tác giả `lcdkhoa <lcdkhoa@hotmail.com>`, **KHÔNG** thêm trailer `Co-Authored-By:`.
- Không đụng `src/lib/api-fetch.ts`, `src/lib/auth.ts` (§9.1), `src/app/api/media/upload-image/route.ts` và các call site của `ImagePickerDialog` (§7.1).

---

## File Structure

**Tạo mới**

| File                                                             | Trách nhiệm                                                                                      |
| ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `prisma/migrations/<ts>_course_owner_transfer/migration.sql`     | Bảng + enum + partial unique index viết tay                                                      |
| `src/lib/owner-transfer-core.ts`                                 | Hàm **thuần** `evaluateTransfer` + các type mã lỗi. Không import prisma                          |
| `src/lib/owner-transfer.ts`                                      | `server-only`. Thu thập facts từ Prisma, `acceptOwnerTransfer` (transaction), `resolveRecipient` |
| `src/app/api/courses/[id]/transfer/route.ts`                     | GET trạng thái / POST tạo lời mời / DELETE huỷ                                                   |
| `src/app/api/courses/[id]/transfer/preview/route.ts`             | POST preview cho owner trước khi gửi                                                             |
| `src/app/api/owner-transfers/[id]/route.ts`                      | GET chi tiết cho người nhận                                                                      |
| `src/app/api/owner-transfers/[id]/respond/route.ts`              | POST accept / decline                                                                            |
| `src/app/teach/transfers/[id]/page.tsx`                          | Trang chấp nhận (server component)                                                               |
| `src/app/teach/components/classroom/OwnerTransferPanel.tsx`      | Panel gửi lời mời (owner-only)                                                                   |
| `src/app/teach/components/classroom/OwnerTransferAcceptView.tsx` | UI chấp nhận / từ chối                                                                           |

**Sửa**

| File                                                                                    | Sửa gì                                                                                  |
| --------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| `prisma/schema.prisma`                                                                  | enum `OwnerTransferStatus`, model `CourseOwnerTransfer`, 3 quan hệ ngược                |
| `src/lib/validation.ts`                                                                 | `ownerTransferCreateSchema`, `ownerTransferPreviewSchema`, `ownerTransferRespondSchema` |
| `src/configs/admin-audit-actions.ts`                                                    | 4 action mới                                                                            |
| `src/lib/email/templates.ts`                                                            | `ownerTransferInviteEmail`, `ownerTransferResultEmail`                                  |
| `src/app/teach/components/CourseEditor.tsx`                                             | Mount panel (owner-only) + toast §9.1                                                   |
| `src/app/teach/components/LessonEditor.tsx`, `src/app/teach/components/QuizEditor.tsx`  | Toast §9.1                                                                              |
| `src/i18n/messages/vi.ts`, `src/i18n/messages/en.ts`                                    | Namespace `teach.classroom.ownerTransfer.*` + nhãn audit                                |
| `docs/changelogs.html`, `docs/learning-platform-redesign.md`, `docs/auth.md`, MEMORY.md | Tài liệu                                                                                |

---

## Task 1: Schema, enum, migration

**Files:**

- Modify: `prisma/schema.prisma`
- Create: `prisma/migrations/<timestamp>_course_owner_transfer/migration.sql`

**Interfaces:**

- Consumes: nothing.
- Produces: Prisma client types `CourseOwnerTransfer`, `OwnerTransferStatus` (`"PENDING" | "ACCEPTED" | "DECLINED" | "CANCELLED" | "EXPIRED"`); các task sau dùng `prisma.courseOwnerTransfer.*`.

- [ ] **Step 1: Thêm enum vào `prisma/schema.prisma`**

Đặt cạnh `enum TeacherInviteStatus` (khoảng dòng 1324) để các enum invite nằm cùng chỗ.

```prisma
enum OwnerTransferStatus {
  PENDING
  ACCEPTED
  DECLINED
  CANCELLED
  EXPIRED

  @@schema("littlehouse")
}
```

- [ ] **Step 2: Thêm model vào `prisma/schema.prisma`**

Đặt ngay sau `model CourseTeacher`.

```prisma
// A pending/settled handover of Course.ownerId from one teacher to another
// (D-263). Two-step by design: the recipient must accept, so nobody can be
// forced to hold a course (and its quota/storage) against their will.
// At most one PENDING row per course — enforced by a partial unique index that
// Prisma cannot express (see the migration SQL), which also removes the need
// for pessimistic locking on concurrent accepts.
model CourseOwnerTransfer {
  id       String @id @default(cuid())
  courseId String
  course   Course @relation(fields: [courseId], references: [id], onDelete: Cascade)
  // The owner AT INVITE TIME. Accepting re-checks that Course.ownerId still
  // equals this — otherwise a second, concurrent transfer already landed.
  fromUserId String
  from       User   @relation("OwnerTransferFrom", fields: [fromUserId], references: [id], onDelete: Cascade)
  toUserId   String
  to         User   @relation("OwnerTransferTo", fields: [toUserId], references: [id], onDelete: Cascade)
  status     OwnerTransferStatus @default(PENDING)
  // The old owner's choice, made when sending: stay on as an ACCEPTED
  // co-teacher, or lose all access. Also decides whether the guest share
  // token is cleared on accept.
  keepAsCoTeacher Boolean   @default(true)
  message         String?
  expiresAt       DateTime
  respondedAt     DateTime?
  createdAt       DateTime  @default(now())
  updatedAt       DateTime  @updatedAt

  @@index([courseId, status])
  @@index([toUserId, status])
  @@map("course_owner_transfers")
  @@schema("littlehouse")
}
```

- [ ] **Step 3: Thêm 3 quan hệ ngược**

Trong `model Course`, cạnh `teachers CourseTeacher[]`:

```prisma
  ownerTransfers CourseOwnerTransfer[]
```

Trong `model User`, cạnh các quan hệ co-teacher:

```prisma
  ownerTransfersSent     CourseOwnerTransfer[] @relation("OwnerTransferFrom")
  ownerTransfersReceived CourseOwnerTransfer[] @relation("OwnerTransferTo")
```

- [ ] **Step 4: Sinh migration (chưa áp dụng)**

Run: `npx prisma migrate dev --create-only --name course_owner_transfer`

Tạo bảng mới, không drop gì, nên lệnh này chạy được trong môi trường này (khác với các migration destructive — xem CLAUDE.md).

- [ ] **Step 5: Thêm partial unique index vào cuối file migration vừa sinh**

```sql
-- At most one PENDING transfer per course. Prisma cannot express a partial
-- unique index, so it is hand-authored here. This is also what makes two
-- concurrent accepts impossible without pessimistic locking.
CREATE UNIQUE INDEX "course_owner_transfers_one_pending"
  ON "littlehouse"."course_owner_transfers" ("courseId")
  WHERE "status" = 'PENDING';
```

Lưu ý: tên cột trong SQL phải khớp **đúng** thứ Prisma sinh ra. Mở file migration đọc câu `CREATE TABLE` rồi copy nguyên tên cột (Prisma giữ camelCase khi không có `@map` trên từng field, nên rất có thể là `"courseId"` và `"status"` — vẫn phải kiểm bằng mắt, đừng đoán).

- [ ] **Step 6: Áp dụng migration + sinh lại client**

Run: `npm run db:migrate:deploy && npm run db:generate`
Expected: migration applied, Prisma client regenerated.

- [ ] **Step 7: Cổng chất lượng**

Run: `npm run lint && npm run build`
Expected: cả hai xanh.

- [ ] **Step 8: Commit**

```bash
git add prisma/schema.prisma prisma/migrations
git commit -m "feat(db): add CourseOwnerTransfer model for course ownership handover"
```

---

## Task 2: Lõi thuần `evaluateTransfer`

**Files:**

- Create: `src/lib/owner-transfer-core.ts`

**Interfaces:**

- Consumes: nothing (thuần, không import prisma, không `server-only`).
- Produces: `TransferFacts`, `TransferBlocker`, `TransferWarning`, `TransferEffectCode`, `TransferEvaluation`, `evaluateTransfer(facts): TransferEvaluation`, `TRANSFER_INVITE_TTL_MS`, `TRANSFER_COOLDOWN_MS`.

- [ ] **Step 1: Viết toàn bộ file**

```ts
/**
 * Pure decision core for course ownership transfer (D-263). Given a snapshot of
 * facts about the course and the recipient, decide what blocks the transfer,
 * what merely degrades, and what the transaction will change.
 *
 * Kept free of prisma/server imports so the rule set can be reasoned about (and
 * later tested) without a database. The Prisma-facing collector lives in
 * `src/lib/owner-transfer.ts`.
 */

/** Invite lifetime (spec §6). */
export const TRANSFER_INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
/** Minimum gap between two settled transfers of the same course (spec §6). */
export const TRANSFER_COOLDOWN_MS = 7 * 24 * 60 * 60 * 1000;

export type TransferBlockerCode = "PRIVATE_QUOTA" | "STORAGE_QUOTA" | "CERT_ENABLED_WITH_STUDENTS";

export type TransferWarningCode =
  | "CERT_DISABLED"
  | "STUDENT_CAP_BELOW_CURRENT"
  | "COTEACHER_OVER_LIMIT"
  | "QUIZ_ADVANCED_READONLY"
  | "MODULE_LOCK_READONLY"
  | "APPEARANCE_CHANGE"
  | "IMAGES_STAY_WITH_OLD_OWNER";

export type TransferEffectCode =
  | "MEDIA_MOVED"
  | "SERIES_DETACHED"
  | "SETTINGS_COPIED"
  | "CERT_ISSUER_CLEARED"
  | "COTEACHER_ROW_REMOVED"
  | "OLD_OWNER_STAYS"
  | "SHARE_DISABLED"
  | "STUDENTS_NOTIFIED";

export interface TransferBlocker {
  code: TransferBlockerCode;
  limit: number;
  current: number;
}

export interface TransferWarning {
  code: TransferWarningCode;
  limit?: number;
  current?: number;
}

export interface TransferEvaluation {
  blockers: TransferBlocker[];
  warnings: TransferWarning[];
  effects: TransferEffectCode[];
}

/** Which advanced authoring capabilities a course's saved content already uses. */
export interface CourseAdvancedContent {
  quizMedia: boolean;
  interactiveChart: boolean;
  interactiveClassification: boolean;
  questionGroups: boolean;
  quizRandomPool: boolean;
}

export interface TransferFacts {
  course: {
    visibility: "DRAFT" | "PRIVATE" | "PUBLIC";
    enrollmentCount: number;
    /** PENDING + ACCEPTED co-teachers, EXCLUDING the recipient's own row. */
    coTeacherCount: number;
    /** Sum of MediaAsset.sizeBytes for assets whose courseId is this course. */
    mediaBytes: number;
    inSeries: boolean;
    hasShareToken: boolean;
    certEnabled: boolean;
    certHasIssuer: boolean;
    hasModuleLock: boolean;
    advanced: CourseAdvancedContent;
    /** The old owner's CourseSetting row exists (it IS the course default look). */
    ownerHasSettings: boolean;
    /** bgType of that row; "none" when there is no row. */
    ownerBgType: "none" | "color" | "image";
    ownerThemePreset: string | null;
  };
  recipient: {
    privateCourseCount: number;
    usedBytes: number;
    themePreset: string | null;
    isCoTeacher: boolean;
    limits: {
      maxPrivateCourses: number;
      storageMaxMb: number;
      maxStudentsPerCourse: number;
      coTeachersPerCourse: number;
    };
    flags: {
      courseCertificate: boolean;
      customizeAppearance: boolean;
      moduleAccessLock: boolean;
      quizMedia: boolean;
      interactiveChart: boolean;
      interactiveClassification: boolean;
      questionGroups: boolean;
      quizRandomPool: boolean;
    };
  };
  keepAsCoTeacher: boolean;
}

const MB = 1024 * 1024;

/**
 * Blockers protect the RECIPIENT's account from an invalid state, so they apply
 * to every initiator — including an admin acting on an owner's behalf. Admin
 * bypass exists for the actor's own privileges, not for someone else's quota.
 */
export function evaluateTransfer(facts: TransferFacts): TransferEvaluation {
  const { course, recipient, keepAsCoTeacher } = facts;
  const blockers: TransferBlocker[] = [];
  const warnings: TransferWarning[] = [];
  const effects: TransferEffectCode[] = [];

  // ── Blockers (spec §5.1): account-level quota, or a promise already made ──
  if (
    course.visibility === "PRIVATE" &&
    recipient.privateCourseCount >= recipient.limits.maxPrivateCourses
  ) {
    blockers.push({
      code: "PRIVATE_QUOTA",
      limit: recipient.limits.maxPrivateCourses,
      current: recipient.privateCourseCount,
    });
  }

  const capBytes = recipient.limits.storageMaxMb * MB;
  if (recipient.usedBytes + course.mediaBytes > capBytes) {
    blockers.push({
      code: "STORAGE_QUOTA",
      limit: recipient.limits.storageMaxMb,
      current: Math.round((recipient.usedBytes + course.mediaBytes) / MB),
    });
  }

  if (course.certEnabled && !recipient.flags.courseCertificate && course.enrollmentCount > 0) {
    blockers.push({
      code: "CERT_ENABLED_WITH_STUDENTS",
      limit: 0,
      current: course.enrollmentCount,
    });
  }

  // ── Warnings (spec §5.2): per-course capacity + degraded capability ──
  if (course.certEnabled && !recipient.flags.courseCertificate && course.enrollmentCount === 0) {
    warnings.push({ code: "CERT_DISABLED" });
  }

  if (course.enrollmentCount > recipient.limits.maxStudentsPerCourse) {
    warnings.push({
      code: "STUDENT_CAP_BELOW_CURRENT",
      limit: recipient.limits.maxStudentsPerCourse,
      current: course.enrollmentCount,
    });
  }

  const coTeachersAfter = course.coTeacherCount + (keepAsCoTeacher ? 1 : 0);
  if (coTeachersAfter > recipient.limits.coTeachersPerCourse) {
    warnings.push({
      code: "COTEACHER_OVER_LIMIT",
      limit: recipient.limits.coTeachersPerCourse,
      current: coTeachersAfter,
    });
  }

  const advancedLocked =
    (course.advanced.quizMedia && !recipient.flags.quizMedia) ||
    (course.advanced.interactiveChart && !recipient.flags.interactiveChart) ||
    (course.advanced.interactiveClassification && !recipient.flags.interactiveClassification) ||
    (course.advanced.questionGroups && !recipient.flags.questionGroups) ||
    (course.advanced.quizRandomPool && !recipient.flags.quizRandomPool);
  if (advancedLocked) warnings.push({ code: "QUIZ_ADVANCED_READONLY" });

  if (course.hasModuleLock && !recipient.flags.moduleAccessLock) {
    warnings.push({ code: "MODULE_LOCK_READONLY" });
  }

  const skinChanges = course.ownerThemePreset !== recipient.themePreset;
  const bgLost = course.ownerBgType !== "none" && !recipient.flags.customizeAppearance;
  if (skinChanges || bgLost) warnings.push({ code: "APPEARANCE_CHANGE" });

  // Images can never be attributed to a course (spec §7.1), so this is
  // unconditional rather than detected — pretending to detect it would lie.
  warnings.push({ code: "IMAGES_STAY_WITH_OLD_OWNER" });

  // ── Effects (spec §7): what the transaction will actually change ──
  if (course.mediaBytes > 0) effects.push("MEDIA_MOVED");
  if (course.inSeries) effects.push("SERIES_DETACHED");
  if (course.ownerHasSettings) effects.push("SETTINGS_COPIED");
  if (course.certHasIssuer) effects.push("CERT_ISSUER_CLEARED");
  if (recipient.isCoTeacher) effects.push("COTEACHER_ROW_REMOVED");
  if (keepAsCoTeacher) effects.push("OLD_OWNER_STAYS");
  if (course.hasShareToken && !keepAsCoTeacher) effects.push("SHARE_DISABLED");
  if (course.visibility !== "DRAFT" && course.enrollmentCount > 0) {
    effects.push("STUDENTS_NOTIFIED");
  }

  return { blockers, warnings, effects };
}
```

- [ ] **Step 2: Cổng chất lượng**

Run: `npm run lint && npm run build`
Expected: cả hai xanh.

- [ ] **Step 3: Commit**

```bash
git add src/lib/owner-transfer-core.ts
git commit -m "feat(transfer): add pure evaluation core for owner transfer"
```

---

## Task 3: Lớp server — thu thập facts + transaction nhận khóa

**Files:**

- Create: `src/lib/owner-transfer.ts`

**Interfaces:**

- Consumes: `evaluateTransfer`, `TransferFacts`, `TransferEvaluation`, `TRANSFER_COOLDOWN_MS` (Task 2); `prisma`; `effectiveTier` (`@/lib/subscription-core`); `getLimitForTier`, `hasFeatureForTier` (`@/lib/entitlements`); `FEATURES` (`@/configs/features`); `courseDefaultsFromOwner`, `normalizeCourseSettings` (`@/lib/course-settings`).
- Produces:
  - `resolveRecipient(email): Promise<{ ok: true; user: { id; email; name; tier; tierExpiresAt; themePreset; brandId } } | { ok: false; code: "NOT_TEACHER" }>`
  - `collectFacts(db, courseId, recipient, keepAsCoTeacher): Promise<TransferFacts | null>` — `db` là `prisma` hoặc một `tx`
  - `evaluateForCourse(courseId, recipient, keepAsCoTeacher): Promise<TransferEvaluation | null>`
  - `getCooldown(courseId): Promise<{ blocked: boolean; availableAt: Date | null; lastFromUserId: string | null }>`
  - `acceptOwnerTransfer(transferId: string, actor: { id: string; email: string }): Promise<AcceptResult>`
  - type `AcceptResult`

- [ ] **Step 1: Viết phần thu thập facts + tiện ích**

```ts
import "server-only";
import type { Prisma } from "@prisma/client";
import { FEATURES } from "@/configs/features";
import { courseDefaultsFromOwner, normalizeCourseSettings } from "@/lib/course-settings";
import { getLimitForTier, hasFeatureForTier } from "@/lib/entitlements";
import { prisma } from "@/lib/prisma";
import { effectiveTier } from "@/lib/subscription-core";
import {
  evaluateTransfer,
  TRANSFER_COOLDOWN_MS,
  type TransferEvaluation,
  type TransferFacts,
} from "@/lib/owner-transfer-core";

/**
 * Resolve the invitee by email. Admins are deliberately NOT eligible: an admin
 * bypasses every ownership check (D-196), so making one the owner would make
 * ownership meaningless.
 */
export async function resolveRecipient(email: string): Promise<
  | {
      ok: true;
      user: {
        id: string;
        email: string;
        name: string | null;
        tier: string | null;
        tierExpiresAt: Date | null;
        themePreset: string | null;
        brandId: string | null;
      };
    }
  | { ok: false; code: "NOT_TEACHER" }
> {
  const user = await prisma.user.findUnique({
    where: { email },
    select: {
      id: true,
      email: true,
      name: true,
      role: true,
      banned: true,
      emailVerified: true,
      tier: true,
      tierExpiresAt: true,
      themePreset: true,
      brandId: true,
    },
  });
  if (!user || user.role !== "teacher" || user.banned || !user.emailVerified) {
    return { ok: false, code: "NOT_TEACHER" };
  }
  return { ok: true, user };
}

/** Cooldown state for a course (spec §6). */
export async function getCooldown(
  courseId: string,
): Promise<{ blocked: boolean; availableAt: Date | null; lastFromUserId: string | null }> {
  const last = await prisma.courseOwnerTransfer.findFirst({
    where: { courseId, status: "ACCEPTED" },
    orderBy: { respondedAt: "desc" },
    select: { respondedAt: true, fromUserId: true },
  });
  if (!last?.respondedAt) return { blocked: false, availableAt: null, lastFromUserId: null };
  const availableAt = new Date(last.respondedAt.getTime() + TRANSFER_COOLDOWN_MS);
  return {
    blocked: availableAt.getTime() > Date.now(),
    availableAt,
    lastFromUserId: last.fromUserId,
  };
}
```

- [ ] **Step 2: Thêm `collectFacts` + `evaluateForCourse` vào cùng file**

`prisma.$transaction` không được dùng ở đây — đây là phần đọc, gọi cả trong và ngoài transaction. `tx` truyền vào để bước accept dùng lại đúng hàm này bên trong transaction (tránh hai bộ luật lệch nhau).

```ts
type Db = Prisma.TransactionClient | typeof prisma;

/**
 * Gather everything `evaluateTransfer` needs. Accepts a transaction client so
 * the accept path re-evaluates with the SAME rules inside its transaction —
 * never a snapshot taken when the invite was sent (spec §8.4 step 4).
 */
export async function collectFacts(
  db: Db,
  courseId: string,
  recipient: {
    id: string;
    tier: string | null;
    tierExpiresAt: Date | null;
    themePreset: string | null;
  },
  keepAsCoTeacher: boolean,
): Promise<TransferFacts | null> {
  const course = await db.course.findUnique({
    where: { id: courseId },
    select: {
      visibility: true,
      seriesId: true,
      shareToken: true,
      ownerId: true,
      owner: { select: { themePreset: true } },
      certConfig: {
        select: {
          enabled: true,
          issuerName: true,
          issuerTitle: true,
          signatureKey: true,
          logoKey: true,
        },
      },
    },
  });
  if (!course) return null;

  const [
    enrollmentCount,
    coTeacherCount,
    mediaAgg,
    moduleLockCount,
    advancedCounts,
    ownerSettingRow,
    recipientPrivateCount,
    recipientUsedAgg,
    recipientCoTeacherRow,
  ] = await Promise.all([
    db.enrollment.count({ where: { courseId } }),
    db.courseTeacher.count({
      where: { courseId, status: { in: ["PENDING", "ACCEPTED"] }, userId: { not: recipient.id } },
    }),
    db.mediaAsset.aggregate({
      where: { courseId, status: { not: "FAILED" } },
      _sum: { sizeBytes: true },
    }),
    db.module.count({
      where: {
        courseId,
        OR: [
          { passwordHash: { not: null } },
          { availableFrom: { not: null } },
          { availableUntil: { not: null } },
        ],
      },
    }),
    collectAdvancedContent(db, courseId),
    course.ownerId
      ? db.courseSetting.findUnique({
          where: { userId_courseId: { userId: course.ownerId, courseId } },
        })
      : Promise.resolve(null),
    db.course.count({ where: { ownerId: recipient.id, visibility: "PRIVATE" } }),
    db.mediaAsset.aggregate({
      where: { ownerId: recipient.id, status: { not: "FAILED" } },
      _sum: { sizeBytes: true },
    }),
    db.courseTeacher.findUnique({
      where: { courseId_userId: { courseId, userId: recipient.id } },
      select: { id: true },
    }),
  ]);

  const tier = effectiveTier(recipient.tier, recipient.tierExpiresAt, new Date());
  const [
    maxPrivateCourses,
    storageMaxMb,
    maxStudentsPerCourse,
    coTeachersPerCourse,
    courseCertificate,
    customizeAppearance,
    moduleAccessLock,
    quizMedia,
    interactiveChart,
    interactiveClassification,
    questionGroups,
    quizRandomPool,
  ] = await Promise.all([
    getLimitForTier(tier, FEATURES.MAX_PRIVATE_COURSES),
    getLimitForTier(tier, FEATURES.STORAGE_MAX_MB),
    getLimitForTier(tier, FEATURES.MAX_STUDENTS_PER_COURSE),
    getLimitForTier(tier, FEATURES.CO_TEACHERS_PER_COURSE),
    hasFeatureForTier(tier, FEATURES.COURSE_CERTIFICATE),
    hasFeatureForTier(tier, FEATURES.CUSTOMIZE_APPEARANCE),
    hasFeatureForTier(tier, FEATURES.MODULE_ACCESS_LOCK),
    hasFeatureForTier(tier, FEATURES.QUIZ_MEDIA),
    hasFeatureForTier(tier, FEATURES.INTERACTIVE_CHART),
    hasFeatureForTier(tier, FEATURES.INTERACTIVE_CLASSIFICATION),
    hasFeatureForTier(tier, FEATURES.QUESTION_GROUPS),
    hasFeatureForTier(tier, FEATURES.QUIZ_RANDOM_POOL),
  ]);

  const ownerDefaults = courseDefaultsFromOwner(normalizeCourseSettings(ownerSettingRow));

  return {
    course: {
      visibility: course.visibility,
      enrollmentCount,
      coTeacherCount,
      mediaBytes: mediaAgg._sum.sizeBytes ?? 0,
      inSeries: course.seriesId != null,
      hasShareToken: course.shareToken != null,
      certEnabled: course.certConfig?.enabled ?? false,
      certHasIssuer: !!(
        course.certConfig?.issuerName ||
        course.certConfig?.issuerTitle ||
        course.certConfig?.signatureKey ||
        course.certConfig?.logoKey
      ),
      hasModuleLock: moduleLockCount > 0,
      advanced: advancedCounts,
      ownerHasSettings: ownerSettingRow != null,
      ownerBgType: ownerDefaults.bgType,
      ownerThemePreset: course.owner?.themePreset ?? null,
    },
    recipient: {
      privateCourseCount: recipientPrivateCount,
      usedBytes: recipientUsedAgg._sum.sizeBytes ?? 0,
      themePreset: recipient.themePreset,
      isCoTeacher: recipientCoTeacherRow != null,
      limits: { maxPrivateCourses, storageMaxMb, maxStudentsPerCourse, coTeachersPerCourse },
      flags: {
        courseCertificate,
        customizeAppearance,
        moduleAccessLock,
        quizMedia,
        interactiveChart,
        interactiveClassification,
        questionGroups,
        quizRandomPool,
      },
    },
    keepAsCoTeacher,
  };
}

/** Which paid authoring capabilities the course's saved quiz content relies on. */
async function collectAdvancedContent(db: Db, courseId: string) {
  const questionWhere = { quiz: { lesson: { module: { courseId } } } } as const;
  const [media, chart, classification, group, randomPool] = await Promise.all([
    db.question.count({
      where: {
        ...questionWhere,
        OR: [{ mediaUrl: { not: null } }, { options: { some: { mediaUrl: { not: null } } } }],
      },
    }),
    db.question.count({ where: { ...questionWhere, type: "CHART" } }),
    db.question.count({ where: { ...questionWhere, type: "CLASSIFICATION" } }),
    db.question.count({ where: { ...questionWhere, type: "GROUP" } }),
    db.quiz.count({
      where: {
        lesson: { module: { courseId } },
        OR: [{ poolSize: { not: null } }, { shuffleQuestions: true }, { shuffleOptions: true }],
      },
    }),
  ]);
  return {
    quizMedia: media > 0,
    interactiveChart: chart > 0,
    interactiveClassification: classification > 0,
    questionGroups: group > 0,
    quizRandomPool: randomPool > 0,
  };
}

/** Convenience wrapper for the preview/detail routes (outside a transaction). */
export async function evaluateForCourse(
  courseId: string,
  recipient: {
    id: string;
    tier: string | null;
    tierExpiresAt: Date | null;
    themePreset: string | null;
  },
  keepAsCoTeacher: boolean,
): Promise<TransferEvaluation | null> {
  const facts = await collectFacts(prisma, courseId, recipient, keepAsCoTeacher);
  return facts ? evaluateTransfer(facts) : null;
}
```

**Một hành vi ẩn cần biết, đừng "sửa" nó:** khi `collectFacts` chạy với `db = tx`, các lời gọi `getLimitForTier` / `hasFeatureForTier` bên trong **vẫn đọc ngoài transaction** (chúng dùng `prisma` toàn cục qua catalog cache TTL 60s). Đây là chủ ý: đó là **cấu hình gói**, không phải dữ liệu biến động của khóa — kéo nó vào transaction chỉ làm transaction dài hơn mà không tăng tính đúng. Ngược lại, mọi con số biến động (số học viên, dung lượng, số khóa riêng tư, số trợ giảng) **phải** đọc qua `db` để nằm trong transaction.

Các type sau đã được xác minh trong schema, dùng đúng như viết ở đây: `Visibility` = `DRAFT | PRIVATE | PUBLIC`; `CourseSettings["bgType"]` = `"none" | "color" | "image"`; `CourseSetting` có `@@unique([userId, courseId])` nên compound key là `userId_courseId`; `normalizeCourseSettings(null)` trả về mặc định nên không cần guard null.

Trước khi viết `collectAdvancedContent`, mở `prisma/schema.prisma` kiểm **đúng** tên field: `Module.passwordHash` / `availableFrom` / `availableUntil`, `Question.type` / `mediaUrl`, `QuestionOption.mediaUrl`, `Quiz.poolSize` / `shuffleQuestions` / `shuffleOptions`, `QuestionType` có `CHART` / `CLASSIFICATION` / `GROUP`. Nếu tên khác thì sửa theo schema, **đừng** đổi schema cho khớp code.

- [ ] **Step 3: Thêm `acceptOwnerTransfer` vào cùng file**

```ts
export type AcceptResult =
  | {
      ok: true;
      courseId: string;
      courseTitle: string;
      fromUserId: string;
      toUserId: string;
      keepAsCoTeacher: boolean;
      evaluation: TransferEvaluation;
      visibility: "DRAFT" | "PRIVATE" | "PUBLIC";
      enrollmentCount: number;
    }
  | { ok: false; status: number; code: string; blockers?: TransferEvaluation["blockers"] };

/**
 * Apply an accepted transfer atomically (spec §8.4). Returns a result object
 * instead of throwing so the route maps codes to HTTP without a new error class
 * in the shared api-helpers plumbing.
 *
 * Expiry is handled by the CALLER before this function — flipping a row to
 * EXPIRED inside a transaction that then aborts would roll the flip back, and
 * the stale PENDING row would block every future invite via the partial unique
 * index.
 */
export async function acceptOwnerTransfer(
  transferId: string,
  actor: { id: string; email: string },
): Promise<AcceptResult> {
  return prisma.$transaction(async (tx) => {
    const row = await tx.courseOwnerTransfer.findUnique({
      where: { id: transferId },
      select: {
        id: true,
        courseId: true,
        fromUserId: true,
        toUserId: true,
        status: true,
        keepAsCoTeacher: true,
        course: { select: { title: true, ownerId: true, visibility: true } },
      },
    });
    if (!row) return { ok: false as const, status: 404, code: "NOT_FOUND" };
    if (row.toUserId !== actor.id) return { ok: false as const, status: 403, code: "NOT_INVITEE" };
    if (row.status !== "PENDING") {
      return { ok: false as const, status: 400, code: "ALREADY_RESPONDED" };
    }
    // A second transfer already landed while this invite was pending.
    if (row.course.ownerId !== row.fromUserId) {
      return { ok: false as const, status: 409, code: "OWNER_CHANGED" };
    }

    const recipient = await tx.user.findUnique({
      where: { id: row.toUserId },
      select: {
        id: true,
        role: true,
        banned: true,
        tier: true,
        tierExpiresAt: true,
        themePreset: true,
      },
    });
    if (!recipient || recipient.role !== "teacher" || recipient.banned) {
      return { ok: false as const, status: 409, code: "RECIPIENT_UNAVAILABLE" };
    }

    const facts = await collectFacts(tx, row.courseId, recipient, row.keepAsCoTeacher);
    if (!facts) return { ok: false as const, status: 404, code: "NOT_FOUND" };
    const evaluation = evaluateTransfer(facts);
    if (evaluation.blockers.length > 0) {
      return {
        ok: false as const,
        status: 409,
        code: "TRANSFER_BLOCKED",
        blockers: evaluation.blockers,
      };
    }

    await tx.course.update({
      where: { id: row.courseId },
      data: {
        ownerId: row.toUserId,
        // The series shelf belongs to the old owner personally (spec §7).
        seriesId: null,
        ...(row.keepAsCoTeacher ? {} : { shareToken: null }),
      },
    });

    // Only assets the DB can attribute to the course move. Images always carry
    // courseId: null, so they stay with the old owner (spec §7.1).
    await tx.mediaAsset.updateMany({
      where: { courseId: row.courseId },
      data: { ownerId: row.toUserId },
    });

    // The owner's row IS the course default look, so the appearance fields must
    // follow the ownership or every learner who never customized sees the course
    // reset. focusMode/hideWidgets stay personal and are not copied.
    const ownerSettings = await tx.courseSetting.findUnique({
      where: { userId_courseId: { userId: row.fromUserId, courseId: row.courseId } },
    });
    if (ownerSettings) {
      const look = courseDefaultsFromOwner(normalizeCourseSettings(ownerSettings));
      const appearance = {
        bgType: look.bgType,
        bgColor: look.bgColor,
        bgImage: look.bgImage,
        fontScale: look.fontScale,
        contentWidth: look.contentWidth,
      };
      await tx.courseSetting.upsert({
        where: { userId_courseId: { userId: row.toUserId, courseId: row.courseId } },
        create: { userId: row.toUserId, courseId: row.courseId, ...appearance },
        update: appearance,
      });
    }

    // A certificate may not be signed with a name/signature of someone who no
    // longer teaches the course. `enabled` only survives if the new owner's plan
    // allows it — and a course WITH students never reaches here (blocker above).
    if (facts.course.certEnabled || facts.course.certHasIssuer) {
      await tx.courseCertConfig.updateMany({
        where: { courseId: row.courseId },
        data: {
          issuerName: null,
          issuerTitle: null,
          signatureKey: null,
          logoKey: null,
          ...(facts.recipient.flags.courseCertificate ? {} : { enabled: false }),
        },
      });
    }

    // The new owner must not appear in their own co-teacher list.
    await tx.courseTeacher.deleteMany({ where: { courseId: row.courseId, userId: row.toUserId } });

    if (row.keepAsCoTeacher) {
      // Deliberately NOT quota-checked: exactly one row, exactly one person (the
      // outgoing owner), exactly once. It cannot be replaced if removed, and the
      // invite route's own quota check keeps the total from growing (spec §5.3).
      await tx.courseTeacher.upsert({
        where: { courseId_userId: { courseId: row.courseId, userId: row.fromUserId } },
        create: {
          courseId: row.courseId,
          userId: row.fromUserId,
          invitedById: row.toUserId,
          status: "ACCEPTED",
        },
        update: { status: "ACCEPTED", invitedById: row.toUserId },
      });
    }

    await tx.courseOwnerTransfer.update({
      where: { id: row.id },
      data: { status: "ACCEPTED", respondedAt: new Date() },
    });

    // Audited INSIDE the transaction: the handover cannot be undone, so losing
    // the record is not acceptable (unlike the best-effort post-commit logging
    // used for reversible admin actions).
    await tx.adminAuditLog.create({
      data: {
        actorId: actor.id,
        actorEmail: actor.email,
        resource: "course",
        action: "course.transfer.accept",
        targetId: row.courseId,
        targetLabel: row.course.title,
        detail: {
          fromUserId: row.fromUserId,
          toUserId: row.toUserId,
          keepAsCoTeacher: row.keepAsCoTeacher,
          warnings: evaluation.warnings.map((w) => w.code),
          effects: evaluation.effects,
        },
      },
    });

    return {
      ok: true as const,
      courseId: row.courseId,
      courseTitle: row.course.title,
      fromUserId: row.fromUserId,
      toUserId: row.toUserId,
      keepAsCoTeacher: row.keepAsCoTeacher,
      evaluation,
      visibility: row.course.visibility,
      enrollmentCount: facts.course.enrollmentCount,
    };
  });
}
```

Lý do audit ghi trực tiếp bằng `tx.adminAuditLog.create` thay vì `logAdminAction`: helper đó dùng `prisma` toàn cục và **nuốt lỗi** (`try/catch` rỗng, `src/lib/admin-audit.ts:25`) — hợp cho hành động hoàn tác được, không hợp cho một lần chuyển giao không thể hoàn tác. Ghi trong transaction để bản ghi và việc đổi owner sống chết cùng nhau.

- [ ] **Step 4: Cổng chất lượng**

Run: `npm run lint && npm run build`
Expected: cả hai xanh. Nếu `Prisma.TransactionClient` báo type lỗi, kiểm cách các file khác trong repo gõ tham số `tx` (ví dụ `src/lib/course-backup-restore.ts`) và bám theo đó.

- [ ] **Step 5: Commit**

```bash
git add src/lib/owner-transfer.ts
git commit -m "feat(transfer): add fact collection and atomic accept for owner transfer"
```

---

## Task 4: Zod schema + đăng ký audit action

**Files:**

- Modify: `src/lib/validation.ts` (thêm sau `teacherInviteRespondSchema`, khoảng dòng 1112)
- Modify: `src/configs/admin-audit-actions.ts`

**Interfaces:**

- Produces: `ownerTransferCreateSchema`, `ownerTransferPreviewSchema`, `ownerTransferRespondSchema`; 4 giá trị mới trong `ADMIN_AUDIT_ACTIONS`.

- [ ] **Step 1: Thêm schema vào `src/lib/validation.ts`**

```ts
// Course ownership transfer (D-263). The invitee must resolve to an existing,
// verified, non-banned teacher — checked in the route, not here.
export const ownerTransferPreviewSchema = z.object({
  email: z.string().trim().toLowerCase().email("A valid email is required").max(254),
  keepAsCoTeacher: z.boolean().default(true),
});

export const ownerTransferCreateSchema = z.object({
  email: z.string().trim().toLowerCase().email("A valid email is required").max(254),
  keepAsCoTeacher: z.boolean(),
  message: z.string().trim().max(500).optional(),
});

export const ownerTransferRespondSchema = z.object({
  action: z.enum(["accept", "decline"]),
});
```

- [ ] **Step 2: Đăng ký 4 action, giữ thứ tự alphabet của mảng**

Trong `src/configs/admin-audit-actions.ts`, chèn sau `"course.share.rotate"`:

```ts
  "course.transfer.accept",
  "course.transfer.cancel",
  "course.transfer.decline",
  "course.transfer.request",
```

`resource` dùng `"course"` — đã có trong `ADMIN_AUDIT_RESOURCES`, không thêm gì.

- [ ] **Step 3: Cổng chất lượng**

Run: `npm run lint && npm run build`
Expected: cả hai xanh (`AdminAuditAction` là union nên Task 3/5/6 sẽ không compile nếu thiếu bước này).

- [ ] **Step 4: Commit**

```bash
git add src/lib/validation.ts src/configs/admin-audit-actions.ts
git commit -m "feat(transfer): add validation schemas and audit actions for owner transfer"
```

---

## Task 5: Email template

**Files:**

- Modify: `src/lib/email/templates.ts`

**Interfaces:**

- Consumes: `layout`, `escapeHtml`, `EmailMessage`, `getBrand`, `BrandConfig` (đã có trong file).
- Produces: `ownerTransferInviteEmail(to, input, brand?)`, `ownerTransferResultEmail(to, input, brand?)`.

- [ ] **Step 1: Đọc `src/lib/email/templates.ts` quanh `accountExistsEmail` (dòng ~340) để bám đúng shape `layout({...})` và cách lấy màu brand.**

- [ ] **Step 2: Thêm hai template vào cuối file**

```ts
/**
 * Ownership-transfer invite (D-263). Unlike the co-teacher invite (bell only),
 * a transfer is irreversible, so it also leaves a trace outside the app.
 * Brand is the RECIPIENT's, so the link host matches where they signed up.
 */
export function ownerTransferInviteEmail(
  to: string,
  input: { courseTitle: string; fromName: string; url: string; expiresAt: Date },
  brand: BrandConfig = getBrand(),
): EmailMessage {
  const course = escapeHtml(input.courseTitle);
  const from = escapeHtml(input.fromName);
  const deadline = input.expiresAt.toLocaleDateString("vi-VN");
  return {
    to,
    subject: `[${brand.email.name}] Lời mời nhận quyền sở hữu khóa học "${input.courseTitle}"`,
    html: layout({
      heading: "Lời mời nhận quyền sở hữu khóa học",
      intro: `<strong>${from}</strong> muốn chuyển quyền sở hữu khóa học <strong>${course}</strong> cho bạn. Hãy xem kỹ những thay đổi sẽ xảy ra trước khi đồng ý — sau khi nhận, khóa học thuộc về bạn và các tính năng của khóa sẽ được tính theo gói của bạn. Lời mời hết hạn ngày ${deadline}.`,
      cta: { label: "Xem lời mời", url: input.url },
      outro: "Nếu bạn không mong đợi lời mời này, hãy bỏ qua email — lời mời sẽ tự hết hạn.",
      footnote: `© ${brand.email.name}`,
      fallbackLabel: "Hoặc mở liên kết này:",
      brandName: brand.email.name,
      brandPrimary: brand.ramps.primary[600],
    }),
    text: `${input.fromName} muốn chuyển quyền sở hữu khóa học "${input.courseTitle}" cho bạn. Xem lời mời: ${input.url} (hết hạn ${deadline})`,
  };
}

/** Result of a transfer, sent to the OUTGOING owner. */
export function ownerTransferResultEmail(
  to: string,
  input: { courseTitle: string; toName: string; accepted: boolean; keepAsCoTeacher: boolean },
  brand: BrandConfig = getBrand(),
): EmailMessage {
  const course = escapeHtml(input.courseTitle);
  const who = escapeHtml(input.toName);
  const heading = input.accepted
    ? "Khóa học đã được chuyển giao"
    : "Lời mời chuyển giao bị từ chối";
  const intro = input.accepted
    ? `<strong>${who}</strong> đã nhận quyền sở hữu khóa học <strong>${course}</strong>. ${
        input.keepAsCoTeacher
          ? "Bạn vẫn ở lại khóa học với vai trò trợ giảng."
          : "Bạn không còn quyền truy cập khóa học này."
      } Lưu ý: ảnh bạn đã tải lên vẫn nằm trong thư viện của bạn — nếu xoá, ảnh trong bài học sẽ hỏng.`
    : `<strong>${who}</strong> đã từ chối nhận quyền sở hữu khóa học <strong>${course}</strong>. Khóa học vẫn thuộc về bạn.`;
  return {
    to,
    subject: `[${brand.email.name}] ${heading}: "${input.courseTitle}"`,
    html: layout({
      heading,
      intro,
      footnote: `© ${brand.email.name}`,
      brandName: brand.email.name,
      brandPrimary: brand.ramps.primary[600],
    }),
    text: `${heading}: "${input.courseTitle}" — ${input.toName}`,
  };
}
```

Nếu `layout()` bắt buộc `cta` hoặc `fallbackLabel`, xem chữ ký thật của nó trong cùng file và truyền đủ; đừng đổi `layout`.

- [ ] **Step 3: Cổng chất lượng**

Run: `npm run lint && npm run build`

- [ ] **Step 4: Commit**

```bash
git add src/lib/email/templates.ts
git commit -m "feat(transfer): add owner transfer invite and result email templates"
```

---

## Task 6: Route phía owner — trạng thái, tạo, huỷ, preview

**Files:**

- Create: `src/app/api/courses/[id]/transfer/route.ts`
- Create: `src/app/api/courses/[id]/transfer/preview/route.ts`

**Interfaces:**

- Consumes: `requirePermission` (`@/lib/auth`), `getCourseOwner` (`@/lib/course-access`), `resolveRecipient` / `evaluateForCourse` / `getCooldown` (Task 3), `evaluateTransfer` types (Task 2), `TRANSFER_INVITE_TTL_MS` (Task 2), `ownerTransferCreateSchema` / `ownerTransferPreviewSchema` (Task 4), `createTransactionalNotification` (`@/lib/notifications`), `sendEmail` (`@/lib/email`), `ownerTransferInviteEmail` (Task 5), `logAdminAction` (`@/lib/admin-audit`), `enforceRateLimit` (`@/lib/rate-limit`), `getBrand` (`@/brands/registry`).
- Produces: `GET|POST|DELETE /api/courses/[id]/transfer`, `POST /api/courses/[id]/transfer/preview`.

- [ ] **Step 1: Viết `src/app/api/courses/[id]/transfer/route.ts`**

```ts
import type { NextRequest } from "next/server";
import { getBrand } from "@/brands/registry";
import { logAdminAction } from "@/lib/admin-audit";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requirePermission } from "@/lib/auth";
import { sendEmail } from "@/lib/email";
import { ownerTransferInviteEmail } from "@/lib/email/templates";
import { createTransactionalNotification } from "@/lib/notifications";
import { evaluateForCourse, getCooldown, resolveRecipient } from "@/lib/owner-transfer";
import { TRANSFER_INVITE_TTL_MS } from "@/lib/owner-transfer-core";
import { prisma } from "@/lib/prisma";
import { enforceRateLimit } from "@/lib/rate-limit";
import { ownerTransferCreateSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

const PENDING_SELECT = {
  id: true,
  toUserId: true,
  keepAsCoTeacher: true,
  message: true,
  expiresAt: true,
  createdAt: true,
  to: { select: { email: true, name: true } },
} as const;

/**
 * Expire a stale PENDING invite. Must run OUTSIDE the accept transaction — a
 * flip that rolls back would leave the row PENDING forever and, through the
 * partial unique index, block every future invite for the course.
 */
async function expireIfStale(courseId: string): Promise<void> {
  await prisma.courseOwnerTransfer.updateMany({
    where: { courseId, status: "PENDING", expiresAt: { lt: new Date() } },
    data: { status: "EXPIRED" },
  });
}

// ─── GET /api/courses/[id]/transfer ───────────────────────────────────────────
// Current pending invite (if any) + cooldown state. Owner-only: action "update"
// rather than "read", because requirePermission lets every read through.
export async function GET(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    await requirePermission(req, "update", "course", { courseId: id, requireOwner: true });
    await expireIfStale(id);

    const [pending, cooldown] = await Promise.all([
      prisma.courseOwnerTransfer.findFirst({
        where: { courseId: id, status: "PENDING" },
        select: PENDING_SELECT,
      }),
      getCooldown(id),
    ]);

    return jsonOk({
      pending,
      cooldown: { blocked: cooldown.blocked, availableAt: cooldown.availableAt },
    });
  } catch (error) {
    return handleApiError(error, "GET /api/courses/[id]/transfer");
  }
}

// ─── POST /api/courses/[id]/transfer ──────────────────────────────────────────
export async function POST(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const ctx = await requirePermission(req, "update", "course", {
      courseId: id,
      requireOwner: true,
    });
    const data = ownerTransferCreateSchema.parse(await req.json());

    // Per-course, not per-user: co-owners of the abuse would otherwise get a
    // fresh budget each. Mirrors the announcement brake's identifier convention.
    await enforceRateLimit(`transfer:${id}`, { name: "transfer", limit: 5, windowSec: 86_400 });

    const course = await prisma.course.findUnique({
      where: { id },
      select: { id: true, title: true, ownerId: true },
    });
    if (!course?.ownerId) return jsonError(404, "Course not found");

    const recipient = await resolveRecipient(data.email);
    if (!recipient.ok) return jsonError(400, "NOT_TEACHER");
    if (recipient.user.id === course.ownerId) return jsonError(400, "ALREADY_OWNER");

    await expireIfStale(id);
    const existing = await prisma.courseOwnerTransfer.findFirst({
      where: { courseId: id, status: "PENDING" },
      select: { id: true },
    });
    if (existing) return jsonError(409, "ACTIVE_TRANSFER_EXISTS");

    // Cooldown, with the one exception that keeps a mis-sent transfer fixable:
    // handing the course straight back to the previous owner (spec §6).
    const cooldown = await getCooldown(id);
    if (cooldown.blocked && recipient.user.id !== cooldown.lastFromUserId) {
      return jsonError(409, "TRANSFER_COOLDOWN", { availableAt: cooldown.availableAt });
    }

    const evaluation = await evaluateForCourse(id, recipient.user, data.keepAsCoTeacher);
    if (!evaluation) return jsonError(404, "Course not found");
    if (evaluation.blockers.length > 0) {
      return jsonError(409, "TRANSFER_BLOCKED", { blockers: evaluation.blockers });
    }

    const expiresAt = new Date(Date.now() + TRANSFER_INVITE_TTL_MS);
    // fromUserId is the COURSE OWNER, not the caller: an admin may act on the
    // owner's behalf (requireOwner admin-bypasses) and must not become the
    // outgoing party.
    const created = await prisma.courseOwnerTransfer.create({
      data: {
        courseId: id,
        fromUserId: course.ownerId,
        toUserId: recipient.user.id,
        keepAsCoTeacher: data.keepAsCoTeacher,
        message: data.message ?? null,
        expiresAt,
      },
      select: { id: true },
    });

    const ctaUrl = `/teach/transfers/${created.id}`;
    await createTransactionalNotification({
      userId: recipient.user.id,
      title: "Lời mời nhận quyền sở hữu khóa học",
      body: `Bạn được mời nhận quyền sở hữu khóa "${course.title}".`,
      ctaUrl,
      data: { courseId: id, transferId: created.id, type: "owner_transfer_invite" },
      createdBy: ctx.user!.id,
    });

    try {
      const brand = getBrand(recipient.user.brandId);
      const origin = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
      await sendEmail(
        ownerTransferInviteEmail(
          recipient.user.email,
          {
            courseTitle: course.title,
            fromName: ctx.user!.email,
            url: `${origin}${ctaUrl}`,
            expiresAt,
          },
          brand,
        ),
      );
    } catch (err) {
      // The invite exists and the bell already carries it; a mail failure must
      // not fail the request.
      console.error("[owner-transfer] invite email failed:", err);
    }

    await logAdminAction({
      actor: ctx.user!,
      action: "course.transfer.request",
      resource: "course",
      targetId: id,
      targetLabel: course.title,
      detail: { toUserId: recipient.user.id, keepAsCoTeacher: data.keepAsCoTeacher },
    });

    return jsonOk({ id: created.id, expiresAt, warnings: evaluation.warnings }, 201);
  } catch (error) {
    return handleApiError(error, "POST /api/courses/[id]/transfer");
  }
}

// ─── DELETE /api/courses/[id]/transfer ────────────────────────────────────────
// Idempotent: nothing pending is a successful no-op, not an error.
export async function DELETE(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    // "update", not "delete": cancelling an invite changes the course's transfer
    // state — it is not a course deletion, and must not inherit that capability.
    const ctx = await requirePermission(req, "update", "course", {
      courseId: id,
      requireOwner: true,
    });

    const pending = await prisma.courseOwnerTransfer.findFirst({
      where: { courseId: id, status: "PENDING" },
      select: { id: true, toUserId: true, course: { select: { title: true } } },
    });
    if (!pending) return jsonOk({ cancelled: false });

    await prisma.courseOwnerTransfer.update({
      where: { id: pending.id },
      data: { status: "CANCELLED", respondedAt: new Date() },
    });

    await createTransactionalNotification({
      userId: pending.toUserId,
      title: "Lời mời chuyển quyền đã bị huỷ",
      body: `Lời mời nhận quyền sở hữu khóa "${pending.course.title}" đã bị huỷ.`,
      data: { courseId: id, type: "owner_transfer_cancelled" },
      createdBy: ctx.user!.id,
    });

    await logAdminAction({
      actor: ctx.user!,
      action: "course.transfer.cancel",
      resource: "course",
      targetId: id,
      targetLabel: pending.course.title,
    });

    return jsonOk({ cancelled: true });
  } catch (error) {
    return handleApiError(error, "DELETE /api/courses/[id]/transfer");
  }
}
```

Kiểm hai thứ trước khi chạy: `getBrand` export từ đâu (`@/brands/registry` hay `@/brands/server`) — mở `src/lib/cert-service.ts:116` xem nó import thế nào rồi bám theo; và `logAdminAction` nhận `actor` shape gì (`src/lib/admin-audit.ts:17`), nếu chỉ cần `{ id, email }` thì truyền đúng vậy.

- [ ] **Step 2: Viết `src/app/api/courses/[id]/transfer/preview/route.ts`**

```ts
import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requirePermission } from "@/lib/auth";
import { evaluateForCourse, resolveRecipient } from "@/lib/owner-transfer";
import { ownerTransferPreviewSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// ─── POST /api/courses/[id]/transfer/preview ──────────────────────────────────
// What WOULD happen, so the owner sees blockers/warnings before sending. Creates
// nothing and notifies nobody (mirrors backup/restore/preview).
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    await requirePermission(req, "update", "course", { courseId: id, requireOwner: true });
    const data = ownerTransferPreviewSchema.parse(await req.json());

    const recipient = await resolveRecipient(data.email);
    if (!recipient.ok) return jsonError(400, "NOT_TEACHER");

    const evaluation = await evaluateForCourse(id, recipient.user, data.keepAsCoTeacher);
    if (!evaluation) return jsonError(404, "Course not found");

    return jsonOk({
      recipient: { email: recipient.user.email, name: recipient.user.name },
      ...evaluation,
    });
  } catch (error) {
    return handleApiError(error, "POST /api/courses/[id]/transfer/preview");
  }
}
```

- [ ] **Step 3: Cổng chất lượng**

Run: `npm run lint && npm run build`

- [ ] **Step 4: Commit**

```bash
git add src/app/api/courses/[id]/transfer
git commit -m "feat(transfer): add owner-side transfer invite, cancel and preview routes"
```

---

## Task 7: Route phía người nhận — chi tiết + phản hồi

**Files:**

- Create: `src/app/api/owner-transfers/[id]/route.ts`
- Create: `src/app/api/owner-transfers/[id]/respond/route.ts`

**Interfaces:**

- Consumes: `requireAuth` (`@/lib/auth`), `acceptOwnerTransfer` / `evaluateForCourse` (Task 3), `ownerTransferRespondSchema` (Task 4), `createTransactionalNotification` / `createCourseAnnouncement` (`@/lib/notifications`), `ownerTransferResultEmail` (Task 5), `logAdminAction`.
- Produces: `GET /api/owner-transfers/[id]`, `POST /api/owner-transfers/[id]/respond`.

- [ ] **Step 1: Viết `src/app/api/owner-transfers/[id]/route.ts`**

```ts
import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requireAuth } from "@/lib/auth";
import { evaluateForCourse } from "@/lib/owner-transfer";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// ─── GET /api/owner-transfers/[id] ────────────────────────────────────────────
// Detail + a FRESH evaluation for the accept screen. Anyone who is not the
// invitee (or an admin) gets 404 — never leak that the invite exists.
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const user = await requireAuth(req);

    const row = await prisma.courseOwnerTransfer.findUnique({
      where: { id },
      select: {
        id: true,
        status: true,
        keepAsCoTeacher: true,
        message: true,
        expiresAt: true,
        toUserId: true,
        from: { select: { name: true, email: true } },
        course: { select: { id: true, title: true, excerpt: true, coverImage: true } },
      },
    });
    if (!row || (row.toUserId !== user.id && user.role !== "admin")) {
      return jsonError(404, "Transfer not found");
    }

    const expired = row.status === "PENDING" && row.expiresAt.getTime() < Date.now();
    const recipient = await prisma.user.findUnique({
      where: { id: row.toUserId },
      select: { id: true, tier: true, tierExpiresAt: true, themePreset: true },
    });

    const evaluation =
      row.status === "PENDING" && !expired && recipient
        ? await evaluateForCourse(row.course.id, recipient, row.keepAsCoTeacher)
        : null;

    const enrollmentCount = await prisma.enrollment.count({ where: { courseId: row.course.id } });

    return jsonOk({
      id: row.id,
      status: expired ? "EXPIRED" : row.status,
      keepAsCoTeacher: row.keepAsCoTeacher,
      message: row.message,
      expiresAt: row.expiresAt,
      fromName: row.from.name ?? row.from.email,
      course: row.course,
      enrollmentCount,
      blockers: evaluation?.blockers ?? [],
      warnings: evaluation?.warnings ?? [],
      effects: evaluation?.effects ?? [],
    });
  } catch (error) {
    return handleApiError(error, "GET /api/owner-transfers/[id]");
  }
}
```

- [ ] **Step 2: Viết `src/app/api/owner-transfers/[id]/respond/route.ts`**

```ts
import type { NextRequest } from "next/server";
import { getBrand } from "@/brands/registry";
import { logAdminAction } from "@/lib/admin-audit";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requireAuth } from "@/lib/auth";
import { sendEmail } from "@/lib/email";
import { ownerTransferResultEmail } from "@/lib/email/templates";
import { createCourseAnnouncement, createTransactionalNotification } from "@/lib/notifications";
import { acceptOwnerTransfer } from "@/lib/owner-transfer";
import { prisma } from "@/lib/prisma";
import { ownerTransferRespondSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// ─── POST /api/owner-transfers/[id]/respond ───────────────────────────────────
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const user = await requireAuth(req);
    const { action } = ownerTransferRespondSchema.parse(await req.json());

    const row = await prisma.courseOwnerTransfer.findUnique({
      where: { id },
      select: {
        id: true,
        status: true,
        toUserId: true,
        fromUserId: true,
        expiresAt: true,
        keepAsCoTeacher: true,
        courseId: true,
        course: { select: { title: true } },
        from: { select: { email: true, brandId: true } },
        to: { select: { name: true, email: true } },
      },
    });
    if (!row || row.toUserId !== user.id) return jsonError(404, "Transfer not found");
    if (row.status !== "PENDING") return jsonError(400, "ALREADY_RESPONDED");

    // Expiry is settled BEFORE any transaction: a flip inside a transaction that
    // then aborts would roll back, leaving a stale PENDING row that blocks every
    // future invite through the partial unique index.
    if (row.expiresAt.getTime() < Date.now()) {
      await prisma.courseOwnerTransfer.update({
        where: { id: row.id },
        data: { status: "EXPIRED" },
      });
      return jsonError(400, "EXPIRED");
    }

    if (action === "decline") {
      await prisma.courseOwnerTransfer.update({
        where: { id: row.id },
        data: { status: "DECLINED", respondedAt: new Date() },
      });
      await createTransactionalNotification({
        userId: row.fromUserId,
        title: "Lời mời chuyển quyền bị từ chối",
        body: `${row.to.name ?? row.to.email} đã từ chối nhận khóa "${row.course.title}".`,
        ctaUrl: `/teach/courses/${row.courseId}`,
        data: { courseId: row.courseId, type: "owner_transfer_declined" },
        createdBy: user.id,
      });
      await logAdminAction({
        actor: user,
        action: "course.transfer.decline",
        resource: "course",
        targetId: row.courseId,
        targetLabel: row.course.title,
      });
      return jsonOk({ status: "DECLINED" });
    }

    const result = await acceptOwnerTransfer(row.id, { id: user.id, email: user.email });
    if (!result.ok) {
      return jsonError(
        result.status,
        result.code,
        result.blockers ? { blockers: result.blockers } : undefined,
      );
    }

    // Everything below is best-effort: the handover already committed, so a
    // notification or mail failure must not surface as a failed accept.
    try {
      await createTransactionalNotification({
        userId: result.fromUserId,
        title: "Khóa học đã được chuyển giao",
        body: `${row.to.name ?? row.to.email} đã nhận quyền sở hữu khóa "${result.courseTitle}".`,
        data: { courseId: result.courseId, type: "owner_transfer_accepted" },
        createdBy: user.id,
      });
      if (result.evaluation.effects.includes("STUDENTS_NOTIFIED")) {
        await createCourseAnnouncement({
          courseId: result.courseId,
          title: "Khóa học có giáo viên phụ trách mới",
          body: `Từ nay khóa "${result.courseTitle}" do ${row.to.name ?? row.to.email} phụ trách.`,
          ctaUrl: null,
          data: { courseId: result.courseId, type: "owner_transfer_students" },
          createdBy: user.id,
        });
      }
      await sendEmail(
        ownerTransferResultEmail(
          row.from.email,
          {
            courseTitle: result.courseTitle,
            toName: row.to.name ?? row.to.email,
            accepted: true,
            keepAsCoTeacher: result.keepAsCoTeacher,
          },
          getBrand(row.from.brandId),
        ),
      );
    } catch (err) {
      console.error("[owner-transfer] post-accept notification failed:", err);
    }

    return jsonOk({ status: "ACCEPTED", courseId: result.courseId });
  } catch (error) {
    return handleApiError(error, "POST /api/owner-transfers/[id]/respond");
  }
}
```

- [ ] **Step 3: Cổng chất lượng**

Run: `npm run lint && npm run build`

- [ ] **Step 4: Commit**

```bash
git add src/app/api/owner-transfers
git commit -m "feat(transfer): add recipient detail and accept/decline routes"
```

---

## Task 8: i18n

**Files:**

- Modify: `src/i18n/messages/vi.ts`
- Modify: `src/i18n/messages/en.ts`

**Interfaces:**

- Produces: namespace `teach.classroom.ownerTransfer.*` (dùng bởi Task 9, 10, 11) + 4 nhãn audit.

- [ ] **Step 1: Thêm vào `teach.classroom` trong `vi.ts`**

Đặt ngay sau block `coTeachers`. Cấu trúc lồng đúng như các namespace khác trong file.

```ts
        ownerTransfer: {
          title: "Chuyển quyền sở hữu",
          help: "Chuyển khóa học này cho một giáo viên khác. Họ phải bấm đồng ý; sau khi nhận, mọi tính năng của khóa tính theo gói của họ.",
          emailLabel: "Email giáo viên nhận",
          messageLabel: "Lời nhắn (không bắt buộc)",
          stayAsCoTeacher: "Tôi ở lại làm trợ giảng",
          leaveCourse: "Tôi rời hẳn khỏi khóa học",
          send: "Gửi lời mời chuyển giao",
          sent: "Đã gửi lời mời chuyển giao",
          cancel: "Huỷ lời mời",
          cancelled: "Đã huỷ lời mời",
          pendingTo: "Đang chờ {email} phản hồi",
          expiresAt: "Hết hạn {date}",
          confirmTitle: "Xác nhận chuyển quyền sở hữu",
          confirmBody:
            "Sau khi {email} đồng ý, khóa học sẽ không còn thuộc về bạn. Hành động này không thể hoàn tác.",
          blockersTitle: "Không thể chuyển vì:",
          warningsTitle: "Những thay đổi sẽ xảy ra:",
          effectsTitle: "Hệ thống sẽ tự động:",
          blockers: {
            PRIVATE_QUOTA:
              "Giáo viên nhận đã dùng hết hạn mức khóa học riêng tư ({current}/{limit}).",
            STORAGE_QUOTA:
              "Dung lượng sau khi nhận sẽ vượt hạn mức của họ ({current} MB / {limit} MB).",
            CERT_ENABLED_WITH_STUDENTS:
              "Khóa đang bật chứng chỉ và đã có {current} học viên, nhưng gói của giáo viên nhận không có chứng chỉ. Hãy tắt chứng chỉ trước khi chuyển.",
          },
          warnings: {
            CERT_DISABLED: "Tính năng chứng chỉ của khóa sẽ bị tắt.",
            STUDENT_CAP_BELOW_CURRENT:
              "Lớp đang có {current} học viên, hạn mức của giáo viên nhận là {limit} — học viên hiện tại giữ nguyên nhưng không nhận thêm được.",
            COTEACHER_OVER_LIMIT:
              "Sau chuyển giao khóa có {current} trợ giảng, hạn mức của giáo viên nhận là {limit} — giữ nguyên nhưng không mời thêm được ai.",
            QUIZ_ADVANCED_READONLY:
              "Câu hỏi có ảnh, biểu đồ, phân loại, câu hỏi nhóm hoặc bộ đề ngẫu nhiên sẽ thành chỉ đọc.",
            MODULE_LOCK_READONLY: "Module đang khoá mật khẩu hoặc hẹn giờ sẽ thành chỉ đọc.",
            APPEARANCE_CHANGE: "Giao diện và màu nền của khóa sẽ đổi theo tài khoản người nhận.",
            IMAGES_STAY_WITH_OLD_OWNER:
              "Ảnh đã chèn trong bài học vẫn nằm trong thư viện của giáo viên cũ; nếu họ xoá ảnh, ảnh trong khóa sẽ hỏng.",
          },
          effects: {
            MEDIA_MOVED: "Chuyển video và audio của khóa sang thư viện người nhận.",
            SERIES_DETACHED: "Gỡ khóa khỏi chuỗi khóa học của giáo viên cũ.",
            SETTINGS_COPIED: "Giữ nguyên giao diện mặc định của khóa cho học viên.",
            CERT_ISSUER_CLEARED: "Xoá tên và chữ ký người cấp chứng chỉ, người nhận khai lại.",
            COTEACHER_ROW_REMOVED: "Bỏ người nhận khỏi danh sách trợ giảng.",
            OLD_OWNER_STAYS: "Giữ giáo viên cũ lại làm trợ giảng.",
            SHARE_DISABLED: "Vô hiệu hoá liên kết chia sẻ cho khách.",
            STUDENTS_NOTIFIED: "Thông báo cho học viên đã ghi danh.",
          },
          accept: {
            heading: "Lời mời nhận quyền sở hữu khóa học",
            fromTeacher: "Từ {name}",
            enrolled: "{count} học viên đang học",
            acknowledge: "Tôi đã đọc và đồng ý với các thay đổi ở trên",
            acceptCta: "Nhận khóa học",
            declineCta: "Từ chối",
            accepted: "Bạn đã nhận khóa học này",
            declined: "Bạn đã từ chối lời mời",
            expired: "Lời mời đã hết hạn",
            notPending: "Lời mời này không còn hiệu lực",
          },
          errors: {
            NOT_TEACHER: "Email này không thuộc một tài khoản giáo viên đã xác thực.",
            ALREADY_OWNER: "Người này đã là chủ sở hữu khóa học.",
            ACTIVE_TRANSFER_EXISTS: "Đã có một lời mời chuyển giao đang chờ phản hồi.",
            TRANSFER_COOLDOWN: "Khóa học vừa được chuyển giao, hãy thử lại sau.",
            TRANSFER_BLOCKED: "Không thể chuyển giao vì các lý do bên dưới.",
            OWNER_CHANGED: "Quyền sở hữu khóa học đã thay đổi, lời mời không còn hiệu lực.",
            RECIPIENT_UNAVAILABLE: "Tài khoản giáo viên nhận không còn khả dụng.",
            EXPIRED: "Lời mời đã hết hạn.",
            ALREADY_RESPONDED: "Lời mời này đã được phản hồi.",
          },
          ownershipChanged: "Quyền với khóa học này có thể đã thay đổi. Trang sẽ tải lại.",
        },
```

- [ ] **Step 2: Thêm bản dịch tiếng Anh tương ứng vào `en.ts`, cùng vị trí, cùng cấu trúc key**

Không để trống key nào — mỗi key ở `vi.ts` phải có ở `en.ts`.

- [ ] **Step 3: Thêm 4 nhãn audit vào cả hai file**

Trong `admin.audits.actionLabels` (tên key đã sanitize theo `actionLabelKey()`: dấu chấm → gạch dưới):

```ts
            course_transfer_accept: "Nhận chuyển quyền khóa học",
            course_transfer_cancel: "Huỷ chuyển quyền khóa học",
            course_transfer_decline: "Từ chối chuyển quyền khóa học",
            course_transfer_request: "Gửi lời mời chuyển quyền",
```

- [ ] **Step 4: Cổng chất lượng**

Run: `npm run lint && npm run build`
Expected: xanh. Nếu repo có script kiểm khớp key vi/en thì chạy luôn.

- [ ] **Step 5: Commit**

```bash
git add src/i18n/messages/vi.ts src/i18n/messages/en.ts
git commit -m "feat(transfer): add owner transfer i18n messages"
```

---

## Task 9: Panel gửi lời mời + mount vào CourseEditor

**Files:**

- Create: `src/app/teach/components/classroom/OwnerTransferPanel.tsx`
- Modify: `src/app/teach/components/CourseEditor.tsx` (cạnh chỗ mount `CoTeachersManager`, khoảng dòng 1201-1231)

**Interfaces:**

- Consumes: `apiClient`, `useSnackbar`, `useTranslation`, `ModernTextField`, `ModernButton`, `ModernAlert`, `ModernDialog`, `ModernChip`; API Task 6.
- Produces: default export `OwnerTransferPanel({ courseId, isOwner })`.

- [ ] **Step 1: Đọc `src/app/teach/components/classroom/CoTeachersManager.tsx` toàn bộ.** Panel mới phải giống nó về cấu trúc, cách bắt lỗi (`e.message.includes("CODE")`), và cách render list — không phát minh style mới.

- [ ] **Step 2: Viết `OwnerTransferPanel.tsx`**

Yêu cầu hành vi, viết đúng bằng các primitive đã nêu:

1. `if (!isOwner) return <Typography variant="body2" color="text.secondary">{t("teach.classroom.coTeachers.ownerOnly")}</Typography>;` — tái dụng đúng key đó, không thêm key trùng nghĩa.
2. `useEffect` gọi `apiClient<{ pending, cooldown }>(\`/api/courses/${courseId}/transfer\`)`khi`isOwner`.
3. Nếu `pending != null`: hiện email người nhận (`pending.to.email`), `ModernChip` trạng thái chờ, dòng `expiresAt`, nút **Huỷ lời mời** gọi `apiClient(..., "DELETE")` rồi load lại. Không render form.
4. Nếu `pending == null`: form gồm `ModernTextField` email, hai `Radio` (MUI) cho `keepAsCoTeacher`, `ModernTextField multiline` cho `message`.
5. Nút **Kiểm tra** (hoặc gọi tự động khi email hợp lệ + blur) gọi `POST /api/courses/${courseId}/transfer/preview` với `{ email, keepAsCoTeacher }`; lưu `blockers` / `warnings` / `effects` vào state.
6. Render `blockers` bằng `ModernAlert severity="error"`, `warnings` bằng `severity="warning"`, `effects` bằng `severity="info"`. Nội dung mỗi dòng: `t(\`teach.classroom.ownerTransfer.blockers.${code}\`, { limit, current })` (tương tự cho warnings/effects).
7. Nút **Gửi lời mời chuyển giao** `disabled` khi: `busy`, email rỗng, `blockers.length > 0`, hoặc `cooldown.blocked` (và người nhận không phải owner liền trước — server vẫn là nguồn phán quyết, client chỉ phòng ngừa).
8. Bấm gửi mở `ModernDialog` + `footer` (hai `Button`) xác nhận với `confirmBody`; đồng ý thì `POST /api/courses/${courseId}/transfer`.
9. Bắt lỗi theo mã: nếu `e.message` chứa một trong `NOT_TEACHER`, `ALREADY_OWNER`, `ACTIVE_TRANSFER_EXISTS`, `TRANSFER_COOLDOWN`, `TRANSFER_BLOCKED` thì hiện `t(\`teach.classroom.ownerTransfer.errors.${code}\`)`, ngược lại `t("teach.common.requestFailed")`.
10. Thành công: `snackbar.success(t("teach.classroom.ownerTransfer.sent"))` + load lại.

```tsx
"use client";

import { useCallback, useEffect, useState } from "react";
import { Button, FormControlLabel, Radio, RadioGroup, Stack, Typography } from "@mui/material";
import ModernAlert from "@/components/ModernAlert";
import ModernButton from "@/components/ModernButton";
import ModernChip from "@/components/ModernChip";
import ModernDialog from "@/components/ModernDialog";
import ModernTextField from "@/components/ModernTextField";
import { useTranslation } from "@/contexts/LocaleContext";
import { useSnackbar } from "@/contexts/SnackbarContext";
import { apiClient } from "@/utils/api-client";

interface Coded {
  code: string;
  limit?: number;
  current?: number;
}
interface PendingRow {
  id: string;
  expiresAt: string;
  to: { email: string; name: string | null };
}
interface StatusPayload {
  pending: PendingRow | null;
  cooldown: { blocked: boolean; availableAt: string | null };
}

/**
 * Owner-only panel to hand the course to another teacher (D-263). The recipient
 * must accept, so this only creates/cancels an invite — the ownership write
 * happens in the accept route.
 */
export default function OwnerTransferPanel({
  courseId,
  isOwner,
}: {
  courseId: string;
  isOwner: boolean;
}) {
  const { t } = useTranslation();
  const snackbar = useSnackbar();

  const [status, setStatus] = useState<StatusPayload | null>(null);
  const [email, setEmail] = useState("");
  const [keepAsCoTeacher, setKeep] = useState(true);
  const [message, setMessage] = useState("");
  const [preview, setPreview] = useState<{
    blockers: Coded[];
    warnings: Coded[];
    effects: string[];
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);

  const load = useCallback(async () => {
    try {
      setStatus(await apiClient<StatusPayload>(`/api/courses/${courseId}/transfer`));
    } catch {
      setStatus({ pending: null, cooldown: { blocked: false, availableAt: null } });
    }
  }, [courseId]);

  useEffect(() => {
    if (isOwner) void load();
  }, [isOwner, load]);

  const codeFrom = (msg: string) =>
    [
      "NOT_TEACHER",
      "ALREADY_OWNER",
      "ACTIVE_TRANSFER_EXISTS",
      "TRANSFER_COOLDOWN",
      "TRANSFER_BLOCKED",
    ].find((c) => msg.includes(c));

  const runPreview = async () => {
    if (!email.trim()) return;
    setBusy(true);
    setErr(null);
    try {
      const res = await apiClient<{ blockers: Coded[]; warnings: Coded[]; effects: string[] }>(
        `/api/courses/${courseId}/transfer/preview`,
        "POST",
        { email: email.trim(), keepAsCoTeacher },
      );
      setPreview(res);
    } catch (e) {
      const msg = e instanceof Error ? e.message : "";
      const code = codeFrom(msg);
      setPreview(null);
      setErr(
        code ? t(`teach.classroom.ownerTransfer.errors.${code}`) : t("teach.common.requestFailed"),
      );
    } finally {
      setBusy(false);
    }
  };

  const send = async () => {
    setBusy(true);
    setErr(null);
    try {
      await apiClient(`/api/courses/${courseId}/transfer`, "POST", {
        email: email.trim(),
        keepAsCoTeacher,
        ...(message.trim() ? { message: message.trim() } : {}),
      });
      setConfirming(false);
      setEmail("");
      setMessage("");
      setPreview(null);
      snackbar.success(t("teach.classroom.ownerTransfer.sent"));
      await load();
    } catch (e) {
      const msg = e instanceof Error ? e.message : "";
      const code = codeFrom(msg);
      setConfirming(false);
      setErr(
        code ? t(`teach.classroom.ownerTransfer.errors.${code}`) : t("teach.common.requestFailed"),
      );
    } finally {
      setBusy(false);
    }
  };

  const cancel = async () => {
    setBusy(true);
    try {
      await apiClient(`/api/courses/${courseId}/transfer`, "DELETE");
      snackbar.success(t("teach.classroom.ownerTransfer.cancelled"));
      await load();
    } catch {
      snackbar.error(t("teach.common.requestFailed"));
    } finally {
      setBusy(false);
    }
  };

  if (!isOwner) {
    return (
      <Typography variant="body2" color="text.secondary">
        {t("teach.classroom.coTeachers.ownerOnly")}
      </Typography>
    );
  }

  const pending = status?.pending ?? null;
  const blocked = (preview?.blockers.length ?? 0) > 0;

  return (
    <Stack spacing={2}>
      <Typography variant="caption" color="text.secondary">
        {t("teach.classroom.ownerTransfer.help")}
      </Typography>

      {pending ? (
        <Stack spacing={1}>
          <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
            <ModernChip
              label={t("teach.classroom.coTeachers.status.PENDING")}
              tone="warning"
              size="small"
            />
            <Typography variant="body2" sx={{ fontWeight: 600 }}>
              {t("teach.classroom.ownerTransfer.pendingTo", { email: pending.to.email })}
            </Typography>
          </Stack>
          <Typography variant="caption" color="text.secondary">
            {t("teach.classroom.ownerTransfer.expiresAt", {
              date: new Date(pending.expiresAt).toLocaleDateString(),
            })}
          </Typography>
          <ModernButton buttonVariant="secondary" onClick={cancel} disabled={busy}>
            {t("teach.classroom.ownerTransfer.cancel")}
          </ModernButton>
        </Stack>
      ) : (
        <Stack spacing={2}>
          <ModernTextField
            label={t("teach.classroom.ownerTransfer.emailLabel")}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            onBlur={runPreview}
            fullWidth
            size="small"
          />
          <RadioGroup
            value={keepAsCoTeacher ? "stay" : "leave"}
            onChange={(e) => {
              setKeep(e.target.value === "stay");
              setPreview(null);
            }}
          >
            <FormControlLabel
              value="stay"
              control={<Radio size="small" />}
              label={t("teach.classroom.ownerTransfer.stayAsCoTeacher")}
            />
            <FormControlLabel
              value="leave"
              control={<Radio size="small" />}
              label={t("teach.classroom.ownerTransfer.leaveCourse")}
            />
          </RadioGroup>
          <ModernTextField
            label={t("teach.classroom.ownerTransfer.messageLabel")}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            fullWidth
            size="small"
            multiline
            minRows={2}
          />

          {preview ? (
            <Stack spacing={1}>
              {preview.blockers.map((b) => (
                <ModernAlert key={b.code} severity="error">
                  {t(`teach.classroom.ownerTransfer.blockers.${b.code}`, {
                    limit: b.limit,
                    current: b.current,
                  })}
                </ModernAlert>
              ))}
              {preview.warnings.map((w) => (
                <ModernAlert key={w.code} severity="warning">
                  {t(`teach.classroom.ownerTransfer.warnings.${w.code}`, {
                    limit: w.limit,
                    current: w.current,
                  })}
                </ModernAlert>
              ))}
              {preview.effects.map((code) => (
                <ModernAlert key={code} severity="info">
                  {t(`teach.classroom.ownerTransfer.effects.${code}`)}
                </ModernAlert>
              ))}
            </Stack>
          ) : null}

          {err ? (
            <ModernAlert severity="error" onClose={() => setErr(null)}>
              {err}
            </ModernAlert>
          ) : null}

          <ModernButton
            buttonVariant="primary"
            onClick={() => setConfirming(true)}
            disabled={busy || !email.trim() || blocked || !preview}
          >
            {t("teach.classroom.ownerTransfer.send")}
          </ModernButton>
        </Stack>
      )}

      <ModernDialog
        open={confirming}
        onClose={busy ? () => {} : () => setConfirming(false)}
        title={t("teach.classroom.ownerTransfer.confirmTitle")}
        footer={
          <>
            <Button onClick={() => setConfirming(false)} disabled={busy} color="inherit">
              {t("common.cancel")}
            </Button>
            <Button onClick={send} disabled={busy} variant="contained" color="error">
              {t("teach.classroom.ownerTransfer.send")}
            </Button>
          </>
        }
      >
        <Typography variant="body2" color="text.secondary">
          {t("teach.classroom.ownerTransfer.confirmBody", { email: email.trim() })}
        </Typography>
      </ModernDialog>
    </Stack>
  );
}
```

Kiểm `ModernAlert` có nhận `severity="info"` không; nếu bộ tone của nó khác (`tone` thay vì `severity`) thì dùng đúng API của nó.

- [ ] **Step 3: Mount vào `CourseEditor.tsx`**

Ngay dưới khối `<CoTeachersManager …/>` trong tab Classroom, thêm một `DrawerSection`/khối tiêu đề theo đúng cách section cạnh nó đang làm, rồi:

```tsx
<OwnerTransferPanel courseId={course.id} isOwner={isOwner} />
```

Import ở đầu file cùng nhóm import classroom.

- [ ] **Step 4: Cổng chất lượng**

Run: `npm run lint && npm run build`

- [ ] **Step 5: Commit**

```bash
git add src/app/teach/components/classroom/OwnerTransferPanel.tsx src/app/teach/components/CourseEditor.tsx
git commit -m "feat(transfer): add owner transfer panel to the classroom tab"
```

---

## Task 10: Trang chấp nhận

**Files:**

- Create: `src/app/teach/transfers/[id]/page.tsx`
- Create: `src/app/teach/components/classroom/OwnerTransferAcceptView.tsx`

**Interfaces:**

- Consumes: `getCurrentUser` (`@/lib/auth`), `prisma`, `pageTitleFromLabel` (`@/lib/page-metadata`), API Task 7.
- Produces: route `/teach/transfers/[id]`.

- [ ] **Step 1: Viết `src/app/teach/transfers/[id]/page.tsx`**

Trang này **không** dùng lại `/teach/courses/[id]`: người nhận chưa có quan hệ nào với khóa nên sẽ bị `notFound()` trước khi tới được view (đúng như spec §9 giải thích).

```tsx
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { pageTitleFromLabel } from "@/lib/page-metadata";
import { prisma } from "@/lib/prisma";
import OwnerTransferAcceptView from "../../components/classroom/OwnerTransferAcceptView";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const user = await getCurrentUser();
  if (!user) return {};
  const row = await prisma.courseOwnerTransfer.findUnique({
    where: { id },
    select: { toUserId: true, course: { select: { title: true } } },
  });
  if (!row || row.toUserId !== user.id) return {};
  return pageTitleFromLabel(row.course.title);
}

export default async function OwnerTransferPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await getCurrentUser();
  if (!user) notFound();

  // Only the invitee sees this page. The detail API re-checks the same rule, so
  // this is a UX guard, not the security boundary.
  const row = await prisma.courseOwnerTransfer.findUnique({
    where: { id },
    select: { toUserId: true },
  });
  if (!row || row.toUserId !== user.id) notFound();

  return <OwnerTransferAcceptView transferId={id} />;
}
```

- [ ] **Step 2: Viết `OwnerTransferAcceptView.tsx`**

Bám đúng khung của `InviteAcceptanceView.tsx` (`PageContainer tier="reading"` + `Paper` gradient + icon tròn), khác ở chỗ:

1. `useEffect` load `apiClient(\`/api/owner-transfers/${transferId}\`)`.
2. Nếu `status !== "PENDING"`: chỉ hiện đúng một dòng trạng thái (`accepted` / `declined` / `expired` / `notPending`) + nút về `/teach`.
3. Hiện tên khóa, `fromTeacher`, `enrolled`, `message` nếu có.
4. Ba nhóm `ModernAlert` cho `blockers` (error) / `warnings` (warning) / `effects` (info), dùng đúng các key i18n ở Task 8.
5. `Checkbox` `acknowledge`. Nút **Nhận khóa học** `disabled` khi `!acknowledged || blockers.length > 0 || busy`. Nút **Từ chối** chỉ cần `!busy`.
6. Accept: `POST /api/owner-transfers/${transferId}/respond` `{ action: "accept" }` → thành công thì `router.push(\`/teach/courses/${courseId}\`)`. Từ chối → `router.push("/teach")`.
7. Bắt lỗi theo mã như Task 9, thêm `OWNER_CHANGED`, `RECIPIENT_UNAVAILABLE`, `EXPIRED`, `ALREADY_RESPONDED`.

- [ ] **Step 3: Cổng chất lượng**

Run: `npm run lint && npm run build`

- [ ] **Step 4: Kiểm tay bằng trình duyệt**

`npm run dev`, đăng nhập tài khoản giáo viên A có một khóa, gửi lời mời cho giáo viên B, đăng nhập B, mở link trong bell, kiểm: thấy danh sách cảnh báo, nút bị chặn khi chưa tick, nhận xong thì khóa xuất hiện ở `/teach` của B và biến mất khỏi `/teach` của A (hoặc còn với nhãn trợ giảng nếu chọn ở lại).

- [ ] **Step 5: Commit**

```bash
git add src/app/teach/transfers src/app/teach/components/classroom/OwnerTransferAcceptView.tsx
git commit -m "feat(transfer): add transfer acceptance page for the recipient"
```

---

## Task 11: Toast khi mất quyền giữa phiên

**Files:**

- Modify: `src/app/teach/components/CourseEditor.tsx`
- Modify: `src/app/teach/components/LessonEditor.tsx`
- Modify: `src/app/teach/components/QuizEditor.tsx`

**Interfaces:**

- Consumes: `useSnackbar`, `useRouter`, key `teach.classroom.ownerTransfer.ownershipChanged` (Task 8).
- Produces: không có export mới.

- [ ] **Step 1: Trong mỗi file, tìm handler lưu (chỗ catch lỗi của lệnh `PUT`/`PATCH` chính) và thêm nhánh này TRƯỚC nhánh lỗi chung**

```ts
// A transfer may have landed while this tab was open (D-263): the writer is no
// longer the owner, so every save 403/404s. Say so once and re-render from the
// server instead of letting the user retry into the same wall.
if (msg.includes("403") || msg.includes("404")) {
  snackbar.error(t("teach.classroom.ownerTransfer.ownershipChanged"));
  router.refresh();
  return;
}
```

`apiClient` throw `Error(json.error)` chứ **không** mang status, nên nhánh trên chỉ đúng khi thông điệp có chứa mã. Kiểm thực tế: nếu `apiClient` không đưa status vào message thì **đổi cách phát hiện** — dùng `fetch` trực tiếp ở đúng handler đó và đọc `res.status`, hoặc mở rộng `apiClient` để đính `status` vào Error. Nếu chọn mở rộng `apiClient`, đó là sửa file dùng chung: giữ nguyên hành vi cũ (vẫn `Error(message)`), chỉ **thêm** một thuộc tính `status` vào object Error, và ghi rõ trong comment.

- [ ] **Step 2: Tuyệt đối không bắt 403 tập trung trong `src/lib/api-fetch.ts`**

Nhiều nguồn khác cũng trả 403 (`FEATURE_LOCKED` đang dùng đúng cơ chế đó cho modal upsell, module bị khoá, `assertLearner`). Bắt chung sẽ reload sai chỗ và giết modal upsell.

- [ ] **Step 3: Cổng chất lượng**

Run: `npm run lint && npm run build`

- [ ] **Step 4: Commit**

```bash
git add src/app/teach/components/CourseEditor.tsx src/app/teach/components/LessonEditor.tsx src/app/teach/components/QuizEditor.tsx
git commit -m "feat(transfer): warn and refresh when a stale editor tab loses ownership"
```

---

## Task 12: Tài liệu

**Files:**

- Modify: `docs/changelogs.html` (chỉ `Edit` phần đuôi `];`, KHÔNG đọc cả file ~100k token)
- Modify: `docs/learning-platform-redesign.md`
- Modify: `docs/auth.md`
- Modify: MEMORY.md (thư mục memory của project)

- [ ] **Step 1: Thêm `D-263` vào cuối mảng `DECISIONS[]`**

Một object trên một dòng, đúng format các dòng lân cận (`,{ "id":"D-263", … }`). Nội dung phải nêu: luồng hai bước có accept; nguyên tắc **quota mức tài khoản chặn cứng / capacity mức khóa grandfather + ratchet**; blocker `CERT_ENABLED_WITH_STUDENTS` và lý do (người huỷ lời hứa phải là người đã hứa); sự **bất đối xứng có chủ ý** giữa chứng chỉ (tắt) và proctoring (giữ); cooldown 7 ngày kèm ngoại lệ chuyển ngược; partial unique index thay cho khoá bi quan; hạn chế **ảnh không đi theo khóa** (§7.1) là nợ kỹ thuật đã biết của D-198; audit ghi trong transaction. `tags`: `["Course","Teach","RBAC","Security"]`.

- [ ] **Step 2: `docs/learning-platform-redesign.md`** — thêm một dòng vào phần capabilities: chuyển quyền sở hữu khóa học (owner-only, hai bước, D-263), trỏ tới spec.

- [ ] **Step 3: `docs/auth.md`** — ghi chú `Course.ownerId` **không còn bất biến**: có một đường ghi duy nhất là luồng transfer, owner-only + admin bypass, và mọi gate owner-tier sẽ đổi kết quả ngay khi owner đổi.

- [ ] **Step 4: MEMORY.md** — một dòng chỉ mục: epic owner-transfer đã ship, quyết định của owner về 4 điểm chính sách, và nợ còn lại (ảnh chưa đi theo khóa, chưa có test).

- [ ] **Step 5: Cổng chất lượng + commit**

```bash
npm run lint && npm run build
git add docs
git commit -m "docs: record owner transfer decision D-263 and update auth/north-star docs"
```

---

## Kiểm tra cuối trước khi kết thúc

- [ ] `npm run lint` xanh
- [ ] `npm run build` xanh
- [ ] `npm run format` đã chạy
- [ ] Không có file nào trong danh sách "Cố ý KHÔNG sửa" (§15 spec) bị chạm: `src/lib/api-fetch.ts`, `src/lib/auth.ts`, `src/app/api/media/upload-image/route.ts`, các call site `ImagePickerDialog`
- [ ] Mọi key i18n mới có mặt ở **cả** `vi.ts` và `en.ts`
- [ ] Không có commit nào chứa trailer `Co-Authored-By:`
