# Bài tập viết nhiều câu (APTIS Writing) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Cho phép một lesson `ASSIGNMENT` chứa nhiều câu viết (ô ngắn/dài, giới hạn số từ, điểm riêng từng câu, đáp án gợi ý + giải thích), đồng thời vá bug bài tập chưa cấu hình bị ẩn form nộp bài im lặng.

**Architecture:** Thêm **một** cột JSON `Assignment.questions`; bài làm trong R2 đổi sang `{ answers: { [questionId]: string | doc } }` nhưng vẫn đọc được định dạng cũ. Toàn bộ logic thuần (đếm từ, đọc/ghi bài làm hai định dạng, strip đáp án, điều kiện mở gợi ý) nằm trong một module thuần mới `src/lib/assignment-questions.ts`. Điểm từng câu tái dùng cột `Submission.rubricScores` và cơ chế `effectiveGrade` đã có trong `SubmissionsManager`. Không đụng engine quiz.

**Tech Stack:** Next.js 16 App Router, React 19, MUI 9 + Emotion, Prisma 7 / PostgreSQL (schema `littlehouse`), Zod 4, Tiptap (`SubmissionEditor`), Cloudflare R2.

**Spec:** `docs/superpowers/specs/2026-07-26-assignment-writing-questions-design.md`

## Global Constraints

- **Không viết và không chạy test** (chỉ thị owner 2026-07-25). Cổng chất lượng duy nhất: `npm run build` + `npm run lint`, cả hai phải xanh. Nợ test ghi lại, không hạ `coverage-baseline.json` hay floor 90%.
- **Không thêm feature key mới** vào `FEATURE_REGISTRY`. Tính năng miễn phí.
- **Mọi chuỗi hiển thị phải có cả `vi` và `en`** trong `src/i18n/messages/`. Không hardcode chuỗi trong component.
- **KHÔNG gắn `.refine()`/`.superRefine()` vào `assignmentSchema`** — `src/lib/course-backup-schema.ts:77` gọi `assignmentSchema.extend({ id })`. Luật liên-field (tổng điểm, loại trừ rubric) đặt **trong route**, đúng cách luật tổng-điểm-rubric hiện tại (`assignment/route.ts:53-56`).
- **`prisma migrate dev` không chạy được trong môi trường này.** Hand-author SQL dưới `prisma/migrations/<timestamp>_<name>/migration.sql` rồi `npm run db:migrate:deploy`.
- **Không hardcode màu/kích thước** — lấy từ `theme.palette.*` / `theme.typography.*`. Không dark mode.
- **Không tạo component shared mới** nếu `src/components/` đã có cái tương đương; dùng `ModernTextField`, `ModernButton`, `FieldLabel`, `GroupCard`, `ModernAlert`, `ModernChip` sẵn có.
- Route mới/sửa: `export const runtime = "nodejs"`, `export const dynamic = "force-dynamic"`, thân handler bọc try/catch → `handleApiError`.
- Git: tác giả `lcdkhoa <lcdkhoa@hotmail.com>`, **không** thêm trailer `Co-Authored-By`.

---

### Task 1: Vá bug — bài tập chưa cấu hình không được ẩn form im lặng

Độc lập hoàn toàn với phần câu hỏi; làm trước để lesson "Writing" của owner dùng được ngay.

**Files:**
- Modify: `src/app/api/modules/[id]/lessons/route.ts` (tạo lesson)
- Modify: `src/app/api/lessons/[id]/route.ts` (đổi type lesson)
- Modify: `src/app/courses/components/AssignmentSubmit.tsx:138-147`
- Create: `scripts/backfill-assignment-rows.ts`
- Modify: `package.json` (thêm script `db:backfill:assignments`)
- Modify: `src/i18n/messages/vi.ts`, `src/i18n/messages/en.ts`

**Interfaces:**
- Consumes: không có (task đầu)
- Produces: bảo đảm **mọi** lesson `ASSIGNMENT` đều có row `Assignment` — các task sau được phép giả định điều này, nhưng vẫn không được `return null` khi thiếu.

- [ ] **Step 1: Tạo row `Assignment` mặc định khi lesson được tạo với type ASSIGNMENT**

Trong `src/app/api/modules/[id]/lessons/route.ts`, sau khi `prisma.lesson.create(...)` thành công, thêm:

```ts
// Một lesson ASSIGNMENT không có row Assignment sẽ khiến player ẩn form nộp bài
// mà không báo gì (D-255). Tạo cấu hình mặc định ngay để không bao giờ rơi vào
// trạng thái đó; giáo viên chỉnh lại sau trong panel cấu hình.
if (lesson.type === "ASSIGNMENT") {
  await prisma.assignment.upsert({
    where: { lessonId: lesson.id },
    update: {},
    create: { lessonId: lesson.id },
  });
}
```

- [ ] **Step 2: Tạo row khi lesson được ĐỔI sang type ASSIGNMENT**

Trong `src/app/api/lessons/[id]/route.ts` (handler PATCH/PUT), sau khi update thành công, thêm cùng khối `upsert` như Step 1 (dùng biến lesson đã update). Không xóa row khi lesson đổi **ra khỏi** `ASSIGNMENT` — đổi lại sẽ không mất cấu hình.

- [ ] **Step 3: `AssignmentSubmit` không bao giờ trả về null im lặng**

Thay khối `if (!assignment)` (`AssignmentSubmit.tsx:138-147`) bằng:

```ts
  if (!assignment) {
    // Không bao giờ render rỗng: hoặc là lỗi tải, hoặc là bài tập chưa được cấu
    // hình (thiếu row Assignment — D-255). Trước đây trả null nên học sinh thấy
    // đề bài rồi trống trơn và giáo viên không hề biết mình thiếu một bước.
    if (error) {
      return (
        <ModernAlert severity="error" sx={{ mt: 2 }}>
          {error}
        </ModernAlert>
      );
    }
    return (
      <ModernAlert severity={role === "teacher" ? "warning" : "info"} sx={{ mt: 2 }}>
        {role === "teacher"
          ? t("courses.assignment.notConfiguredTeacher")
          : t("courses.assignment.notConfigured")}
      </ModernAlert>
    );
  }
```

- [ ] **Step 4: Thêm 2 khóa i18n**

`src/i18n/messages/vi.ts`, trong khối `courses.assignment`:

```ts
      notConfigured: "Bài tập này chưa được giáo viên cấu hình nên chưa thể nộp bài.",
      notConfiguredTeacher:
        "Bài tập chưa được cấu hình. Mở trang soạn bài và lưu phần cấu hình bài tập để học sinh nộp được bài.",
```

`src/i18n/messages/en.ts`, cùng khối:

```ts
      notConfigured: "Your teacher hasn't set this assignment up yet, so you can't submit.",
      notConfiguredTeacher:
        "This assignment isn't configured yet. Open the lesson editor and save the assignment settings so students can submit.",
```

- [ ] **Step 5: Script backfill cho các lesson đang thiếu row**

Create `scripts/backfill-assignment-rows.ts`:

```ts
/**
 * Backfill: mọi lesson ASSIGNMENT phải có một row Assignment (D-255).
 * Trước bản vá, lesson tạo/đổi type sang ASSIGNMENT không sinh row, khiến player
 * ẩn form nộp bài mà không báo gì. Idempotent — chạy lại vô hại.
 *
 * Run: npm run db:backfill:assignments
 */
import { prisma } from "@/lib/prisma";

async function main() {
  const missing = await prisma.lesson.findMany({
    where: { type: "ASSIGNMENT", assignment: { is: null } },
    select: { id: true, title: true },
  });
  console.log(`Lesson ASSIGNMENT thiếu row Assignment: ${missing.length}`);
  for (const l of missing) {
    await prisma.assignment.create({ data: { lessonId: l.id } });
    console.log(`  + ${l.id} ${JSON.stringify(l.title)}`);
  }
  console.log("Xong.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
```

