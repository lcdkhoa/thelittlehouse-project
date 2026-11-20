# Mã học sinh theo lớp — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.
> Repo này: implementer = OrcaRouter / agy theo `docs/agent-handbook/CONTROLLER.md`; implementer đọc
> `docs/agent-handbook/ANTIGRAVITY.md` + `PROJECT_MEMORY.md` trước Task 1 (D-420).

**Goal:** Chủ khoá đặt mã học sinh theo lớp (sửa tay, tạo tự động theo mẫu, dán `email, mã`); mã hiện ở bảng Học sinh và trong file Sổ điểm .xlsx.

**Architecture:** Bảng mới `ClassStudentCode` (unique `(classId,userId)` và `(classId,codeNorm)`). Một module thuần `src/lib/student-code.ts` chứa mọi luật (dùng cho xem trước ở client và kiểm tra ở server); `student-code-service.ts` đọc ngữ cảnh và ghi một lô trong một transaction. Route `/api/classes/[id]/student-codes` (GET/PUT, chỉ chủ khoá + admin). Hộp thoại mở qua query `?codes=auto|paste`.

**Tech Stack:** Next.js 16 App Router, React 19, MUI 9 (qua `Modern*`), Prisma 7 (Postgres, schema `littlehouse`), zod, exceljs, Vitest + RTL.

**Spec:** `docs/superpowers/specs/2026-11-20-class-student-code-design.md` (đọc trước; plan này không chép lại luật nghiệp vụ §6). Bản mẫu UI: https://claude.ai/artifact/DkyRqDnzM3dJw4NH1JDnW1 (controller gửi ảnh nếu implementer không mở được).

## Global Constraints

- Skill chủ đề: Task 1, 3 ⇒ `database`; Task 4 ⇒ `rbac`; Task 6–8 ⇒ `component-reuse`. Bản cho agent khác ở `.agents/skills/`.
- Không gate theo tier. Không thêm `FEATURE_REGISTRY` key.
- Mã hợp lệ: trim, 1–20 ký tự, regex `/^[\p{L}\p{N}\-_.\/]+$/u`. `codeNorm = code.trim().toUpperCase()`.
- Dán: tối đa 500 dòng không trống; tách bằng `,` `;` hoặc tab; bỏ BOM `﻿` đầu chuỗi; CRLF.
- Ghi chỉ chủ khoá + admin: `requirePermission(req, "update", "class", { courseId, requireOwner: true })`. Co-teacher ⇒ 403.
- Lớp OPEN ⇒ mọi API mã trả 400 `errors.studentCodes.openClass`; UI không hiện cột/nút.
- Mọi chữ người dùng thấy qua i18n, **cả `vi.ts` và `en.ts`**. Chữ hành động kèm icon từ `@/components/icons`.
- Lỗi form 3 tầng (CLAUDE.md): lỗi một ô ⇒ helper text dưới ô; lỗi lô ⇒ `ModernAlert` trong hộp thoại; 500/mạng ⇒ snackbar.
- Không chạy lệnh ghi DB (`db:migrate:deploy`, `db:push`, seed). `npm run db:generate` thì được. Controller tự áp migration.
- Không `npm run format`; chỉ `npx prettier --write <file đã sửa>`. Không `next dev`. Không merge/push/tag.
- Commit: author `lcdkhoa <lcdkhoa@hotmail.com>`, **không** trailer `Co-Authored-By`.

## Review Focus

1. Bảng Học sinh có `onRowClick` điều hướng sang trang học sinh ⇒ bấm ô mã, gõ trong ô nhập, bấm Lưu/Huỷ **không** được điều hướng. (test ở Task 6)
2. Dán từ Excel thật: BOM, CRLF, dòng cuối trống, email viết hoa, khoảng trắng quanh dấu phân cách, mã có chữ tiếng Việt (`ĐỘI-01`). (test ở Task 2)
3. Học sinh rời lớp trong lúc hộp thoại đang mở ⇒ PUT có `userId` không còn trong lớp ⇒ 409, **không dòng nào** được lưu, hộp thoại tải lại dữ liệu. (test ở Task 3 + Task 7)
4. Ô "Bắt đầu từ số" nhận `-1`, `1.5`, rỗng, `999999999` ⇒ lỗi rõ ràng, không treo vòng lặp. (test ở Task 2)
5. Học sinh không có tên (`name` null/rỗng) ⇒ sắp theo tên dùng email làm tên, không ném lỗi. (test ở Task 2)