Thêm vào `package.json` phần `scripts`:

```json
    "db:backfill:assignments": "dotenv -e .env.local -- tsx scripts/backfill-assignment-rows.ts",
```

Nếu `dotenv-cli` không có trong devDependencies thì dùng đúng dạng các script `db:*` khác đang dùng trong `package.json` (kiểm tra trước, không đoán).

- [ ] **Step 6: Chạy backfill trên DB thật**

Run: `npm run db:backfill:assignments`
Expected: in ra ít nhất 1 dòng `+ …` cho lesson "Writing" của khóa `on-tap-thi-aptis-writing-tuan-1`, rồi `Xong.`

- [ ] **Step 7: Lint + build**

Run: `npm run lint` → 0 error. Run: `npm run build` → thành công.

- [ ] **Step 8: Commit**

```bash
git add -A
git commit -m "fix(assignment): configured-less assignment silently hid the submit form (D-255)"
```

---

### Task 2: Module thuần `assignment-questions.ts`

Toàn bộ logic dễ sai âm thầm gom về một chỗ, không phụ thuộc Prisma / React / R2.

**Files:**
- Create: `src/lib/assignment-questions.ts`

**Interfaces:**
- Consumes: không
- Produces (các task sau import đúng những tên này):
  - `ASSIGNMENT_INPUT_KINDS`, `MAX_ASSIGNMENT_QUESTIONS`
  - `type AssignmentQuestionInputKind = "SHORT" | "LONG"`
  - `interface AssignmentQuestion { id; prompt; inputKind; minWords?; maxWords?; maxPoints; sample?; explanation? }`
  - `type PublicAssignmentQuestion = Omit<AssignmentQuestion, "sample" | "explanation">`
  - `parseQuestions(raw: unknown): AssignmentQuestion[] | null`
  - `stripQuestionHints(qs: AssignmentQuestion[] | null): PublicAssignmentQuestion[] | null`
  - `questionPointsSum(qs: AssignmentQuestion[]): number`
  - `countWords(text: string): number`
  - `docToPlainText(doc: unknown): string`
  - `answerWordCount(value: unknown): number`
  - `answerHasContent(value: unknown): boolean`
  - `interface SubmissionAnswers { legacyDoc: unknown | null; answers: Record<string, unknown> }`
  - `readAnswers(content: unknown): SubmissionAnswers`
  - `buildAnswersPayload(answers: Record<string, unknown>): { answers: Record<string, unknown> }`
  - `orphanAnswerIds(qs: AssignmentQuestion[] | null, answers: Record<string, unknown>): string[]`
  - `hintsUnlocked(opts: { isTeacher: boolean; hasSubmission: boolean; dueAt: Date | null; allowLate: boolean; now: Date }): boolean`

- [ ] **Step 1: Tạo file với types + hằng số**

```ts
/**
 * Bài tập viết nhiều câu (D-256) — module thuần.
 *
 * Một lesson ASSIGNMENT có thể mang một danh sách câu viết ở `Assignment.questions`.
 * `null`/`[]` = bài tập tự do một ô như trước (đường code cũ, giữ nguyên).
 *
 * Module này giữ MỌI logic dễ sai âm thầm: đếm từ, đọc bài làm ở CẢ hai định dạng
 * (một doc cũ vs map theo câu), bóc đáp án gợi ý khỏi payload công khai, và điều
 * kiện mở khóa gợi ý. Thuần: không "server-only", không Prisma, không React —
 * cả route lẫn component đều import được.
 */

export const ASSIGNMENT_INPUT_KINDS = ["SHORT", "LONG"] as const;
export type AssignmentQuestionInputKind = (typeof ASSIGNMENT_INPUT_KINDS)[number];

/** Trần số câu mỗi bài tập — khớp với `.max()` của zod trong validation.ts. */
export const MAX_ASSIGNMENT_QUESTIONS = 20;

export interface AssignmentQuestion {
  /** Ổn định suốt đời câu hỏi: là khóa của bài làm trong R2 và của điểm từng câu. */
  id: string;
  prompt: string;
  inputKind: AssignmentQuestionInputKind;
  minWords?: number;
  maxWords?: number;
  maxPoints: number;
  /** Đáp án gợi ý. TUYỆT ĐỐI không gửi xuống học sinh khi chưa mở khóa. */
  sample?: string;
  /** Giải thích. Cùng luật bảo mật với `sample`. */
  explanation?: string;
}

/** Hình dạng gửi xuống học sinh — đã bóc đáp án. */
export type PublicAssignmentQuestion = Omit<AssignmentQuestion, "sample" | "explanation">;
```

- [ ] **Step 2: Thêm `parseQuestions` / `stripQuestionHints` / `questionPointsSum`**

```ts
/** Đọc cột `Assignment.questions` (Prisma Json) một cách phòng vệ. */
export function parseQuestions(raw: unknown): AssignmentQuestion[] | null {
  if (!Array.isArray(raw) || raw.length === 0) return null;
  const out: AssignmentQuestion[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const q = item as Partial<AssignmentQuestion>;
    if (typeof q.id !== "string" || !q.id) continue;
    if (typeof q.prompt !== "string") continue;
    const kind: AssignmentQuestionInputKind = q.inputKind === "LONG" ? "LONG" : "SHORT";
    out.push({
      id: q.id,
      prompt: q.prompt,
      inputKind: kind,
      minWords: typeof q.minWords === "number" ? q.minWords : undefined,
      maxWords: typeof q.maxWords === "number" ? q.maxWords : undefined,
      maxPoints: typeof q.maxPoints === "number" ? q.maxPoints : 0,
      sample: typeof q.sample === "string" ? q.sample : undefined,
      explanation: typeof q.explanation === "string" ? q.explanation : undefined,
    });
  }
  return out.length > 0 ? out : null;
}

/** Bóc `sample`/`explanation`. Trả null khi bài tập không có câu (đường cũ). */
export function stripQuestionHints(
  qs: AssignmentQuestion[] | null,
): PublicAssignmentQuestion[] | null {
  if (!qs?.length) return null;
  // Liệt kê tường minh từng field thay vì destructure-rest: thêm field bí mật mới
  // sau này sẽ KHÔNG tự động lọt xuống client.
  return qs.map((q) => ({
    id: q.id,
    prompt: q.prompt,
    inputKind: q.inputKind,
    minWords: q.minWords,
    maxWords: q.maxWords,
    maxPoints: q.maxPoints,
  }));
}

export function questionPointsSum(qs: AssignmentQuestion[]): number {
  return qs.reduce((acc, q) => acc + (q.maxPoints || 0), 0);
}
```

- [ ] **Step 3: Thêm đếm từ (dùng chung cho client hiển thị và server nếu cần)**

```ts
/**
 * Đếm từ. Chỉ tính token có ít nhất một chữ hoặc số, nên dấu câu đứng một mình
 * không thành từ. `\p{L}` bao trọn tiếng Việt có dấu.
 * CHỈ dùng để hiển thị — không bao giờ ảnh hưởng điểm hay chặn nộp bài.
 */
export function countWords(text: string): number {
  const normalized = text.replace(/\s+/g, " ").trim();
  if (!normalized) return 0;
  return normalized.split(" ").filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
}

/** Rút text thuần từ doc ProseMirror để đếm từ. */
export function docToPlainText(doc: unknown): string {
  const parts: string[] = [];
  const walk = (node: unknown): void => {
    if (!node || typeof node !== "object") return;
    const n = node as { text?: unknown; content?: unknown };
    if (typeof n.text === "string") parts.push(n.text);
    if (Array.isArray(n.content)) {
      for (const child of n.content) walk(child);
      // Biên giữa hai block: chèn khoảng trắng để từ cuối block trước không dính
      // vào từ đầu block sau (nếu không, hai đoạn văn đếm thiếu một từ).
      parts.push(" ");
    }
  };
  walk(doc);
  return parts.join("");
}

/** Đếm từ của một câu trả lời, nhận cả chuỗi (câu SHORT) và doc (câu LONG). */
export function answerWordCount(value: unknown): number {
  if (value == null) return 0;
  if (typeof value === "string") return countWords(value);
  return countWords(docToPlainText(value));
}

export function answerHasContent(value: unknown): boolean {
  return answerWordCount(value) > 0;
}
```

- [ ] **Step 4: Thêm đọc/ghi bài làm hai định dạng**

```ts
export interface SubmissionAnswers {
  /** Bài làm cũ: một doc tự do (submission trước D-256). null nếu không có. */
  legacyDoc: unknown | null;
  /** Bài làm theo câu, khóa là `AssignmentQuestion.id`. */
  answers: Record<string, unknown>;
}

/**
 * Đọc thân bài làm từ R2. Nhận CẢ hai định dạng:
 *   - `{ answers: {...} }`  → bài nhiều câu (D-256)
 *   - doc ProseMirror trần  → bài tự do cũ; giữ nguyên ở `legacyDoc` để hiển thị
 * Nhờ vậy không cần script chuyển đổi dữ liệu cũ.
 */
export function readAnswers(content: unknown): SubmissionAnswers {
  if (content && typeof content === "object" && !Array.isArray(content) && "answers" in content) {
    const raw = (content as { answers?: unknown }).answers;
    const ok = raw && typeof raw === "object" && !Array.isArray(raw);
    return { legacyDoc: null, answers: ok ? (raw as Record<string, unknown>) : {} };
  }
  return { legacyDoc: content ?? null, answers: {} };
}

export function buildAnswersPayload(answers: Record<string, unknown>): {
  answers: Record<string, unknown>;
} {
  return { answers };
}

/**
 * Câu trả lời mồ côi: học sinh đã nộp rồi giáo viên xóa/sửa id câu hỏi.
 * Người gọi PHẢI hiển thị chúng kèm nhãn "câu đã bị xóa" — tuyệt đối không nuốt
 * mất bài của học sinh.
 */
export function orphanAnswerIds(
  qs: AssignmentQuestion[] | null,
  answers: Record<string, unknown>,
): string[] {
  const known = new Set((qs ?? []).map((q) => q.id));
  return Object.keys(answers).filter((id) => !known.has(id) && answerHasContent(answers[id]));
}
```

- [ ] **Step 5: Thêm điều kiện mở khóa gợi ý**

```ts
/**
 * Đáp án gợi ý mở khi: người xem là giáo viên/co-teacher/admin, HOẶC học sinh đã
 * nộp, HOẶC đã đóng hạn nộp (quá `dueAt` và không cho nộp muộn) — hết hạn thì
 * không còn gì phải bảo vệ, cho em đó học từ đáp án.
 * Nơi gọi ở server PHẢI dùng hàm này trước khi gửi `sample`/`explanation` đi.
 */
export function hintsUnlocked(opts: {
  isTeacher: boolean;
  hasSubmission: boolean;
  dueAt: Date | null;
  allowLate: boolean;
  now: Date;
}): boolean {
  if (opts.isTeacher) return true;
  if (opts.hasSubmission) return true;
  return opts.dueAt != null && !opts.allowLate && opts.now > opts.dueAt;
}
```

- [ ] **Step 6: Lint**

Run: `npm run lint` → 0 error.

- [ ] **Step 7: Commit**

```bash
git add src/lib/assignment-questions.ts
git commit -m "feat(assignment): pure helpers for multi-question writing tasks (D-256)"
```

---

### Task 3: Schema, migration, zod, và route cấu hình

**Files:**
- Modify: `prisma/schema.prisma` (model `Assignment`)
- Create: `prisma/migrations/<timestamp>_assignment_questions/migration.sql`
- Modify: `src/lib/validation.ts:915-923` (`assignmentSchema`)
- Modify: `src/app/api/lessons/[id]/assignment/route.ts`

**Interfaces:**
- Consumes: `parseQuestions`, `stripQuestionHints`, `questionPointsSum` (Task 2)
- Produces: `Assignment.questions` (Prisma Json), `assignmentQuestionSchema` trong `validation.ts`; `GET /api/lessons/[id]/assignment` trả row **đã bóc đáp án** cho người không phải giáo viên.

- [ ] **Step 1: Thêm cột vào Prisma schema**

Trong `model Assignment` (`prisma/schema.prisma`), thêm ngay dưới `rubric`:

```prisma
  // Bài tập viết nhiều câu (D-256). null/[] = một ô tự do như trước.
  // Shape: [{ id, prompt, inputKind: "SHORT"|"LONG", minWords?, maxWords?,
  // maxPoints, sample?, explanation? }]. Σ maxPoints PHẢI bằng `maxPoints` của
  // row (kiểm trong route). Row có `questions` thì không mang `rubric` — câu hỏi
  // đóng luôn vai trò tiêu chí chấm.
  questions       Json?
```

- [ ] **Step 2: Hand-author migration**

Create `prisma/migrations/20260726000000_assignment_questions/migration.sql`:

```sql
-- Bài tập viết nhiều câu (D-256). Additive + nullable: không drop, không mất dữ liệu.
ALTER TABLE "littlehouse"."assignments" ADD COLUMN "questions" JSONB;
```

- [ ] **Step 3: Áp migration + regenerate client**

Run: `npm run db:migrate:deploy` → báo đã áp 1 migration.
Run: `npm run db:generate` → thành công.

- [ ] **Step 4: Thêm zod schema cho câu hỏi**

Trong `src/lib/validation.ts`, đặt **trên** `assignmentSchema` (cạnh `rubricSchema`):

```ts
// Một câu viết trong bài tập (D-256). `id` do client sinh và phải ổn định — nó là
// khóa của bài làm trong R2 và của điểm từng câu.
const assignmentQuestionSchema = z
  .object({
    id: z.string().trim().min(1).max(64),
    prompt: z.string().trim().min(1, "question prompt is required").max(2000),
    inputKind: z.enum(ASSIGNMENT_INPUT_KINDS),
    minWords: z.number().int().min(0).max(10000).optional(),
    maxWords: z.number().int().min(1).max(10000).optional(),
    maxPoints: z.number().int().min(0).max(100000),
    sample: z.string().trim().max(5000).optional(),
    explanation: z.string().trim().max(5000).optional(),
  })
  .refine((q) => q.minWords == null || q.maxWords == null || q.minWords <= q.maxWords, {
    message: "minWords must not exceed maxWords",
    path: ["minWords"],
  });
```

Import hằng số ở đầu file (cùng nhóm import `@/lib/...` sẵn có):

```ts
import { ASSIGNMENT_INPUT_KINDS, MAX_ASSIGNMENT_QUESTIONS } from "@/lib/assignment-questions";
```

- [ ] **Step 5: Thêm field vào `assignmentSchema` — KHÔNG dùng `.refine()` ở cấp object**

Trong `assignmentSchema` (`validation.ts:915-923`), thêm dòng cuối:

```ts
  // null/[] clears the questions (bài tập tự do). Luật liên-field — Σ maxPoints
  // và loại trừ với rubric — nằm TRONG route, vì course-backup-schema.ts gọi
  // assignmentSchema.extend() và một ZodEffects sẽ làm chỗ đó vỡ.
  questions: z.array(assignmentQuestionSchema).max(MAX_ASSIGNMENT_QUESTIONS).nullable().optional(),
```