---

### Task 1: Bảng `ClassStudentCode` + migration

**Files:**
- Modify: `prisma/schema.prisma` (thêm model; thêm quan hệ ngược `studentCodes ClassStudentCode[]` vào `Class` và `User`)
- Create: `prisma/migrations/20261120120000_class_student_codes/migration.sql`

**Interfaces:**
- Produces: Prisma model `ClassStudentCode { id, classId, userId, code, codeNorm, updatedById?, createdAt, updatedAt }`, compound unique `classId_userId`, `classId_codeNorm`.

- [ ] **Step 1: Thêm model** đúng như spec §5, cộng `@@index([userId])` (FK index, D-455 F9).
- [ ] **Step 2: Viết migration tay**, theo khuôn `20261113120000_system_health`:

```sql
-- Mã học sinh theo lớp (spec 2026-11-20). Additive only.
CREATE TABLE "littlehouse"."class_student_codes" (
    "id" TEXT NOT NULL,
    "classId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "codeNorm" TEXT NOT NULL,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "class_student_codes_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "class_student_codes_classId_userId_key" ON "littlehouse"."class_student_codes"("classId", "userId");
CREATE UNIQUE INDEX "class_student_codes_classId_codeNorm_key" ON "littlehouse"."class_student_codes"("classId", "codeNorm");
CREATE INDEX "class_student_codes_userId_idx" ON "littlehouse"."class_student_codes"("userId");
ALTER TABLE "littlehouse"."class_student_codes" ADD CONSTRAINT "class_student_codes_classId_fkey" FOREIGN KEY ("classId") REFERENCES "littlehouse"."classes"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "littlehouse"."class_student_codes" ADD CONSTRAINT "class_student_codes_userId_fkey" FOREIGN KEY ("userId") REFERENCES "littlehouse"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
```

  Tên bảng đã kiểm: `Class` ⇒ `classes`, `User` ⇒ `users`.
- [ ] **Step 3:** `npm run db:generate` ⇒ exit 0. `npx tsc --noEmit` ⇒ không lỗi mới.
- [ ] **Step 4: Commit** `feat(db): bảng class_student_codes cho mã học sinh theo lớp`.

Controller (không phải implementer): `npm run db:migrate:deploy` sau khi duyệt task này.

---

### Task 2: Module luật thuần `student-code.ts`

**Files:**
- Create: `src/lib/student-code.ts` (KHÔNG import `server-only`, KHÔNG import prisma)
- Test: `src/lib/student-code.test.ts`

**Interfaces — Produces (mọi task sau dùng đúng các tên này):**

```ts
export const STUDENT_CODE_MAX_LEN = 20;
export const PASTE_MAX_LINES = 500;
export function normalizeCode(code: string): string;                 // trim().toUpperCase()
export type CodeFormatError = "empty" | "tooLong" | "badChars";
export function validateCodeFormat(raw: string): CodeFormatError | null;

export type ParsedPattern = { prefix: string; suffix: string; digits: number };
export type PatternError = "patternEmpty" | "patternTooLong" | "patternNoHash" | "patternManyHash" | "patternBadChars";
export function parsePattern(raw: string): { ok: true; pattern: ParsedPattern } | { ok: false; error: PatternError };

export type CodeMember = { userId: string; name: string; email: string; code: string | null; firstJoinedAt: string };
export type CodeContext = { members: CodeMember[]; reservedCodes: string[] }; // reserved = mã của người KHÔNG còn trong lớp
export type MemberOrder = "name" | "joined";
export function sortMembers(members: CodeMember[], order: MemberOrder): CodeMember[];

export type AutoInput = { pattern: string; start: number; order: MemberOrder; scope: "blank" | "all" };
export type AutoRow = { userId: string; name: string; oldCode: string | null; newCode: string };
export type AutoPlan =
  | { ok: true; rows: AutoRow[]; skippedReserved: string[] }
  | { ok: false; error: PatternError | "startInvalid" | "overflow"; max?: number };
export function planAuto(ctx: CodeContext, input: AutoInput): AutoPlan;

export type PasteStatus = "new" | "change" | "same" | "notInClass" | "badFormat" | "badCode"
  | "duplicateStudent" | "duplicateCode" | "reserved" | "takenByOther";
export type PasteRow = { line: number; email: string; code: string; status: PasteStatus;
  userId?: string; oldCode?: string | null; refLine?: number; ownerName?: string };
export function planPaste(ctx: CodeContext, text: string): { ok: true; rows: PasteRow[] } | { ok: false; error: "tooManyLines" };

export type Assignment = { userId: string; code: string | null };   // null = bỏ mã
export type BatchConflict = { userId: string; code?: string;
  reason: "notMember" | "badCode" | "duplicateStudent" | "taken" | "reserved"; takenBy?: string };
export function checkBatch(ctx: CodeContext, assignments: Assignment[]): BatchConflict[]; // [] = hợp lệ
```

Luật chi tiết: spec §6.1, §6.3, §6.4 (kể cả thuật toán điểm cố định 4 bước cho `takenByOther`). `sortMembers("name")`: so sánh từ cuối của `name` (name rỗng ⇒ dùng `email`), rồi cả chuỗi, bằng `new Intl.Collator("vi", { sensitivity: "base" })`; `"joined"`: `firstJoinedAt` tăng dần, hoà thì theo tên. `planAuto` với `scope:"blank"` coi mọi mã hiện có + `reservedCodes` là đã dùng; `scope:"all"` chỉ coi `reservedCodes` là đã dùng. `checkBatch` dựng trạng thái cuối (mã hiện tại đè bằng lô) rồi tìm `codeNorm` trùng giữa các em, và trùng với `reservedCodes`.

- [ ] **Step 1: Viết test hỏng** — tối thiểu các ca sau (giá trị chính xác):

```ts
it("validateCodeFormat", () => {
  expect(validateCodeFormat("  12B2-01 ")).toBeNull();
  expect(validateCodeFormat("ĐỘI-01")).toBeNull();
  expect(validateCodeFormat("   ")).toBe("empty");
  expect(validateCodeFormat("A".repeat(21))).toBe("tooLong");
  expect(validateCodeFormat("12B2 01")).toBe("badChars");
});
it("parsePattern", () => {
  expect(parsePattern("12B2-##")).toEqual({ ok: true, pattern: { prefix: "12B2-", suffix: "", digits: 2 } });
  expect(parsePattern("HS###")).toEqual({ ok: true, pattern: { prefix: "HS", suffix: "", digits: 3 } });
  expect(parsePattern("12B2")).toEqual({ ok: false, error: "patternNoHash" });
  expect(parsePattern("#-##")).toEqual({ ok: false, error: "patternManyHash" });
  expect(parsePattern("")).toEqual({ ok: false, error: "patternEmpty" });
});
it("sortMembers by Vietnamese given name", () => {
  // tên: Đạt, Anh, Châu, Bảo ⇒ Anh < Bảo < Châu < Đạt
  expect(sortMembers(fixture, "name").map((m) => m.name)).toEqual(
    ["Phạm Minh Anh", "Trần Gia Bảo", "Lê Ngọc Châu", "Võ Thành Đạt"]);
});
it("sortMembers falls back to email when name is empty", () => { /* name "" không ném, xếp theo email */ });
it("planAuto blank: skips reserved 12B2-09, keeps existing codes", () => {
  // 8 em có 12B2-01..08, 2 em chưa có mã, reserved ["12B2-09"], start 1, pattern "12B2-##"
  // ⇒ rows = 2 dòng, newCode "12B2-10", "12B2-11"; skippedReserved = ["12B2-09"]
});
it("planAuto all: renumbers everyone, old codes not counted as used", () => { /* 10 em ⇒ 01..08,10,11 */ });
it("planAuto overflow", () => {
  expect(planAuto(ctxWith(10, 0), { pattern: "A#", start: 1, order: "name", scope: "all" }))
    .toEqual({ ok: false, error: "overflow", max: 9 });
});
it.each([-1, 1.5, Number.NaN])("planAuto start %s ⇒ startInvalid", (start) => { /* … */ });
it("planAuto start 999999999 with ## ⇒ overflow, returns immediately", () => { /* … */ });
it("planPaste: BOM + CRLF + uppercase email + spaces + tab", () => {
  const text = "﻿LINH.BUI@example.com , 12B2-10\r\nminh.trinh@example.com\t12B2-11\r\n\r\n";
  // ⇒ 2 dòng status "new", line 1 và 2
});
it("planPaste: every status", () => { /* một dòng cho mỗi PasteStatus, refLine đúng cho duplicate* */ });
it("planPaste: valid swap A↔B", () => { /* A có X, B có Y; dán A,Y và B,X ⇒ cả hai "change" */ });
it("planPaste: cascade — B's row rejected ⇒ A taking B's code also rejected", () => {
  // A dán mã của B; dòng B sai định dạng ⇒ B giữ mã cũ ⇒ dòng A "takenByOther", ownerName = tên B
});
it("planPaste: line order does not change statuses", () => { /* đảo dòng, so map email→status */ });
it("planPaste: 501 non-empty lines ⇒ tooManyLines", () => { /* … */ });
it("checkBatch", () => { /* notMember, badCode, duplicateStudent, taken (takenBy), reserved; swap hợp lệ ⇒ [] ; null bỏ mã ⇒ [] */ });
```