- [ ] **Step 6: PUT route — validate tổng điểm và loại trừ rubric**

Trong `src/app/api/lessons/[id]/assignment/route.ts`, sau khối `if (data.rubric) {...}` (kết thúc ở dòng 57), thêm:

```ts
    const questions = data.questions?.length ? data.questions : null;
    if (questions) {
      // Câu hỏi đóng luôn vai trò tiêu chí chấm — hai cách chia điểm cùng tồn tại
      // sẽ khiến tổng điểm mâu thuẫn, nên loại trừ nhau (D-256).
      if (data.rubric) {
        return jsonError(400, "An assignment cannot have both questions and a rubric");
      }
      const sum = questionPointsSum(questions);
      if (sum !== data.maxPoints) {
        return jsonError(400, "Question points must sum to the assignment's max points");
      }
      const ids = questions.map((q) => q.id);
      if (new Set(ids).size !== ids.length) {
        // Trùng id sẽ khiến hai câu ghi đè bài làm và điểm của nhau.
        return jsonError(400, "Question ids must be unique");
      }
    }
```

Thêm vào object `values` (dòng 60-68):

```ts
      questions: questions ? (questions as unknown as Prisma.InputJsonValue) : Prisma.JsonNull,
```

Import ở đầu file:

```ts
import { questionPointsSum, stripQuestionHints, parseQuestions } from "@/lib/assignment-questions";
```

- [ ] **Step 7: GET route — bóc đáp án cho người không phải giáo viên**

Đây là lỗ hổng thật: comment ở `route.ts:17-18` nói rõ config được trả cho **cả học sinh**, nên nếu để nguyên thì `sample` lộ hết. Thay khối GET (dòng 28-29) bằng:

```ts
    const assignment = await prisma.assignment.findUnique({ where: { lessonId: id } });
    if (!assignment) return jsonOk(null);
    // Config (kể cả rubric) vẫn cố ý cho học sinh xem, NHƯNG đáp án gợi ý thì
    // không: route này trả cả row nên phải bóc trước khi gửi (D-256). Đáp án đi
    // qua đường riêng: GET /api/lessons/[id]/assignment/hints.
    if (gate.isOwnerOrAdmin) return jsonOk(assignment);
    return jsonOk({
      ...assignment,
      questions: stripQuestionHints(parseQuestions(assignment.questions)),
    });
```

- [ ] **Step 8: Sao lưu khóa học phải mang theo `questions`**

Đã kiểm chứng: `course-backup-export.ts:87-96` dùng `select` **liệt kê từng cột**, nên field mới **không** tự vào snapshot — nếu bỏ qua bước này, phục hồi khóa học sẽ xóa sạch cấu hình câu hỏi mà không báo gì. (`backupAssignmentSchema` thì tự thừa hưởng vì nó `extend` từ `assignmentSchema`.)

Trong `src/lib/course-backup-export.ts`, thêm vào khối `assignment.select` (cạnh `rubric: true`):

```ts
                  questions: true,
```

- [ ] **Step 9: Phục hồi khóa học phải ghi lại `questions`**

Trong `src/lib/course-backup-restore.ts`, thêm vào object `data` (dòng 250-258, cạnh `rubric`):

```ts
              questions: a.questions ? (a.questions as Prisma.InputJsonValue) : Prisma.JsonNull,
```

- [ ] **Step 10: Lint + build**

Run: `npm run lint` → 0 error. Run: `npm run build` → thành công (đặc biệt xác nhận `course-backup-schema.ts` vẫn compile — `assignmentSchema.extend` phải còn dùng được).

- [ ] **Step 11: Commit**

```bash
git add -A
git commit -m "feat(assignment): questions column, validation, and hint-stripped config route (D-256)"
```

---

### Task 4: Soạn câu hỏi trong `AssignmentConfigPanel`

**Files:**
- Modify: `src/app/teach/components/AssignmentConfigPanel.tsx`
- Modify: `src/i18n/messages/vi.ts`, `src/i18n/messages/en.ts`

**Interfaces:**
- Consumes: `AssignmentQuestion`, `ASSIGNMENT_INPUT_KINDS`, `MAX_ASSIGNMENT_QUESTIONS`, `questionPointsSum` (Task 2); `PUT /api/lessons/[id]/assignment` nhận `questions` (Task 3)
- Produces: giáo viên soạn được danh sách câu; `cfg.questions` là `AssignmentQuestion[]`

- [ ] **Step 1: Thêm `questions` vào state cấu hình**

Trong `AssignmentConfigPanel.tsx`, mở rộng interface local và mặc định:

```ts
interface AssignmentConfig {
  maxPoints: number;
  dueAt: string | null;
  allowLate: boolean;
  submissionTypes: SubmissionType[];
  maxFileSizeMB: number;
  maxFiles: number;
  rubric: { criteria: Criterion[] } | null;
  questions: AssignmentQuestion[];
}
```

`DEFAULT_CONFIG` thêm `questions: []`. Trong `useEffect` load, thêm `questions: parseQuestions(a.questions) ?? []`.

- [ ] **Step 2: Tính tổng điểm câu + hợp lệ**

Cạnh `rubricSum`/`rubricValid` sẵn có, thêm:

```ts
  const hasQuestions = cfg.questions.length > 0;
  const questionSum = questionPointsSum(cfg.questions);
  const questionsValid = !hasQuestions || questionSum === cfg.maxPoints;
  const questionIdsUnique =
    new Set(cfg.questions.map((q) => q.id)).size === cfg.questions.length;
```

Nút Lưu phải `disabled` khi `!questionsValid || !questionIdsUnique` (thêm vào điều kiện disabled đang có cùng `rubricValid`).

- [ ] **Step 3: Ẩn khối rubric khi đã có câu hỏi**

Bọc khối rubric hiện có bằng `{!hasQuestions ? ( … ) : null}`, và thêm ngay trên nó một `ModernAlert severity="info"` với `t("teach.assignment.rubricHiddenByQuestions")` khi `hasQuestions`.

- [ ] **Step 4: Khối "Các câu hỏi"**

Thêm section mới dưới khối rubric. Mỗi câu là một `Paper variant="outlined"` chứa: `ModernTextField` đề bài (multiline), `ToggleButtonGroup` kiểu ô, 3 `ModernTextField type="number"` (min từ / max từ / điểm), `ModernTextField` đáp án gợi ý (multiline), `ModernTextField` giải thích (multiline), nút xóa, nút lên/xuống.

```tsx
const addQuestion = () =>
  patch({
    questions: [
      ...cfg.questions,
      {
        // Không dùng Date.now()/random để sinh id trùng lặp khó lần: crypto.randomUUID
        // có sẵn trong mọi browser hỗ trợ (và trong Node 19+ nếu SSR chạm tới).
        id: crypto.randomUUID(),
        prompt: "",
        inputKind: "LONG" as const,
        maxPoints: 0,
      },
    ],
  });

const patchQuestion = (i: number, p: Partial<AssignmentQuestion>) =>
  patch({ questions: cfg.questions.map((q, idx) => (idx === i ? { ...q, ...p } : q)) });

const removeQuestion = (i: number) =>
  patch({ questions: cfg.questions.filter((_, idx) => idx !== i) });

const moveQuestion = (i: number, dir: -1 | 1) => {
  const j = i + dir;
  if (j < 0 || j >= cfg.questions.length) return;
  const next = [...cfg.questions];
  [next[i], next[j]] = [next[j], next[i]];
  patch({ questions: next });
};
```

Dưới danh sách, hiện dòng tổng: `t("teach.assignment.questionSum", { sum: questionSum, max: cfg.maxPoints })`, tô màu `error.main` khi `!questionsValid`. Nút "Thêm câu" `disabled={cfg.questions.length >= MAX_ASSIGNMENT_QUESTIONS}`.