- [ ] **Step 2:** `npx vitest run src/lib/student-code.test.ts` ⇒ FAIL (module chưa có).
- [ ] **Step 3: Implement** các hàm trên.
- [ ] **Step 4:** chạy lại ⇒ PASS; đọc dòng `Tests` để chắc số test > 0.
- [ ] **Step 5: Commit** `feat(student-code): luật thuần cho mã học sinh`.

---

### Task 3: Service đọc/ghi mã

**Files:**
- Create: `src/lib/student-code-service.ts` (`import "server-only"` đầu file)
- Test: `src/lib/student-code-service.test.ts` (mock `@/lib/prisma` theo khuôn `class-service.test.ts`)

**Interfaces:**
- Consumes: Task 1 model; Task 2 `CodeContext`, `Assignment`, `BatchConflict`, `checkBatch`, `normalizeCode`; `getClassMemberIds` (`src/lib/class-roster.ts`).
- Produces:

```ts
export class StudentCodeConflictError extends Error { conflicts: BatchConflict[] }
export async function getCodeContext(classId: string, db?: Prisma.TransactionClient): Promise<CodeContext>;
export async function getCodeMap(classId: string): Promise<Map<string, string>>; // userId → code, chỉ em trong lớp
export async function saveCodes(classId: string, assignments: Assignment[], actorId: string): Promise<{ saved: number }>;
```

- `getCodeContext`: tập em = `getClassMemberIds(classId)`; `name = user.name?.trim() || user.email`; `firstJoinedAt` = `min(joinedAt)` trên **mọi** `ClassMembership` của em ở lớp này (ISO string); `reservedCodes` = mã của các dòng `ClassStudentCode` có `userId` ngoài tập em.
- `saveCodes`: trong `prisma.$transaction(..., { isolationLevel: "Serializable" })`: kiểm lớp tồn tại và `kind === "MANAGED"` (OPEN ⇒ `new DomainError("errors.studentCodes.openClass", 400)`); đọc lại ngữ cảnh trong tx; `checkBatch` khác rỗng ⇒ ném `StudentCodeConflictError`; ghi: `code: null` ⇒ xoá dòng; còn lại upsert với `code` đã trim, `codeNorm`, `updatedById = actorId`. Hoán đổi không được vấp unique index (spec §12 — tự chọn cách, ghi lý do trong comment).

- [ ] **Step 1: Test hỏng:** `getCodeContext` (ACTIVE: em đã rời ⇒ mã vào `reservedCodes`; em vào lại lớp ⇒ `firstJoinedAt` là lần đầu); `saveCodes` lớp OPEN ⇒ DomainError 400; userId ngoài lớp ⇒ `StudentCodeConflictError` reason `notMember` và **không lệnh ghi nào được gọi**; một lô có 1 xung đột trong 3 dòng ⇒ không ghi dòng nào; `code: null` ⇒ gọi delete; swap A↔B ⇒ thành công, `saved: 2`.
- [ ] **Step 2:** `npx vitest run src/lib/student-code-service.test.ts` ⇒ FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4:** chạy lại ⇒ PASS.
- [ ] **Step 5: Commit** `feat(student-code): service đọc ngữ cảnh và ghi lô mã`.

---

### Task 4: Route `/api/classes/[id]/student-codes`

**Files:**
- Create: `src/app/api/classes/[id]/student-codes/route.ts`
- Modify: `src/lib/validation.ts` (thêm `studentCodesPutSchema`)
- Test: `src/app/api/classes/[id]/student-codes/route.test.ts`

**Interfaces:**
- Consumes: Task 3 `getCodeContext`, `saveCodes`, `StudentCodeConflictError`; `resolveClassCourse`; `requirePermission`.
- Produces:
  - `GET` ⇒ `jsonOk(CodeContext)`.
  - `PUT` body `{ assignments: { userId: string; code: string | null }[] }` (zod: `userId` min 1; `code` `z.string().max(40).nullable()`; mảng min 1, max 500) ⇒ `jsonOk({ saved })`; xung đột ⇒ `jsonError(409, "errors.studentCodes.conflict", { conflicts })`.

Cả hai verb: `const { courseId } = await resolveClassCourse(id)` rồi `requirePermission(req, "update", "class", { courseId, requireOwner: true })` — GET cũng dùng `"update"` vì `read` là công khai (comment lý do). `runtime = "nodejs"`, `dynamic = "force-dynamic"`, try/catch ⇒ `handleApiError`. GET trên lớp OPEN ⇒ 400 `errors.studentCodes.openClass`.

- [ ] **Step 1: Test hỏng** (theo khuôn `members/route.rbac.test.ts`): GET và PUT × 4 vai — chủ khoá 200, co-teacher ACCEPTED 403, admin 200, học sinh 403; chưa đăng nhập 401; lớp OPEN 400; lớp không tồn tại 404; PUT body sai ⇒ 400; service ném conflict ⇒ 409 với `details.conflicts` đúng nguyên văn.
- [ ] **Step 2:** `npx vitest run "src/app/api/classes/[id]/student-codes"` ⇒ FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4:** chạy lại ⇒ PASS.
- [ ] **Step 5: Commit** `feat(api): GET/PUT mã học sinh của lớp (chỉ chủ khoá + admin)`.

---

### Task 5: Cột Mã HS trong file Sổ điểm .xlsx

**Files:**
- Modify: `src/lib/classroom-excel.ts` (`buildClassroomWorkbook`)
- Modify: `src/i18n/messages/vi.ts`, `src/i18n/messages/en.ts` (`teach.gradebook.excel.colStudentCode`)
- Test: `src/lib/classroom-excel.test.ts`

**Interfaces:**
- Consumes: Task 3 `getCodeMap(classId)`.

Thêm cột "Mã HS" / "Student code" ngay sau cột STT ở cả 3 sheet; em chưa có mã ⇒ ô trống `""`; giá trị qua `sanitizeExcelText`. Sheet 1 dời `avgCol` và vòng căn giữa (+1); sheet 2, 3 dời chỉ số cột căn giữa (+1). Frozen `xSplit` tăng 1. `gradebookToCsv` không đổi.

- [ ] **Step 1: Test hỏng:** header ô B1 của cả 3 sheet = `"Mã HS"` (locale vi); em có mã ⇒ đúng mã ở cột B; em chưa có mã ⇒ `""`; mã `"=1+1"` ⇒ `"'=1+1"`; cột điểm TB sheet 1 vẫn đúng giá trị (dời cột không làm lệch).
- [ ] **Step 2:** `npx vitest run src/lib/classroom-excel.test.ts` ⇒ FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4:** chạy lại ⇒ PASS (mọi test cũ của file vẫn xanh).
- [ ] **Step 5: Commit** `feat(gradebook): cột Mã HS trong file Excel`.

---

### Task 6: Cột Mã HS + sửa tay trên bảng Học sinh

**Files:**
- Create: `src/app/teach/classroom/[courseId]/students/StudentCodeCell.tsx` + `.test.tsx`
- Modify: `src/app/teach/classroom/[courseId]/students/RosterTable.tsx` (+ `.test.tsx`)
- Modify: `src/app/teach/classroom/[courseId]/students/page.tsx` (+ `page.test.tsx`)
- Modify: `vi.ts`, `en.ts` (khối `teach.class.codes.*`, xem bảng chữ cuối Task 7)

**Interfaces:**
- Consumes: Task 2 `validateCodeFormat`, `STUDENT_CODE_MAX_LEN`; Task 3 `getCodeMap`; Task 4 PUT.
- Produces:
  - `RosterRow.code: string | null` (field mới).
  - `RosterTable` props mới: `canEditCodes: boolean`, `codesNotice?: React.ReactNode` (render ở đầu thân `ModernPanel`, trên bảng).
  - `StudentCodeCell({ classId, userId, studentName, code, canEdit }: { classId: string; userId: string; studentName: string; code: string | null; canEdit: boolean })`.