- [ ] **Step 5: Gửi `questions` khi lưu**

Trong hàm save của panel, thêm `questions: cfg.questions.length ? cfg.questions : null` vào body PUT.

- [ ] **Step 6: i18n**

Thêm vào `teach.assignment` ở **cả** `vi.ts` và `en.ts`: `questionsTitle`, `questionsHint`, `addQuestion`, `removeQuestion`, `moveUp`, `moveDown`, `questionPrompt`, `questionInputKind`, `inputKindShort`, `inputKindLong`, `minWords`, `maxWords`, `questionPoints`, `questionSample`, `questionExplanation`, `questionSum`, `questionSumMismatch`, `rubricHiddenByQuestions`, `duplicateQuestionIds`.

Ví dụ tiếng Việt: `questionsTitle: "Các câu hỏi"`, `questionsHint: "Để trống nếu muốn bài tập chỉ có một ô trả lời tự do."`, `inputKindShort: "Trả lời ngắn (một dòng)"`, `inputKindLong: "Bài viết dài (có định dạng)"`, `questionSum: "Tổng điểm các câu: {sum}/{max}"`.

- [ ] **Step 7: Lint + build**

Run: `npm run lint` → 0 error. Run: `npm run build` → thành công.

- [ ] **Step 8: Commit**

```bash
git add -A
git commit -m "feat(teach): author writing questions on an assignment (D-256)"
```

---

### Task 5: Học sinh trả lời từng câu + đếm từ

**Files:**
- Modify: `src/app/api/lessons/[id]/submissions/route.ts`
- Create: `src/app/courses/components/AssignmentQuestionField.tsx`
- Modify: `src/app/courses/components/AssignmentSubmit.tsx`
- Modify: `src/lib/validation.ts` (`submissionCreateSchema`)
- Modify: `src/i18n/messages/vi.ts`, `src/i18n/messages/en.ts`

**Interfaces:**
- Consumes: `readAnswers`, `buildAnswersPayload`, `answerHasContent`, `answerWordCount`, `stripQuestionHints`, `parseQuestions`, `orphanAnswerIds` (Task 2)
- Produces: `AssignmentQuestionField` (props: `question: PublicAssignmentQuestion; index: number; value: unknown; onChange: (v: unknown) => void; disabled?: boolean`); `GET /api/lessons/[id]/submissions` trả `assignment.questions` đã bóc đáp án + `submission.answers` + `submission.orphanAnswers`

- [ ] **Step 1: `submissionCreateSchema` nhận map câu trả lời**

Trong `src/lib/validation.ts`, sửa `submissionCreateSchema` (dòng 936-939):

```ts
export const submissionCreateSchema = z.object({
  // Bài tập tự do (đường cũ): một doc Tiptap opaque.
  content: z.unknown().optional(),
  // Bài tập nhiều câu (D-256): map theo id câu. Giá trị là CHUỖI (câu SHORT) hoặc
  // doc Tiptap (câu LONG) — union nới ở đây, nếu không sẽ 400 mà không rõ lý do.
  answers: z.record(z.string().min(1).max(64), z.unknown()).optional(),
  attachments: z.array(attachmentSchema).default([]),
});
```

- [ ] **Step 2: GET route trả câu hỏi (đã bóc đáp án) + bài làm theo câu**

Trong `src/app/api/lessons/[id]/submissions/route.ts` nhánh student (dòng 45-59):

```ts
    const questions = parseQuestions(assignment.questions);
    const publicAssignment = { ...assignment, questions: stripQuestionHints(questions) };

    const submission = await prisma.submission.findUnique({
      where: { assignmentId_userId: { assignmentId: assignment.id, userId: user.id } },
    });
    if (!submission)
      return jsonOk({ role: "student", assignment: publicAssignment, submission: null });

    const content = await readSubmissionContent(gate.courseId, assignment.id, user.id);
    const { legacyDoc, answers } = readAnswers(content);
    const attachments = await withAttachmentUrls(submission.attachments);
    return jsonOk({
      role: "student",
      assignment: publicAssignment,
      submission: {
        ...submission,
        // `content` giữ nguyên nghĩa cũ: thân bài tự do. Bài nhiều câu dùng `answers`.
        content: legacyDoc,
        answers,
        orphanAnswers: orphanAnswerIds(questions, answers),
        attachments,
      },
    });
```

Nhánh teacher (dòng 37-43) giữ nguyên `assignment` đầy đủ (giáo viên được xem đáp án gợi ý).

- [ ] **Step 3: POST route ghi bài làm theo câu**

Thay khối kiểm tra "có text" (dòng 88-99) bằng:

```ts
    const allowsText = assignment.submissionTypes.includes("TEXT");
    const allowsFile = assignment.submissionTypes.includes("FILE");
    const attachments = allowsFile ? data.attachments : [];
    if (attachments.length > assignment.maxFiles) {
      return jsonError(400, `At most ${assignment.maxFiles} file(s) allowed`);
    }

    const questions = parseQuestions(assignment.questions);
    // Bài nhiều câu: "có text" = ít nhất MỘT câu có nội dung (D-256). Chỉ nhận
    // câu trả lời của các id đang tồn tại, để client không bơm khóa rác vào R2.
    let body: unknown = null;
    let hasText = false;
    if (questions) {
      const incoming = data.answers ?? {};
      const kept: Record<string, unknown> = {};
      for (const q of questions) {
        const v = incoming[q.id];
        if (v !== undefined) kept[q.id] = v;
      }
      hasText = allowsText && questions.some((q) => answerHasContent(kept[q.id]));
      body = buildAnswersPayload(kept);
    } else {
      hasText = allowsText && !isEmptyContent(data.content);
      body = hasText ? data.content : null;
    }
    if (!hasText && attachments.length === 0) {
      return jsonError(400, "Provide written text or at least one file");
    }
```

Rồi sửa lời gọi ghi R2 (dòng 110-115) thành `await writeSubmissionContent(gate.courseId, assignment.id, user.id, body);`

**Lưu ý về mất bài:** khi giáo viên xóa một câu **sau khi** học sinh nộp, vòng lọc trên bỏ câu trả lời mồ côi ra khỏi lần ghi **tiếp theo**. Đó là hành vi đúng cho lần nộp lại, nhưng bản ghi hiện tại vẫn còn nguyên cho tới khi học sinh nộp lại, và giáo viên vẫn thấy nó qua `orphanAnswers`.

- [ ] **Step 4: Component ô trả lời một câu**

Create `src/app/courses/components/AssignmentQuestionField.tsx`:

```tsx
"use client";

import { Box, Stack, Typography } from "@mui/material";
import ModernTextField from "@/components/ModernTextField";
import { answerWordCount, type PublicAssignmentQuestion } from "@/lib/assignment-questions";
import { useTranslation } from "@/contexts/LocaleContext";
import SubmissionEditor from "./SubmissionEditor";

/**
 * Một câu viết trong bài tập nhiều câu (D-256). Câu SHORT dùng ô một dòng (lưu
 * chuỗi thuần), câu LONG dùng SubmissionEditor (lưu doc ProseMirror).
 *
 * Bộ đếm từ chỉ để HIỂN THỊ: vượt giới hạn thì đổi màu cảnh báo nhưng vẫn gõ
 * được và vẫn nộp được — giáo viên trừ điểm khi chấm (quyết định của owner).
 */
export default function AssignmentQuestionField({
  question,
  index,
  value,
  onChange,
  disabled,
}: {
  question: PublicAssignmentQuestion;
  index: number;
  value: unknown;
  onChange: (v: unknown) => void;
  disabled?: boolean;
}) {
  const { t } = useTranslation();
  const words = answerWordCount(value);
  const over = question.maxWords != null && words > question.maxWords;
  const under = question.minWords != null && words > 0 && words < question.minWords;

  return (
    <Box sx={{ mb: 3 }}>
      <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 1 }}>
        {index + 1}. {question.prompt}
      </Typography>

      {question.inputKind === "SHORT" ? (
        <ModernTextField
          fullWidth
          disabled={disabled}
          value={typeof value === "string" ? value : ""}
          onChange={(e) => onChange(e.target.value)}
          placeholder={t("courses.assignment.textPlaceholder")}
        />
      ) : (
        <SubmissionEditor
          initialContent={value ?? null}
          onChange={onChange}
          disabled={disabled}
        />
      )}

      {question.maxWords != null || question.minWords != null ? (
        <Stack direction="row" sx={{ justifyContent: "flex-end", mt: 0.5 }}>
          <Typography
            variant="caption"
            sx={{
              fontVariantNumeric: "tabular-nums",
              color: over || under ? "warning.main" : "text.secondary",
              fontWeight: over || under ? 700 : 500,
            }}
          >
            {question.maxWords != null
              ? t("courses.assignment.wordCount", { count: words, max: question.maxWords })
              : t("courses.assignment.wordCountMin", { count: words, min: question.minWords ?? 0 })}
          </Typography>
        </Stack>
      ) : null}
    </Box>
  );
}
```

- [ ] **Step 5: `AssignmentSubmit` render danh sách câu**

Mở rộng interface local: `AssignmentConfig` thêm `questions: PublicAssignmentQuestion[] | null`; `Submission` thêm `answers?: Record<string, unknown>` và `orphanAnswers?: string[]`. Thêm state `const [answers, setAnswers] = useState<Record<string, unknown>>({})`, nạp từ `sub.answers ?? {}` trong `load()`.

Trong khối form (dòng 258-294), thay `{allowsText ? <SubmissionEditor … /> : null}` bằng:

```tsx
          {allowsText && assignment.questions?.length ? (
            assignment.questions.map((q, i) => (
              <AssignmentQuestionField
                key={q.id}
                question={q}
                index={i}
                value={answers[q.id]}
                onChange={(v) => setAnswers((a) => ({ ...a, [q.id]: v }))}
              />
            ))
          ) : allowsText ? (
            <SubmissionEditor initialContent={content} onChange={setContent} />
          ) : null}
```

Trong `submit()`, body gửi lên:

```ts
        body: JSON.stringify({
          content: allowsText && !assignment.questions?.length ? content : undefined,
          answers: allowsText && assignment.questions?.length ? answers : undefined,
          attachments: allowsFile ? files : [],
        }),
```

Trong `StatusCard`, khi `assignment.questions?.length` thì render bài đã nộp **theo từng câu** (đề + câu trả lời, chuỗi hiển thị bằng `Typography whiteSpace="pre-wrap"`, doc bằng `renderDoc`), và nếu `submission.orphanAnswers?.length` thì hiện thêm khối `t("courses.assignment.orphanAnswers")` liệt kê nội dung đó — không được bỏ đi.

- [ ] **Step 6: i18n**

Thêm vào `courses.assignment` ở **cả** hai file: `wordCount: "Số từ {count}/{max}"`, `wordCountMin: "Số từ {count} (tối thiểu {min})"`, `orphanAnswers: "Câu hỏi đã bị giáo viên xóa (bài làm của bạn vẫn được giữ)"`. Bản `en`: `"Words {count}/{max}"`, `"Words {count} (min {min})"`, `"Questions removed by your teacher (your work is kept)"`.

- [ ] **Step 7: Lint + build**

Run: `npm run lint` → 0 error. Run: `npm run build` → thành công.

- [ ] **Step 8: Commit**

```bash
git add -A
git commit -m "feat(courses): answer a multi-question writing assignment (D-256)"
```

---

### Task 6: Tab "Gợi ý" ở sidebar player

**Files:**
- Create: `src/app/api/lessons/[id]/assignment/hints/route.ts`
- Modify: `src/app/courses/components/LessonSideRail.tsx`
- Modify: `src/app/courses/components/LessonPane.tsx:701-710`
- Modify: `src/i18n/messages/vi.ts`, `src/i18n/messages/en.ts`

**Interfaces:**
- Consumes: `parseQuestions`, `hintsUnlocked` (Task 2)
- Produces: `GET /api/lessons/[id]/assignment/hints` → `{ available: boolean; locked: boolean; hints: { questionId: string; prompt: string; sample: string | null; explanation: string | null }[] }`; `LessonSideRail` nhận prop mới `hintsLessonId?: string | null`

- [ ] **Step 1: Endpoint gợi ý**

Create `src/app/api/lessons/[id]/assignment/hints/route.ts`:

```ts
import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requireAuth } from "@/lib/auth";
import { getLessonGate } from "@/lib/course-access";
import { hintsUnlocked, parseQuestions } from "@/lib/assignment-questions";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// ─── GET /api/lessons/[id]/assignment/hints ───────────────────────────────────
// Đáp án gợi ý + giải thích của một bài tập nhiều câu (D-256). Đường RIÊNG, tách
// khỏi payload cấu hình, vì đây là dữ liệu bí mật: server chỉ gửi nội dung khi đã
// mở khóa (đã nộp / đã đóng hạn / là giáo viên). Trước đó chỉ trả cờ `locked`,
// nên không thể xem trộm bằng DevTools.
export async function GET(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const user = await requireAuth(req);
    const gate = await getLessonGate(id, user);
    if (!gate || !gate.canView) return jsonError(404, "Lesson not found");
    if (gate.lock.locked && !gate.isOwnerOrAdmin) return jsonError(403, "This module is locked");

    const assignment = await prisma.assignment.findUnique({ where: { lessonId: id } });
    const questions = parseQuestions(assignment?.questions);
    const withHints = (questions ?? []).filter((q) => q.sample || q.explanation);
    if (!assignment || withHints.length === 0) {
      return jsonOk({ available: false, locked: true, hints: [] });
    }

    const submission = gate.isOwnerOrAdmin
      ? null
      : await prisma.submission.findUnique({
          where: { assignmentId_userId: { assignmentId: assignment.id, userId: user.id } },
          select: { id: true },
        });

    const unlocked = hintsUnlocked({
      isTeacher: gate.isOwnerOrAdmin,
      hasSubmission: !!submission,
      dueAt: assignment.dueAt,
      allowLate: assignment.allowLate,
      now: new Date(),
    });
    if (!unlocked) return jsonOk({ available: true, locked: true, hints: [] });

    return jsonOk({
      available: true,
      locked: false,
      hints: withHints.map((q) => ({
        questionId: q.id,
        prompt: q.prompt,
        sample: q.sample ?? null,
        explanation: q.explanation ?? null,
      })),
    });
  } catch (error) {
    return handleApiError(error, "GET /api/lessons/[id]/assignment/hints");
  }
}
```

- [ ] **Step 2: `LessonSideRail` nhận prop và tự tải gợi ý**

Thêm `"hints"` vào `type TabKey`, thêm prop `hintsLessonId?: string | null`, và một `useEffect` fetch endpoint trên khi prop khác null:

```tsx
  const [hints, setHints] = useState<{
    available: boolean;
    locked: boolean;
    hints: { questionId: string; prompt: string; sample: string | null; explanation: string | null }[];
  } | null>(null);

  useEffect(() => {
    if (!hintsLessonId) {
      setHints(null);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`/api/lessons/${hintsLessonId}/assignment/hints`);
        const json = await res.json();
        if (!cancelled && res.ok && json.success) setHints(json.data);
      } catch {
        // Không có gợi ý thì tab đứng im — không có gì phải báo lỗi cho học sinh.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [hintsLessonId]);
```