Page: `canEditCodes = activeClass?.kind === "MANAGED" && (user.role === "admin" || course.ownerId === user.id)` (lấy `user` từ `requireClassroomAccess`). Lớp MANAGED (ACTIVE và ENDED) ⇒ đọc `getCodeMap` và gán `code` vào từng hàng; lớp OPEN ⇒ không có cột Mã HS. **Giữ nguyên** sort hiện tại. Ô tìm kiếm khớp thêm theo mã. `codesNotice` = dòng cảnh báo "N em chưa có mã" + nút link "Tạo mã" tới `?class=<id>&codes=auto`, chỉ khi `canEditCodes && N > 0`.

`StudentCodeCell`: `canEdit=false` ⇒ chỉ chữ (mono), không nút. `canEdit=true`: có mã ⇒ nút mã + `PencilIcon`; chưa có ⇒ nút viền nét đứt "Thêm mã" + `PlusIcon`; bấm ⇒ `ModernTextField` (`id` ổn định, `error`, `helperText`) + nút Lưu (`CheckIcon`) + Huỷ (`XIcon`). Enter lưu, Esc huỷ, rỗng = bỏ mã (`code: null`). Kiểm `validateCodeFormat` trước khi gọi PUT; 409 ⇒ helper text theo `conflicts[0].reason` (`taken` kèm `takenBy`); lỗi khác ⇒ snackbar. Thành công ⇒ snackbar + `router.refresh()`. **Mọi click/keydown trong ô gọi `stopPropagation()`** để không kích hoạt `onRowClick`.

- [ ] **Step 1: Test hỏng** (`StudentCodeCell.test.tsx`, `RosterTable.test.tsx`, `page.test.tsx`):
  - co-teacher (`canEdit=false`): thấy `12B2-07`, không có button nào trong ô;
  - chủ khoá: bấm ô ⇒ có textbox; gõ `12B2 07` + Enter ⇒ helper text lỗi `badChars`, `fetch` **không** được gọi;
  - PUT trả 409 `taken` `takenBy: "Nguyễn Thu Hà"` ⇒ helper text chứa "Nguyễn Thu Hà";
  - xoá trống + Enter ⇒ PUT body `{ assignments: [{ userId, code: null }] }`;
  - bấm ô mã và gõ phím trong ô ⇒ `router.push` (điều hướng hàng) **không** được gọi;
  - `RosterTable`: `codesNotice` hiện khi được truyền; tìm "12b2-07" lọc ra đúng hàng;
  - `page`: lớp OPEN ⇒ không có cột Mã HS; lớp ENDED + chủ khoá ⇒ `canEditCodes` true; co-teacher ⇒ false; thứ tự hàng vẫn theo `percent` tăng dần.
- [ ] **Step 2:** chạy 3 file test ⇒ FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4:** chạy lại ⇒ PASS.
- [ ] **Step 5: Commit** `feat(classroom): cột Mã HS và sửa mã tại chỗ trên bảng Học sinh`.

---

### Task 7: Hộp thoại Mã học sinh (tạo tự động + dán)

**Files:**
- Create: `src/app/teach/classroom/[courseId]/students/StudentCodesDialog.tsx` + `.test.tsx`
- Modify: `src/app/teach/classroom/[courseId]/students/page.tsx` (nút + render hộp thoại)
- Modify: `vi.ts`, `en.ts`

**Interfaces:**
- Consumes: Task 2 `planAuto`, `planPaste`, `CodeContext`; Task 4 GET/PUT.
- Produces: `StudentCodesDialog({ classId, classTitle }: { classId: string; classTitle: string })` — tự đọc `useSearchParams().get("codes")`: `"auto"` | `"paste"` ⇒ mở ở tab tương ứng; giá trị khác ⇒ đóng. Đóng = `router.replace` bỏ param `codes`, giữ `class`.

Page: khi `canEditCodes` ⇒ nút `ModernButton` "Mã học sinh" (`TagIcon` từ `@/components/icons` — không vẽ icon mới; tab Tạo tự động dùng `SparkleIcon`, tab Dán dùng `ClipboardCheckIcon`, nút "Tạo mã" dùng `SparkleIcon`) là link tới `?class=<id>&codes=auto`; lớp ACTIVE đặt cạnh `AddStudentsDialog` trong cùng hàng; lớp ENDED nằm một mình ở vị trí đó. Render `<StudentCodesDialog>` khi `canEditCodes`.

Hộp thoại (`ModernDialog`, `ModernTabs`): mở ⇒ GET ngữ cảnh (đang tải ⇒ spinner trong thân). Tab tự động: ô Mẫu mã (mặc định `"<tên lớp>-##"`, bỏ khoảng trắng của tên lớp; tên lớp rỗng ⇒ `"HS-##"`) kèm `ModernHelpTooltip` có nội dung như bản mẫu; ô Bắt đầu từ số (mặc định 1); chọn thứ tự; radio phạm vi; cảnh báo đánh số lại khi `scope:"all"` và có mã đổi; bảng xem trước. Tab dán: textarea + `ModernAlert` info + bảng kết quả với `ModernChip` theo trạng thái + dòng tóm tắt đếm. Nút áp dụng gửi PUT với `rows` của kế hoạch hiện tại (client gửi kết quả đã tính, server chỉ kiểm — spec §11). 409 ⇒ `ModernAlert` error trong hộp thoại + GET lại ngữ cảnh + tính lại xem trước. Thành công ⇒ đóng, snackbar, `router.refresh()`. Kế hoạch lỗi (mẫu sai…) ⇒ lỗi dưới ô Mẫu mã, nút áp dụng vẫn bấm được và focus vào ô lỗi.

**Chữ cố định (vi / en)** — key đặt trong `teach.class.codes.*`, implementer tự đặt tên:

| vi | en |
|---|---|
| Mã học sinh | Student codes |
| Mã HS | Student code |
| Thêm mã | Add code |
| {n} em chưa có mã học sinh. Mã dùng để ghép các trang tính khi xuất Sổ điểm. | {n} students have no student code. Codes link the sheets when you export the gradebook. |
| Tạo mã | Create codes |
| Tạo tự động | Generate |
| Dán từ sổ lớp | Paste from class list |
| Mẫu mã | Code pattern |
| Dấu # là chỗ điền số thứ tự. Mỗi dấu # là một chữ số. Các ký tự khác giữ nguyên. | Each # is one digit of the running number. Other characters stay as typed. |
| Chỉ dùng một cụm dấu # liền nhau. Muốn đủ số cho lớp đông thì thêm dấu #. | Use one group of # only. Add another # if the class needs more numbers. |
| Bắt đầu từ số | Start at |
| Số đã có người dùng được bỏ qua. | Numbers already in use are skipped. |
| Theo tên, như sổ lớp | By given name, like the class register |
| Theo ngày vào lớp | By date joined |
| Chỉ em chưa có mã ({n} em) | Only students without a code ({n}) |
| Đánh số lại cả lớp ({n} em) | Renumber the whole class ({n}) |
| Mã của {n} em sẽ đổi. Các file Sổ điểm đã xuất trước đây sẽ không còn khớp mã. | {n} codes will change. Gradebook files exported earlier will no longer match. |
| Mã đầu tiên: {code} | First code: {code} |
| bỏ qua {codes} (em đã rời lớp) | skipping {codes} (students who left) |
| Tạo {n} mã | Create {n} codes |
| Mỗi dòng một em: email, mã. Dán thẳng hai cột từ Excel cũng được. | One student per line: email, code. You can paste two columns from Excel. |
| Chỉ gán mã cho em đã ở trong lớp. Email chưa có trong lớp được báo lại: thêm em vào lớp rồi dán lại dòng đó. | Codes are only assigned to students already in this class. Add missing students first, then paste those lines again. |
| Gán {n} mã · bỏ qua {m} dòng | Assign {n} codes · skip {m} lines |
| Đã tạo {n} mã học sinh | Created {n} student codes |
| Đã gán {n} mã học sinh | Assigned {n} student codes |
| Dữ liệu lớp vừa thay đổi. Đã tải lại, hãy xem lại trước khi lưu. | The class changed while you were editing. It has been reloaded; check the preview and save again. |

Thông điệp của mỗi `PatternError`, `CodeFormatError`, `PasteStatus`, `BatchConflict.reason`: implementer viết theo giọng các dòng trên, vi + en, nói lỗi gì và sửa thế nào (ví dụ `overflow`: "## chỉ đủ cho số đến 99. Thêm một dấu # vào mẫu.").