Thêm vào mảng `TABS` (đặt **trên** `transcript` để nó là tab đầu ở bài tập):

```tsx
    {
      key: "hints",
      label: t("courses.assignment.hintsTab"),
      icon: <LightbulbIcon size={20} />,
      // Tab hiện ngay cả khi còn khóa — để học sinh biết là có đáp án, kèm dòng
      // giải thích phải nộp bài trước.
      ready: !!hints?.available,
    },
```

Kiểm tra `src/components/icons/index.ts` có `LightbulbIcon` chưa; nếu chưa thì dùng một icon đã có phù hợp (ví dụ `HelpIcon`/`InfoIcon`) — **không** tạo icon mới cho task này.

Thêm nhánh render panel cho `tab === "hints"`: nếu `hints.locked` thì hiện `ModernAlert severity="info"` với `t("courses.assignment.hintsLocked")`; ngược lại liệt kê từng gợi ý (đề bài in đậm, `sample` và `explanation` dưới dạng `Typography whiteSpace="pre-wrap"`, nhãn lấy từ i18n).

- [ ] **Step 3: `LessonPane` truyền prop**

Ở lời gọi `LessonSideRail` (`LessonPane.tsx:702-709`), thêm:

```tsx
          hintsLessonId={lesson.type === "ASSIGNMENT" ? lesson.id : null}
```

Ghi chú: rail chỉ render khi `notesEnabled && !module.lock.locked` (`LessonPane.tsx:119, 701`), mà `notesEnabled` đã loại guest và preview — nên guest **không có** đường nào chạm tới tab này. Giáo viên vào `/learn` không kèm `?preview=1` thì `preview` là false (`learn/page.tsx:61`) nên vẫn thấy rail và mở được gợi ý ngay.

- [ ] **Step 4: i18n**

Thêm vào `courses.assignment` ở **cả** hai file: `hintsTab`, `hintsLocked`, `hintsSampleLabel`, `hintsExplanationLabel`, `hintsEmpty`.

Tiếng Việt: `hintsTab: "Gợi ý"`, `hintsLocked: "Nộp bài xong bạn sẽ xem được đáp án gợi ý và giải thích."`, `hintsSampleLabel: "Đáp án gợi ý"`, `hintsExplanationLabel: "Giải thích"`, `hintsEmpty: "Bài tập này chưa có đáp án gợi ý."`
English: `"Hints"`, `"Submit your work to unlock the sample answers and explanations."`, `"Sample answer"`, `"Explanation"`, `"This assignment has no sample answers yet."`

- [ ] **Step 5: Lint + build**

Run: `npm run lint` → 0 error. Run: `npm run build` → thành công.

- [ ] **Step 6: Commit**

```bash
git add -A
git commit -m "feat(courses): sidebar Hints tab unlocked after submitting (D-256)"
```

---

### Task 7: Chấm điểm từng câu

**Files:**
- Modify: `src/lib/validation.ts` (`submissionGradeSchema`)
- Modify: `src/app/api/submissions/[id]/route.ts:90-105`
- Modify: `src/app/teach/components/SubmissionsManager.tsx`
- Modify: `src/i18n/messages/vi.ts`, `src/i18n/messages/en.ts`

**Interfaces:**
- Consumes: `parseQuestions`, `readAnswers`, `orphanAnswerIds`, `questionPointsSum` (Task 2)
- Produces: `Submission.rubricScores` mang thêm `questionId`; tổng điểm = Σ điểm câu

- [ ] **Step 1: `submissionGradeSchema` mang thêm `questionId`**

Trong `src/lib/validation.ts` (dòng 949-956), sửa `rubricScores`:

```ts
  rubricScores: z
    .array(
      z.object({
        title: z.string().trim().min(1),
        score: z.number().int().min(0),
        // Khớp theo id thay vì theo title (D-256): hai câu trùng đề bài sẽ đè
        // điểm của nhau nếu khớp bằng title. Optional để rubric cũ vẫn hợp lệ.
        questionId: z.string().trim().min(1).max(64).optional(),
      }),
    )
    .optional(),
```

- [ ] **Step 2: PATCH route lưu điểm khi bài có CÂU HỎI, không chỉ khi có rubric**

Đây là bug ngầm sẽ xảy ra nếu bỏ qua: `route.ts:91-93` chỉ lưu `rubricScores` khi `hasRubric`, mà bài có câu hỏi thì `rubric` là null ⇒ điểm từng câu **bị nuốt mất im lặng**. Thêm `questions` vào `select` (cạnh `rubric: true`, dòng 26) rồi sửa khối:

```ts
    const hasRubric = sub.assignment.rubric != null;
    const questions = parseQuestions(sub.assignment.questions);
    const hasQuestions = !!questions?.length;
    let rubricScores: Prisma.InputJsonValue | typeof Prisma.JsonNull = Prisma.JsonNull;
    if ((hasRubric || hasQuestions) && data.rubricScores) {
      const sum = data.rubricScores.reduce((acc, r) => acc + r.score, 0);
      if (sum !== data.grade) {
        return jsonError(400, "Per-item scores must sum to the grade");
      }
      if (hasQuestions) {
        // Không nhận điểm cho câu không tồn tại, và không cho vượt điểm tối đa
        // của câu — nếu không, tổng điểm bài sẽ vượt maxPoints.
        const byId = new Map(questions.map((q) => [q.id, q]));
        for (const r of data.rubricScores) {
          const q = r.questionId ? byId.get(r.questionId) : undefined;
          if (!q) return jsonError(400, "Unknown questionId in scores");
          if (r.score > q.maxPoints) return jsonError(400, "Score exceeds the question's max points");
        }
      }
      rubricScores = data.rubricScores as unknown as Prisma.InputJsonValue;
    }
```

Giữ nguyên luật `grade ≤ maxPoints` sẵn có phía trên.

- [ ] **Step 3: `SubmissionsManager` hiện bài làm theo câu**

Thêm prop `questions: AssignmentQuestion[] | null` vào `SubmissionsManager` và truyền từ `src/app/teach/lessons/[id]/submissions/page.tsx` (trang này đã tải `assignment`; nhánh teacher của `GET /api/lessons/[id]/submissions` trả row đầy đủ kể cả `sample`, nên dùng `parseQuestions(assignment.questions)`).

Trong `DrawerSection title={t("teach.submissions.work")}`, thay khối hiển thị nội dung (dòng 272-280) bằng:

```tsx
              {questions?.length ? (
                (() => {
                  const { answers } = readAnswers(active.content);
                  const orphans = orphanAnswerIds(questions, answers);
                  return (
                    <>
                      {questions.map((q, i) => {
                        const v = answers[q.id];
                        return (
                          <Box key={q.id} sx={{ mb: 2.5 }}>
                            <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 0.5 }}>
                              {i + 1}. {q.prompt} ({q.maxPoints})
                            </Typography>
                            {typeof v === "string" ? (
                              <Typography variant="body2" sx={{ whiteSpace: "pre-wrap" }}>
                                {v.trim() || t("teach.submissions.noText")}
                              </Typography>
                            ) : v != null ? (
                              <Box sx={{ display: "flow-root", fontSize: "0.95rem" }}>
                                {renderDoc(v)}
                              </Box>
                            ) : (
                              <Typography variant="body2" color="text.secondary">
                                {t("teach.submissions.noText")}
                              </Typography>
                            )}
                            {q.sample || q.explanation ? (
                              <GroupCard label={t("teach.submissions.sampleForGrading")} sx={{ mt: 1 }}>
                                <Typography variant="body2" sx={{ whiteSpace: "pre-wrap" }}>
                                  {[q.sample, q.explanation].filter(Boolean).join("\n\n")}
                                </Typography>
                              </GroupCard>
                            ) : null}
                          </Box>
                        );
                      })}
                      {/* Câu đã bị xóa nhưng học sinh từng trả lời — KHÔNG được bỏ đi. */}
                      {orphans.map((id) => (
                        <Box key={id} sx={{ mb: 2 }}>
                          <Typography variant="caption" sx={{ fontWeight: 700, color: "warning.main" }}>
                            {t("teach.submissions.orphanAnswer")}
                          </Typography>
                          {typeof answers[id] === "string" ? (
                            <Typography variant="body2" sx={{ whiteSpace: "pre-wrap" }}>
                              {answers[id] as string}
                            </Typography>
                          ) : (
                            <Box sx={{ display: "flow-root", fontSize: "0.95rem" }}>
                              {renderDoc(answers[id])}
                            </Box>
                          )}
                        </Box>
                      ))}
                    </>
                  );
                })()
              ) : isEmptyDoc(active.content) ? (
                <Typography variant="body2" color="text.secondary">
                  {t("teach.submissions.noText")}
                </Typography>
              ) : (
                <Box sx={{ display: "flow-root", fontSize: "0.95rem" }}>
                  {renderDoc(active.content)}
                </Box>
              )}
```