- [ ] **Step 1: Test hỏng** (`StudentCodesDialog.test.tsx`, mock `apiFetch` + `next/navigation` theo khuôn `AddStudentsDialog.test.tsx`):
  - `?codes=auto` ⇒ hộp thoại mở, tab Tạo tự động; không có param ⇒ không render;
  - ngữ cảnh 8 em có mã + 2 em chưa có + reserved `12B2-09` ⇒ xem trước có `12B2-10`, `12B2-11`, dòng "bỏ qua 12B2-09"; nút "Tạo 2 mã";
  - gõ mẫu `12B2` ⇒ lỗi `patternNoHash` dưới ô; bấm áp dụng ⇒ không gọi PUT, focus ô mẫu;
  - chọn "Đánh số lại cả lớp" ⇒ cảnh báo đổi mã hiện;
  - tab dán: dán 3 dòng (1 new, 1 notInClass, 1 badFormat) ⇒ nút "Gán 1 mã · bỏ qua 2 dòng"; áp dụng ⇒ PUT body chỉ 1 assignment;
  - PUT 409 ⇒ alert lỗi trong hộp thoại, GET được gọi lần 2, hộp thoại vẫn mở;
  - PUT 200 ⇒ `router.replace` không còn `codes`, `router.refresh` được gọi.
- [ ] **Step 2:** chạy test ⇒ FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4:** chạy lại ⇒ PASS.
- [ ] **Step 5: Commit** `feat(classroom): hộp thoại tạo và dán mã học sinh`.

---

### Task 8: Cảnh báo thiếu mã ở tab Sổ điểm

**Files:**
- Modify: `src/app/teach/components/GradebookView.tsx` (+ test hiện có của nó)
- Modify: `src/app/teach/classroom/[courseId]/gradebook/page.tsx` (+ `page.test.tsx`)
- Modify: `vi.ts`, `en.ts`

**Interfaces:**
- Consumes: Task 3 `getCodeMap`, `getClassMemberIds`.
- Produces: `GradebookView` props mới, đều tuỳ chọn: `missingCodeCount?: number`, `createCodesHref?: string | null`.

Page (lớp MANAGED): `missingCodeCount` = số em trong `getClassMemberIds` không có trong `getCodeMap`; `createCodesHref` = `/teach/classroom/<courseId>/students?class=<id>&codes=auto` khi người xem là chủ khoá/admin, ngược lại `null`. `GradebookView`: `canExport && missingCodeCount > 0` ⇒ `ModernAlert severity="warning"` dưới hàng nút xuất: "{n} em chưa có mã học sinh. Cột Mã HS của các em này sẽ để trống trong file." / "{n} students have no student code. Their Student code cells will be empty in the file." + nút link "Tạo mã trước" / "Create codes first" khi `createCodesHref`. Nút xuất không đổi hành vi. Các nơi khác gọi `GradebookView` không truyền prop mới ⇒ không đổi gì.

- [ ] **Step 1: Test hỏng:** `canExport` + 3 em thiếu ⇒ alert có "3"; co-teacher (`createCodesHref=null`) ⇒ alert không có nút; `canExport=false` (khoá Ultra) ⇒ không alert; `missingCodeCount=0` ⇒ không alert; nút xuất vẫn gọi export khi có alert.
- [ ] **Step 2:** chạy test ⇒ FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4:** chạy lại ⇒ PASS.
- [ ] **Step 5: Commit** `feat(gradebook): cảnh báo em chưa có mã trước khi xuất`.

---

### Task 9: Cổng toàn nhánh (implementer) · đóng việc (controller)

- [ ] **Step 1 (implementer):** chạy đủ cổng G1–G7 trong `ANTIGRAVITY.md` (`npm run lint`, `npx tsc --noEmit`, i18n check, `npx vitest run`, `npm run test:new-files`…). Mọi cổng xanh, ghi số test vào digest.
- [ ] **Step 2 (controller):** `npm run db:migrate:deploy`; đột biến mỗi test mới; `npm run build`; thử bằng `verify` skill với tài khoản chủ khoá và co-teacher (bảng Học sinh, hộp thoại, tải .xlsx).
- [ ] **Step 3 (controller):** review 4 vai (CONTROLLER.md §5); Decision Log `D-<n>`; cập nhật `docs/learning-platform-redesign.md` mục class nếu có liệt kê tính năng lớp; memory.