Import thêm: `GroupCard` từ `@/components/GroupCard`, và `readAnswers`, `orphanAnswerIds`, `parseQuestions`, `type AssignmentQuestion` từ `@/lib/assignment-questions`.

- [ ] **Step 4: Ô điểm theo từng câu**

Trong `DrawerSection title={t("teach.submissions.grade")}` (dòng 327-364), thêm nhánh **trước** nhánh `rubric`: khi có câu hỏi thì render một `ModernTextField type="number"` cho mỗi câu, kẹp `Math.max(0, Math.min(q.maxPoints, …))`, và tổng hiện qua `effectiveGrade`. Sửa `effectiveGrade` (dòng 96) thành:

```ts
  // Có câu hỏi hoặc có rubric thì điểm bài = tổng điểm từng mục (D-256).
  const effectiveGrade = rubric || questions?.length ? rubricSum : grade;
```

Trong hàm `grade_` (dòng 119-142), khi có câu hỏi thì gửi:

```ts
      if (questions?.length) {
        body.rubricScores = questions.map((q, i) => ({
          questionId: q.id,
          title: q.prompt.slice(0, 200),
          score: scores[i] ?? 0,
        }));
      }
```

Khi nạp điểm cũ vào state (dòng 108-111), với bài có câu hỏi thì khớp theo `questionId` (fallback về `title` cho dữ liệu cũ).

- [ ] **Step 5: Cảnh báo lệch tổng sau khi giáo viên sửa điểm tối đa của câu**

Ngay dưới danh sách ô điểm, hiện `ModernAlert severity="warning"` với `t("teach.submissions.pointsDrift")` khi `questionPointsSum(questions) !== maxPoints`. Không tự sửa điểm đã chấm.

- [ ] **Step 6: i18n**

Thêm vào `teach.submissions` ở **cả** hai file: `orphanAnswer`, `sampleForGrading`, `pointsDrift`, `questionScore`.
Tiếng Việt: `orphanAnswer: "Câu hỏi đã bị xóa — bài làm của học sinh vẫn giữ lại"`, `sampleForGrading: "Đáp án gợi ý (chỉ giáo viên thấy)"`, `pointsDrift: "Tổng điểm các câu không còn khớp điểm tối đa của bài. Điểm đã chấm không bị thay đổi — hãy kiểm tra lại cấu hình."`

- [ ] **Step 7: Lint + build**

Run: `npm run lint` → 0 error. Run: `npm run build` → thành công.

- [ ] **Step 8: Commit**

```bash
git add -A
git commit -m "feat(teach): grade a writing assignment question by question (D-256)"
```

---

### Task 8: Rà soát cuối + hồ sơ

**Files:**
- Modify: `docs/changelogs.html` (append `D-255`, `D-256`)
- Modify: `C:\Users\lcdkhoa\.claude\projects\D--personal-repo-littlehouse-project\memory\MEMORY.md` + một file memory mới
- Modify: `CLAUDE.md` (một dòng ở mục kiến trúc bài tập)

- [ ] **Step 1: Rà tay đường học sinh trên dev**

Run: `npm run dev`. Với **tài khoản học sinh đã enroll**, mở bài "Writing" của khóa `on-tap-thi-aptis-writing-tuan-1`: thấy đủ 5 ô (sau khi giáo viên soạn), bộ đếm từ chạy, nộp được, tab "Gợi ý" khóa trước khi nộp và mở sau khi nộp.

- [ ] **Step 2: Rà tay đường giáo viên**

Soạn 5 câu ngắn cho Part 1, lưu; mở `/teach/lessons/<id>/submissions`, thấy bài làm theo câu + đáp án gợi ý, nhập điểm từng câu, tổng tự cộng, lưu được.

- [ ] **Step 3: Kiểm tra DevTools là không lộ đáp án**

Trước khi nộp, ở tab Network xem phản hồi của `/api/lessons/<id>/submissions` **và** `/api/lessons/<id>/assignment`: cả hai **không được** chứa chuỗi `sample`. `/assignment/hints` phải trả `locked: true, hints: []`.

- [ ] **Step 4: Kiểm tra bài tập cũ không hỏng**

Mở một bài tập cũ (không có câu hỏi): vẫn là một ô tự do, rubric hoạt động, nộp và chấm bình thường.

- [ ] **Step 5: Ghi Decision Log**

`Edit` phần đuôi `];` của mảng `DECISIONS[]` trong `docs/changelogs.html` (không đọc cả file), thêm hai object: `D-255` (bug ẩn form nộp bài + 3 lớp vá) và `D-256` (bài tập viết nhiều câu, tab Gợi ý, điểm từng câu thay rubric, lý do chọn ASSIGNMENT thay vì QUIZ, và hệ quả có ý thức là không trộn được câu trắc nghiệm với câu viết).

- [ ] **Step 6: Cập nhật CLAUDE.md**

Ở mục Phase 11 (assignments & gradebook), thêm một câu: bài tập có thể mang danh sách câu viết (`Assignment.questions`, D-256) với điểm từng câu thay vai trò rubric, bài làm trong R2 ở dạng `{ answers: { [questionId]: … } }` và vẫn đọc được định dạng một-doc cũ.

- [ ] **Step 7: Cập nhật MEMORY.md**

Tạo file memory mới cho epic này (trạng thái, quyết định của owner, gotcha: `assignmentSchema` không được `.refine()` vì backup gọi `.extend()`; PATCH submissions chỉ lưu `rubricScores` khi có rubric nên phải nới; rail bị ẩn khi `preview` hoặc guest) + một dòng chỉ mục trong `MEMORY.md`.

- [ ] **Step 8: Commit**

```bash
git add -A
git commit -m "docs: record multi-question writing assignments (D-255, D-256)"
```

---

## Nợ kỹ thuật ghi lại (không làm trong plan này)

- **Test:** `src/lib/assignment-questions.ts` là logic thuần, rẻ để test và dễ sai âm thầm (đếm từ, đọc hai định dạng bài làm, `hintsUnlocked`). Cùng với route `assignment/hints` (phủ 4 nhánh: giáo viên / đã nộp / đã đóng hạn / chưa nộp) và `AssignmentQuestionField`. Chưa viết theo chỉ thị tạm dừng test ngày 2026-07-25.
- **Không trộn được câu trắc nghiệm với câu viết** trong cùng một bài — hệ quả có ý thức của việc chọn nền ASSIGNMENT. Nếu cần, mở epic riêng theo hướng QUIZ (thêm question type `WRITING` + màn hình chấm cho quiz).
- Tab **Tệp** trong side rail vẫn là `ready: false` như trước — plan này không chạm tới.
