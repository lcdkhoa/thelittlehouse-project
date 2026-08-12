# Quiz audio: giới hạn lượt nghe phía server + player không tua Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Giáo viên đặt "nghe tối đa N lần" cho audio của một câu hỏi; **server** là nơi đếm (reload trang / xoá localStorage / devtools không reset được), và learner nghe bằng một player **không có thanh tua**.

**Architecture:** Nguồn sự thật là một bảng mới `QuizAudioPlay` — mỗi lượt nghe là một lần tăng counter trong DB, cấp qua `POST /api/lessons/[id]/quiz/audio-play`. Client **không bao giờ** tự quyết còn lượt hay không: nó phải xin lượt trước khi phát, hết lượt thì server trả 403. Cấu hình `audioMaxPlays` nằm trong `Question.data` (không cột mới cho Question). Chống tua là **client** (ẩn hoàn toàn thanh progress + snap `currentTime` về vị trí đã theo dõi) — HTTP Range khiến việc chặn tua ở server là bất khả thi, đây là giới hạn đã biết và được chấp nhận.

**Tech Stack:** Next.js 16 App Router, React 19, MUI 9, Prisma 7 + PostgreSQL (schema `littlehouse`), zod, Vitest + RTL.

## Global Constraints

- **Có migration** (bảng mới, additive). `prisma migrate dev` **không chạy được** trong môi trường non-interactive này ⇒ **hand-author** `prisma/migrations/<timestamp>_quiz_audio_plays/migration.sql` theo đúng format `20260717000000_media_assets`, rồi `npm run db:migrate:deploy`. Sau khi sửa `schema.prisma` phải `npm run db:generate` trước khi dựa vào type của client.
- **Audio vẫn public** (quyết định của owner 2026-07-25): không ký URL, không khoá R2. ⇒ **Giới hạn đã biết, phải ghi rõ trong Decision Log:** học sinh copy URL và tải file về thì nghe được không giới hạn. Cái này chặn được là: reload, xoá localStorage, mở devtools, đăng nhập lại, đổi thiết bị.
- **Chống tua là client-only.** Không hứa hẹn gì hơn trong copy hiển thị cho giáo viên.
- Mọi write đi qua `requirePermission`/`getLessonGate` như các route quiz sẵn có; response dùng `jsonOk`/`jsonError` + `handleApiError`; validate bằng zod trong `src/lib/validation.ts`; route DB đặt `runtime="nodejs"` + `dynamic="force-dynamic"`.
- **i18n vi + en cho mọi chuỗi.** Không hardcode màu/kích thước. Không dark mode (D-157).
- **Test (D-245 + CLAUDE.md):** Task 2 (logic thuần) và Task 4 (route — vì đây là **chốt bảo mật**, không được nợ) **bắt buộc có test, TDD thật**. Test component (Task 5) và editor (Task 6) ghi nợ. **Không hạ `coverage-baseline.json` / floor 90%.**
- **Test theo role (D-213, bắt buộc):** route phải có test cho **student đã enroll** (đếm thật), **guest qua share token** (không đếm), **owner/teacher preview** (không đếm), **student chưa enroll** (bị chặn), **hết lượt** (403). Đây đúng loại route mà "chỉ test đường giáo viên" sẽ bỏ sót bug.
- `npm run lint` + `npm run build` xanh. Không chạy `npm run format`. Commit tác giả `lcdkhoa <lcdkhoa@hotmail.com>`, không `Co-Authored-By`.

## Quyết định thiết kế đã chốt (không mở lại khi triển khai)

1. **Một "lượt" = một lần bắt đầu phát từ đầu.** Pause rồi resume trong cùng lượt **không** tốn thêm. Phát lại từ đầu ⇒ tốn lượt mới. Nghe hết bài rồi bấm play lại ⇒ lượt mới.
2. **Đếm theo `(userId, questionId, attemptKey)`** với `attemptKey = attemptId ?? ""`. Quiz dạng exam có `attemptId` ⇒ mỗi lần làm lại được nghe lại đủ N lần (đúng tinh thần `Quiz.maxAttempts`). Quiz thường không có attempt ⇒ `attemptKey = ""` ⇒ đếm **trọn đời** cho câu đó. Dùng sentinel chuỗi rỗng thay vì `NULL` vì **Postgres coi các `NULL` là khác nhau trong unique index** ⇒ upsert sẽ tạo hàng trùng.
3. **Guest (share link, D-233) và owner/admin preview (D-227): KHÔNG giới hạn.** Cả hai đường không persist gì (`ephemeral` trong `start/route.ts`), không có user để gắn counter. Server trả url kèm `unlimited: true`. Ghi rõ trong Decision Log — đề thi thật phải dùng tài khoản học sinh đã enroll.
4. **Chỉ áp cho audio gắn ở prompt của câu hỏi** (`Question.mediaKind = "AUDIO"`). Audio trên đáp án / trên cặp matching: ngoài phạm vi v1.
5. **`audioMaxPlays` thiếu hoặc `0` ⇒ không giới hạn**, player giữ nguyên `<audio controls>` như hiện tại. Mọi câu đã có audio từ trước không đổi hành vi.
6. **Báo cáo cho giáo viên (ai đã nghe mấy lần) ngoài phạm vi v1** — ghi nợ. V1 chỉ ép ở phía learner.

## File Structure

| File                                                                   | Trách nhiệm                                                                                                                                                                                 |
| ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `prisma/schema.prisma`                                                 | Model `QuizAudioPlay` (+ quan hệ ngược trên `User`, `Lesson`).                                                                                                                              |
| `prisma/migrations/<ts>_quiz_audio_plays/migration.sql` **(tạo mới)**  | SQL additive hand-author.                                                                                                                                                                   |
| `src/lib/quiz-audio-plays.ts` **(tạo mới)**                            | Logic thuần: `resolveAudioMaxPlays()`, `attemptKeyOf()`, `remainingPlays()`. Không Prisma, không React.                                                                                     |
| `src/lib/quiz-audio-plays.test.ts` **(tạo mới)**                       | Test Task 2.                                                                                                                                                                                |
| `src/lib/validation.ts`                                                | `audioMaxPlays` trong `questionDataSchema` + `leafChildSchema.data`; schema body của route mới.                                                                                             |
| `src/app/api/lessons/[id]/quiz/audio-play/route.ts` **(tạo mới)**      | Cấp một lượt nghe (nguồn sự thật).                                                                                                                                                          |
| `src/app/api/lessons/[id]/quiz/audio-play/route.test.ts` **(tạo mới)** | Test Task 4, phủ mọi role.                                                                                                                                                                  |
| `src/app/api/lessons/[id]/quiz/route.ts`, `.../quiz/start/route.ts`    | Serve thêm `audioMaxPlays` + `audioPlaysUsed`. (`src/lib/group-question.ts` **không** phải sửa — `stripLeaf` là hàm pure không truy vấn DB được, và GROUP child không có slot media riêng.) |
| `src/components/quiz/LimitedAudioPlayer.tsx` **(tạo mới)**             | Player không thanh tua, xin lượt trước khi phát, badge số lượt còn lại.                                                                                                                     |
| `src/components/quiz/QuizFieldMedia.tsx`                               | Khi có budget ⇒ render `LimitedAudioPlayer` thay `<audio controls>`.                                                                                                                        |
| `src/app/courses/components/QuizQuestionItem.tsx`                      | Truyền budget xuống `QuizFieldMedia` (~L367).                                                                                                                                               |
| `src/app/teach/components/QuizEditor.tsx`                              | Ô "Số lần được nghe" khi media của câu là AUDIO.                                                                                                                                            |
| `src/i18n/messages/vi.ts` / `en.ts`                                    | Chuỗi mới.                                                                                                                                                                                  |
| `docs/changelogs.html`                                                 | Decision Log D-250.                                                                                                                                                                         |

---

### Task 1: Bảng `QuizAudioPlay` + migration

**Files:**

- Modify: `prisma/schema.prisma` (thêm model; thêm quan hệ ngược ở `model User` và `model Lesson`)
- Create: `prisma/migrations/20260725000000_quiz_audio_plays/migration.sql`

**Interfaces:**

- Produces: `prisma.quizAudioPlay` với unique `userId_questionId_attemptKey`.

- [ ] **Step 1: Thêm model vào `schema.prisma`**

Đặt ngay sau `model QuizAttempt`:

```prisma
// Số lượt nghe audio của một câu quiz (D-250). NGUỒN SỰ THẬT phía server cho
// tính năng "nghe tối đa N lần" — client không bao giờ tự quyết còn lượt hay
// không. Cấu hình N nằm ở Question.data.audioMaxPlays.
//
// `attemptKey` = QuizAttempt.id với quiz dạng exam, hoặc chuỗi RỖNG khi quiz
// không tạo attempt (⇒ đếm trọn đời cho câu đó). Cố ý dùng "" chứ không dùng
// NULL: Postgres coi mỗi NULL là khác nhau trong unique index nên upsert sẽ
// sinh hàng trùng.
model QuizAudioPlay {
  id         String   @id @default(cuid())
  userId     String
  user       User     @relation(fields: [userId], references: [id], onDelete: Cascade)
  lessonId   String
  lesson     Lesson   @relation(fields: [lessonId], references: [id], onDelete: Cascade)
  questionId String
  attemptKey String   @default("")
  plays      Int      @default(0)
  createdAt  DateTime @default(now())
  updatedAt  DateTime @updatedAt

  @@unique([userId, questionId, attemptKey])
  @@index([lessonId])
  @@map("quiz_audio_plays")
  @@schema("littlehouse")
}
```

Thêm quan hệ ngược: trong `model User` thêm `quizAudioPlays QuizAudioPlay[]`, trong `model Lesson` thêm `quizAudioPlays QuizAudioPlay[]`.

- [ ] **Step 2: Hand-author migration SQL**

Tạo `prisma/migrations/20260725000000_quiz_audio_plays/migration.sql`:

```sql
-- Quiz audio play budget (D-250). Additive: 1 bảng.
-- Nguồn sự thật phía server cho "nghe tối đa N lần". attemptKey = QuizAttempt.id
-- hoặc '' (quiz không có attempt) — dùng '' thay NULL để unique index hoạt động.

-- CreateTable
CREATE TABLE "littlehouse"."quiz_audio_plays" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "lessonId" TEXT NOT NULL,
    "questionId" TEXT NOT NULL,
    "attemptKey" TEXT NOT NULL DEFAULT '',
    "plays" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "quiz_audio_plays_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "quiz_audio_plays_userId_questionId_attemptKey_key" ON "littlehouse"."quiz_audio_plays"("userId", "questionId", "attemptKey");
CREATE INDEX "quiz_audio_plays_lessonId_idx" ON "littlehouse"."quiz_audio_plays"("lessonId");

-- AddForeignKey
ALTER TABLE "littlehouse"."quiz_audio_plays" ADD CONSTRAINT "quiz_audio_plays_userId_fkey" FOREIGN KEY ("userId") REFERENCES "littlehouse"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "littlehouse"."quiz_audio_plays" ADD CONSTRAINT "quiz_audio_plays_lessonId_fkey" FOREIGN KEY ("lessonId") REFERENCES "littlehouse"."lessons"("id") ON DELETE CASCADE ON UPDATE CASCADE;
```

> Kiểm tra tên bảng thật của `User`/`Lesson` bằng `@@map` trong `schema.prisma` (`users`, `lessons`) — nếu khác thì sửa FK cho khớp, đừng đoán.

- [ ] **Step 3: Áp migration + sinh client**

Run: `npm run db:migrate:deploy && npm run db:generate`
Expected: `1 migration applied`, generate xanh.

- [ ] **Step 4: Xác nhận client có model mới**

Run: `npx tsx -e "import {PrismaClient} from '@prisma/client'; const p = new PrismaClient(); console.log(typeof p.quizAudioPlay.upsert)"`
Expected: in ra `function`.

- [ ] **Step 5: Commit**

```bash
git add prisma/schema.prisma prisma/migrations
git commit -m "feat(quiz): QuizAudioPlay table for server-counted audio play budget"
```

---

### Task 2: Logic thuần `quiz-audio-plays.ts`

**Files:**

- Create: `src/lib/quiz-audio-plays.ts`
- Test: `src/lib/quiz-audio-plays.test.ts`

**Interfaces:**

- Produces:
  - `const AUDIO_MAX_PLAYS_LIMIT = 10`
  - `function resolveAudioMaxPlays(data: unknown): number` — `0` = không giới hạn.
  - `function attemptKeyOf(attemptId: string | null | undefined): string`
  - `function remainingPlays(maxPlays: number, playsUsed: number): number | null` — `null` = không giới hạn.
  - `function hasPlaysLeft(maxPlays: number, playsUsed: number): boolean`

> **KHÔNG import `@/lib/api-helpers` vào file này.** `api-helpers` kéo theo `auth` → `prisma`, nên nó **throw khi thiếu `DATABASE_URL`** và làm test của một lib thuần đổ. Lỗi này đã bị mắc ở D-248 — lib thuần dùng `@/lib/domain-error` nếu cần error type.

- [ ] **Step 1: Viết test đỏ**

```ts
import { describe, expect, it } from "vitest";
import {
  attemptKeyOf,
  hasPlaysLeft,
  remainingPlays,
  resolveAudioMaxPlays,
} from "./quiz-audio-plays";

describe("resolveAudioMaxPlays", () => {
  it("thiếu / null / không phải số ⇒ 0 (không giới hạn)", () => {
    expect(resolveAudioMaxPlays(undefined)).toBe(0);
    expect(resolveAudioMaxPlays(null)).toBe(0);
    expect(resolveAudioMaxPlays({})).toBe(0);
    expect(resolveAudioMaxPlays({ audioMaxPlays: "2" })).toBe(0);
  });

  it("đọc số nguyên dương", () => {
    expect(resolveAudioMaxPlays({ audioMaxPlays: 2 })).toBe(2);
  });

  it("kẹp về 0 với số âm và 0", () => {
    expect(resolveAudioMaxPlays({ audioMaxPlays: 0 })).toBe(0);
    expect(resolveAudioMaxPlays({ audioMaxPlays: -3 })).toBe(0);
  });

  it("kẹp trần ở 10", () => {
    expect(resolveAudioMaxPlays({ audioMaxPlays: 99 })).toBe(10);
  });

  it("làm tròn số thập phân xuống", () => {
    expect(resolveAudioMaxPlays({ audioMaxPlays: 2.9 })).toBe(2);
  });
});

describe("attemptKeyOf", () => {
  it("không có attempt ⇒ chuỗi rỗng (đếm trọn đời)", () => {
    expect(attemptKeyOf(null)).toBe("");
    expect(attemptKeyOf(undefined)).toBe("");
  });

  it("có attempt ⇒ chính id đó (mỗi lần làm lại có budget riêng)", () => {
    expect(attemptKeyOf("att_123")).toBe("att_123");
  });
});

describe("remainingPlays / hasPlaysLeft", () => {
  it("maxPlays 0 ⇒ không giới hạn", () => {
    expect(remainingPlays(0, 999)).toBeNull();
    expect(hasPlaysLeft(0, 999)).toBe(true);
  });

  it("còn lượt", () => {
    expect(remainingPlays(2, 1)).toBe(1);
    expect(hasPlaysLeft(2, 1)).toBe(true);
  });

  it("hết lượt", () => {
    expect(remainingPlays(2, 2)).toBe(0);
    expect(hasPlaysLeft(2, 2)).toBe(false);
  });

  it("không trả số âm khi dữ liệu lệch (đã nghe quá trần)", () => {
    expect(remainingPlays(2, 5)).toBe(0);
    expect(hasPlaysLeft(2, 5)).toBe(false);
  });
});
```

- [ ] **Step 2: Chạy, xác nhận ĐỎ**

Run: `npx vitest run src/lib/quiz-audio-plays.test.ts`
Expected: FAIL — không resolve được import.

- [ ] **Step 3: Implementation**

```ts
/**
 * Ngân sách lượt nghe audio của câu quiz (D-250) — logic thuần.
 *
 * `Question.data.audioMaxPlays` = số lần learner được bắt đầu phát audio của câu
 * đó. 0 / thiếu = không giới hạn (mọi câu audio đã có từ trước rơi vào nhánh này,
 * nên hành vi cũ không đổi).
 *
 * Pure by design: không Prisma, không React, không "server-only" — dùng chung bởi
 * route đếm lượt (server) và player (client). KHÔNG import api-helpers ở đây (nó
 * kéo theo auth→prisma và throw khi thiếu DATABASE_URL).
 */

/** Trần cứng: giáo viên không đặt quá 10 lượt (quá số đó thì thực chất là vô hạn). */
export const AUDIO_MAX_PLAYS_LIMIT = 10;

/** Đọc cấu hình từ `Question.data`. Trả 0 khi không giới hạn. */
export function resolveAudioMaxPlays(data: unknown): number {
  const raw = (data as { audioMaxPlays?: unknown } | null | undefined)?.audioMaxPlays;
  if (typeof raw !== "number" || !Number.isFinite(raw)) return 0;
  const n = Math.floor(raw);
  if (n <= 0) return 0;
  return Math.min(n, AUDIO_MAX_PLAYS_LIMIT);
}

/**
 * Khoá ngân sách. Quiz dạng exam có `QuizAttempt` ⇒ mỗi lần làm lại có ngân sách
 * riêng. Quiz thường không tạo attempt ⇒ "" ⇒ đếm trọn đời cho câu đó.
 * Cố ý là chuỗi rỗng, KHÔNG phải NULL: Postgres coi mỗi NULL là khác nhau trong
 * unique index, nên NULL sẽ làm upsert sinh hàng trùng.
 */
export function attemptKeyOf(attemptId: string | null | undefined): string {
  return attemptId ?? "";
}

/** Số lượt còn lại; `null` = không giới hạn. Không bao giờ âm. */
export function remainingPlays(maxPlays: number, playsUsed: number): number | null {
  if (maxPlays <= 0) return null;
  return Math.max(0, maxPlays - playsUsed);
}

/** Còn được phát nữa không? */
export function hasPlaysLeft(maxPlays: number, playsUsed: number): boolean {
  const left = remainingPlays(maxPlays, playsUsed);
  return left === null || left > 0;
}
```

- [ ] **Step 4: Chạy, xác nhận XANH**

Run: `npx vitest run src/lib/quiz-audio-plays.test.ts`
Expected: PASS — 13 test.

- [ ] **Step 5: Commit**

```bash
git add src/lib/quiz-audio-plays.ts src/lib/quiz-audio-plays.test.ts
git commit -m "feat(quiz): pure helpers for the audio play budget"
```

---

### Task 3: Validation `audioMaxPlays` + body schema của route

**Files:**

- Modify: `src/lib/validation.ts` — `questionDataSchema` (L460-469), `leafChildSchema.data` (L412-417), thêm export mới ở cuối vùng quiz

**Interfaces:**

- Produces: `data.audioMaxPlays?: number` được nhận trên mọi đường ghi câu hỏi; `export const quizAudioPlaySchema` cho body của route Task 4.

> `questionDataSchema` được dùng chung bởi `quizQuestionSchema.data`, `bankQuestionShape.data` và `course-backup-schema.ts` — thêm một lần là phủ cả 3. `leafChildSchema` có object `data` riêng nên phải thêm lần hai. **Không** cần sửa nhánh `superRefine` nào: `audioMaxPlays` hợp lệ với **mọi** type (kể cả choice types, vốn để `data` null).

- [ ] **Step 1: Thêm field**

Trong `questionDataSchema` và trong `leafChildSchema.data`, thêm:

```ts
    // Số lần learner được phát audio của câu này (D-250). 0/thiếu = không giới hạn.
    audioMaxPlays: z.number().int().min(0).max(AUDIO_MAX_PLAYS_LIMIT).optional(),
```

Import ở đầu `validation.ts`: `import { AUDIO_MAX_PLAYS_LIMIT } from "@/lib/quiz-audio-plays";`

- [ ] **Step 2: Thêm schema body cho route**

Cạnh `quizCheckSchema` (L640):

```ts
// Body của POST /api/lessons/[id]/quiz/audio-play — xin một lượt nghe (D-250).
export const quizAudioPlaySchema = z.object({
  questionId: z.string().min(1),
  /** Attempt đang làm (quiz dạng exam). Thiếu ⇒ ngân sách đếm trọn đời cho câu. */
  attemptId: z.string().min(1).nullable().optional(),
});
```

- [ ] **Step 3: Build**

Run: `npm run build`
Expected: xanh.

- [ ] **Step 4: Commit**

```bash
git add src/lib/validation.ts
git commit -m "feat(quiz): validate audioMaxPlays + audio-play request body"
```

---

### Task 4: Route `POST /api/lessons/[id]/quiz/audio-play` (chốt bảo mật)

**Files:**

- Create: `src/app/api/lessons/[id]/quiz/audio-play/route.ts`
- Test: `src/app/api/lessons/[id]/quiz/audio-play/route.test.ts`

**Interfaces:**

- Consumes: `getLessonGate` (`@/lib/course-access`), `getAuthContext`/`AuthError`/`assertLearner` (`@/lib/auth`), `verifyShareToken` (`@/lib/share-access`), `enforceRateLimit` (`@/lib/rate-limit`), `quizAudioPlaySchema`, `resolveAudioMaxPlays`/`attemptKeyOf`/`hasPlaysLeft`/`remainingPlays`.
- Produces: response `{ url, maxPlays, playsUsed, remaining, unlimited }`. Hết lượt ⇒ 403 với `error` là `"AUDIO_PLAYS_EXHAUSTED"`.

> **Lấy `quiz/check/route.ts` làm khuôn** (`src/app/api/lessons/[id]/quiz/check/route.ts`) — cùng bộ gate (lesson gate + module lock + guest share token + preview), cùng cách trả lỗi. Mở file đó ra đọc trước khi viết, và **giữ nguyên** thứ tự gate của nó.

- [ ] **Step 1: Viết test đỏ, phủ mọi role (D-213)**

Tạo `src/app/api/lessons/[id]/quiz/audio-play/route.test.ts`. Mock theo đúng pattern các test route quiz đang dùng (`vi.mock("@/lib/prisma", …)`, `vi.mock("@/lib/auth", …)`, `vi.mock("@/lib/course-access", …)` — **mở một test route quiz sẵn có và copy đúng cách mock**, đừng tự nghĩ ra pattern mới). Các case bắt buộc:

```ts
describe("POST /api/lessons/[id]/quiz/audio-play", () => {
  it("student đã enroll, lượt đầu: trả url + remaining giảm 1 và ĐÃ ghi DB", async () => {
    // audioMaxPlays = 2, chưa có hàng nào ⇒ playsUsed 1, remaining 1
    // assert: upsert được gọi và response.data.remaining === 1
  });

  it("student hết lượt: 403 AUDIO_PLAYS_EXHAUSTED và KHÔNG tăng thêm", async () => {
    // đã có plays = 2, maxPlays = 2
  });

  it("câu không giới hạn (audioMaxPlays thiếu): trả unlimited, KHÔNG ghi DB", async () => {});

  it("guest qua share token hợp lệ: trả url + unlimited, KHÔNG ghi DB", async () => {});

  it("owner/admin preview: trả url + unlimited, KHÔNG ghi DB", async () => {});

  it("student chưa enroll: 403", async () => {});

  it("chưa đăng nhập, không share token: 401", async () => {});

  it("module đang bị khoá (không phải owner/admin): 403", async () => {});

  it("questionId không thuộc quiz của lesson này: 404", async () => {});

  it("câu không có audio ở prompt (mediaKind khác AUDIO): 400", async () => {});

  it("attemptId khác nhau ⇒ ngân sách riêng (làm lại được nghe lại)", async () => {
    // upsert phải được gọi với attemptKey = attemptId, không phải ""
  });
});
```

- [ ] **Step 2: Chạy, xác nhận ĐỎ**

Run: `npx vitest run "src/app/api/lessons/[id]/quiz/audio-play"`
Expected: FAIL — không tìm thấy module route.

- [ ] **Step 3: Implementation**

```ts
import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { assertLearner, AuthError, getAuthContext } from "@/lib/auth";
import { getLessonGate } from "@/lib/course-access";
import { prisma } from "@/lib/prisma";
import { enforceRateLimit } from "@/lib/rate-limit";
import { verifyShareToken } from "@/lib/share-access";
import { quizAudioPlaySchema } from "@/lib/validation";
import {
  attemptKeyOf,
  hasPlaysLeft,
  remainingPlays,
  resolveAudioMaxPlays,
} from "@/lib/quiz-audio-plays";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// ─── POST /api/lessons/[id]/quiz/audio-play ───────────────────────────────────
// Xin MỘT lượt nghe audio của một câu quiz (D-250). Đây là NGUỒN SỰ THẬT: client
// không được tự quyết còn lượt hay không, nó phải gọi route này trước khi phát.
// Hết lượt ⇒ 403; server không trả url.
//
// Giới hạn đã biết, cố ý chấp nhận (owner chốt 2026-07-25): audio vẫn nằm ở
// domain R2 công khai, nên ai copy được url thì tải file về nghe không giới hạn.
// Route này chặn cách lách thực tế: reload, xoá localStorage, devtools, đổi máy.
export async function POST(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const body = quizAudioPlaySchema.parse(await req.json());

    const ctx = await getAuthContext(req);
    const user = ctx.user;
    const gate = await getLessonGate(id, user);
    if (!gate) return jsonError(404, "Lesson not found");

    // Guest qua share token (D-233) — cùng gate với /quiz/check.
    const shareToken = req.nextUrl.searchParams.get("share");
    const guest = !user && (await verifyShareToken(gate.courseId, shareToken));
    if (!user && !guest) return jsonError(401, "Authentication required");
    if (!guest && !gate.canView) return jsonError(404, "Lesson not found");
    if (gate.lock.locked && !gate.isOwnerOrAdmin) return jsonError(403, "This module is locked");

    // Câu hỏi phải thuộc quiz của CHÍNH lesson này (không cho dò câu khoá khác).
    const question = await prisma.question.findFirst({
      where: { id: body.questionId, quiz: { lessonId: id } },
      select: { id: true, data: true, mediaUrl: true, mediaKind: true },
    });
    if (!question) return jsonError(404, "Question not found");
    if (!question.mediaUrl || question.mediaKind !== "AUDIO")
      return jsonError(400, "This question has no audio");

    const maxPlays = resolveAudioMaxPlays(question.data);

    // Ephemeral (guest hoặc owner/admin preview): không persist gì được, nên
    // không giới hạn — giống cách start/route.ts xử lý attempt. Đề thi thật phải
    // dùng tài khoản học sinh đã enroll.
    const ephemeral = guest || gate.isOwnerOrAdmin;
    if (ephemeral || maxPlays === 0) {
      return jsonOk({
        url: question.mediaUrl,
        maxPlays,
        playsUsed: 0,
        remaining: null,
        unlimited: true,
      });
    }

    // Từ đây: học sinh thật, câu có giới hạn.
    assertLearner(user!);
    const enrolled = await prisma.enrollment.findUnique({
      where: { userId_courseId: { userId: user!.id, courseId: gate.courseId } },
      select: { id: true },
    });
    if (!enrolled) throw new AuthError(403, "Enroll in this course to take the quiz");

    await enforceRateLimit(`audio-play:${user!.id}`, {
      name: "quiz-audio-play",
      limit: 60,
      windowSec: 60,
    });

    const attemptKey = attemptKeyOf(body.attemptId ?? null);

    // Tăng counter nguyên tử rồi mới kiểm tra trần: đọc-rồi-ghi sẽ cho hai tab
    // song song cùng thấy "còn 1 lượt" và cùng phát.
    const row = await prisma.quizAudioPlay.upsert({
      where: {
        userId_questionId_attemptKey: { userId: user!.id, questionId: question.id, attemptKey },
      },
      create: {
        userId: user!.id,
        lessonId: id,
        questionId: question.id,
        attemptKey,
        plays: 1,
      },
      update: { plays: { increment: 1 } },
      select: { plays: true },
    });

    // `plays` giờ đã tính cả lượt đang xin. Vượt trần ⇒ từ chối và KHÔNG trả url.
    // Counter cố ý không giảm lại: một lần xin là một lần tiêu, nếu không thì spam
    // request rồi bỏ là cách lách trần.
    if (row.plays > maxPlays) {
      return jsonError(403, "AUDIO_PLAYS_EXHAUSTED");
    }

    return jsonOk({
      url: question.mediaUrl,
      maxPlays,
      playsUsed: row.plays,
      remaining: remainingPlays(maxPlays, row.plays),
      unlimited: false,
    });
  } catch (error) {
    return handleApiError(error, "POST /api/lessons/[id]/quiz/audio-play");
  }
}
```

> `hasPlaysLeft` không dùng trong route (route kiểm tra sau khi increment). Nó dành cho client ở Task 5 — **đừng xoá nó khỏi lib**.

- [ ] **Step 4: Chạy test, xác nhận XANH**

Run: `npx vitest run "src/app/api/lessons/[id]/quiz/audio-play"`
Expected: PASS — 11 test.

- [ ] **Step 5: Build**

Run: `npm run build`
Expected: xanh.

- [ ] **Step 6: Commit**

```bash
git add "src/app/api/lessons/[id]/quiz/audio-play"
git commit -m "feat(quiz): server-counted audio play grant endpoint"
```

---

### Task 5: Player `LimitedAudioPlayer` (không thanh tua)

**Files:**

- Create: `src/components/quiz/LimitedAudioPlayer.tsx`
- Modify: `src/components/quiz/QuizFieldMedia.tsx`
- Modify: `src/app/courses/components/QuizQuestionItem.tsx:367`
- Modify: `src/app/api/lessons/[id]/quiz/route.ts`, `.../quiz/start/route.ts`, `src/lib/group-question.ts` (serve `audioMaxPlays` + `audioPlaysUsed`)

**Interfaces:**

- Consumes: `hasPlaysLeft`, `remainingPlays` từ Task 2; endpoint Task 4.
- Produces: `<LimitedAudioPlayer url lessonId questionId maxPlays playsUsed attemptId shareToken disabled t />`; `QuizFieldMedia` nhận prop mới:

```ts
  audioBudget?: {
    lessonId: string;
    questionId: string;
    maxPlays: number;
    playsUsed: number;
    attemptId?: string | null;
    shareToken?: string | null;
    /** QuizFieldMedia không có LocaleContext riêng nên `t` được truyền xuống. */
    t: (key: string, params?: Record<string, string | number>) => string;
  };
```

- Modify thêm: `src/app/api/lessons/[id]/quiz/route.ts` và `.../quiz/start/route.ts` (Step 1). **Không** sửa `src/lib/group-question.ts`.

> **Về quy ước "đừng fork component dùng chung":** `QuizFieldMedia` được **mở rộng bằng một prop**, không tách bản thứ hai; toàn bộ logic ngân sách nằm trong component con `LimitedAudioPlayer`. Owner đã đồng ý hướng này khi chốt tính năng.

- [ ] **Step 1: Serve `audioMaxPlays` + `audioPlaysUsed`**

Ở **cả ba** đường serve, thêm vào payload của mỗi câu (chỉ khi `mediaKind === "AUDIO"`):

```ts
        ...(q.mediaKind === "AUDIO"
          ? {
              audioMaxPlays: resolveAudioMaxPlays(q.data),
              audioPlaysUsed: playsByQuestion.get(q.id) ?? 0,
            }
          : {}),
```

`playsByQuestion` dựng **một truy vấn cho cả lesson**, không phải mỗi câu một truy vấn:

```ts
// Số lượt đã nghe của learner này cho từng câu (D-250). Guest/preview không
// có hàng nào ⇒ map rỗng ⇒ playsUsed 0.
const playRows = user
  ? await prisma.quizAudioPlay.findMany({
      where: { userId: user.id, lessonId: id, attemptKey: attemptKeyOf(attemptId) },
      select: { questionId: true, plays: true },
    })
  : [];
const playsByQuestion = new Map(playRows.map((r) => [r.questionId, r.plays]));
```

- Ở `quiz/route.ts` (quiz thường): `attemptId = null`.
- Ở `quiz/start/route.ts`: dùng `attemptId` vừa tạo (biến `attemptId` đã có sẵn trong hàm, sau khối `if (!ephemeral)`), và **đặt truy vấn sau khi attempt được tạo**.
- Ở `stripLeaf` (`group-question.ts`): `stripLeaf` là hàm **pure**, không được truy vấn DB. GROUP child không có media riêng (`QuizEditor.tsx` ~L1964: stimulus và prompt của child không có slot media) ⇒ **không cần gì ở đây**. Bỏ qua file này.

- [ ] **Step 2: Viết `LimitedAudioPlayer`**

```tsx
"use client";

import {
  Box,
  CircularProgress,
  IconButton,
  Stack,
  Typography,
  alpha,
  useTheme,
} from "@mui/material";
import { useCallback, useEffect, useRef, useState } from "react";
import PlayIcon from "@/components/icons/PlayIcon";
import PauseIcon from "@/components/icons/PauseIcon";
import { hasPlaysLeft, remainingPlays } from "@/lib/quiz-audio-plays";

/**
 * Audio quiz có giới hạn lượt nghe (D-250).
 *
 * KHÔNG có thanh tua: chỉ nút play/pause + một thanh tiến trình **không bấm được**.
 * Mọi cố gắng tua (media key, extension, script) bị `onSeeking` kéo về vị trí đã
 * theo dõi. Chống tua là client-only — HTTP Range làm việc chặn ở server bất khả
 * thi, và đây là mức trung thực nhất có thể hứa.
 *
 * Một "lượt" = một lần bắt đầu phát TỪ ĐẦU. Pause/resume trong cùng lượt miễn phí.
 * Lượt được server cấp qua POST .../quiz/audio-play; client không tự trừ.
 */
export default function LimitedAudioPlayer({
  url,
  lessonId,
  questionId,
  maxPlays,
  playsUsed: initialPlaysUsed,
  attemptId = null,
  shareToken = null,
  disabled = false,
  t,
}: {
  url: string;
  lessonId: string;
  questionId: string;
  maxPlays: number;
  playsUsed: number;
  attemptId?: string | null;
  shareToken?: string | null;
  disabled?: boolean;
  t: (key: string, params?: Record<string, string | number>) => string;
}) {
  const theme = useTheme();
  const audioRef = useRef<HTMLAudioElement | null>(null);
  /** Vị trí phát hợp lệ gần nhất — mốc để kéo lại khi phát hiện tua. */
  const watched = useRef(0);

  const [playsUsed, setPlaysUsed] = useState(initialPlaysUsed);
  const [playing, setPlaying] = useState(false);
  const [started, setStarted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState(0);

  const left = remainingPlays(maxPlays, playsUsed);
  const canStart = hasPlaysLeft(maxPlays, playsUsed);

  /** Xin server một lượt. Trả true khi được phép phát. */
  const claimPlay = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = shareToken ? `?share=${encodeURIComponent(shareToken)}` : "";
      const res = await fetch(`/api/lessons/${lessonId}/quiz/audio-play${qs}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ questionId, attemptId }),
      });
      const json = await res.json();
      if (!res.ok || !json?.success) {
        setError(t("courses.quiz.audioPlaysExhausted"));
        // Đồng bộ lại con số theo server (một tab khác có thể đã tiêu lượt).
        setPlaysUsed(maxPlays);
        return false;
      }
      setPlaysUsed(json.data.playsUsed ?? playsUsed + 1);
      return true;
    } catch {
      setError(t("courses.quiz.audioPlayFailed"));
      return false;
    } finally {
      setLoading(false);
    }
  }, [attemptId, lessonId, maxPlays, playsUsed, questionId, shareToken, t]);

  const onToggle = async () => {
    const el = audioRef.current;
    if (!el || disabled) return;

    // Đang phát ⇒ pause (không tốn lượt).
    if (playing) {
      el.pause();
      return;
    }
    // Resume giữa bài ⇒ miễn phí.
    if (started && el.currentTime > 0 && !el.ended) {
      void el.play();
      return;
    }
    // Bắt đầu từ đầu ⇒ tiêu một lượt.
    if (!canStart) return;
    const ok = await claimPlay();
    if (!ok) return;
    watched.current = 0;
    el.currentTime = 0;
    setStarted(true);
    void el.play();
  };

  // Chống tua: mọi lần `seeking` mà đích vượt quá vị trí đã theo dõi ⇒ kéo về.
  const onSeeking = () => {
    const el = audioRef.current;
    if (!el) return;
    if (Math.abs(el.currentTime - watched.current) > 1) {
      el.currentTime = watched.current;
    }
  };

  const onTimeUpdate = () => {
    const el = audioRef.current;
    if (!el) return;
    // Chỉ tiến khi là phát thật (bước nhảy nhỏ), không phải một cú tua.
    if (el.currentTime > watched.current && el.currentTime - watched.current < 1.5) {
      watched.current = el.currentTime;
    }
    setProgress(el.duration ? (watched.current / el.duration) * 100 : 0);
  };

  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    const onPlay = () => setPlaying(true);
    const onPause = () => setPlaying(false);
    const onEnded = () => {
      setPlaying(false);
      // Hết bài: lần bấm play tiếp theo là một lượt mới.
      setStarted(false);
      watched.current = 0;
    };
    el.addEventListener("play", onPlay);
    el.addEventListener("pause", onPause);
    el.addEventListener("ended", onEnded);
    return () => {
      el.removeEventListener("play", onPlay);
      el.removeEventListener("pause", onPause);
      el.removeEventListener("ended", onEnded);
    };
  }, []);

  return (
    <Box sx={{ my: 1 }}>
      {/* controls TẮT: đây là lý do không có thanh tua nào để kéo. */}
      <audio
        ref={audioRef}
        src={url}
        preload="none"
        onSeeking={onSeeking}
        onTimeUpdate={onTimeUpdate}
      />
      <Stack
        direction="row"
        spacing={1.5}
        sx={{
          alignItems: "center",
          p: 1.25,
          borderRadius: 2,
          border: "1px solid",
          borderColor: "divider",
          bgcolor: alpha(theme.palette.primary.main, 0.04),
        }}
      >
        <IconButton
          onClick={onToggle}
          disabled={disabled || loading || (!playing && !started && !canStart)}
          color="primary"
          aria-label={t(playing ? "courses.quiz.audioPause" : "courses.quiz.audioPlay")}
        >
          {loading ? (
            <CircularProgress size={20} />
          ) : playing ? (
            <PauseIcon size={20} />
          ) : (
            <PlayIcon size={20} />
          )}
        </IconButton>

        {/* Thanh tiến trình chỉ để XEM — không onClick, không con trượt. */}
        <Box sx={{ flex: 1, height: 6, borderRadius: 3, bgcolor: "divider", overflow: "hidden" }}>
          <Box
            sx={{
              width: `${Math.min(100, progress)}%`,
              height: "100%",
              bgcolor: "primary.main",
              transition: "width .2s linear",
            }}
          />
        </Box>

        <Typography variant="caption" sx={{ color: "text.secondary", whiteSpace: "nowrap" }}>
          {left === null
            ? t("courses.quiz.audioUnlimited")
            : left > 0
              ? t("courses.quiz.audioPlaysLeft", { left, max: maxPlays })
              : t("courses.quiz.audioPlaysUsedUp", { max: maxPlays })}
        </Typography>
      </Stack>
      {error ? (
        <Typography variant="caption" sx={{ color: "error.main", mt: 0.5, display: "block" }}>
          {error}
        </Typography>
      ) : null}
    </Box>
  );
}
```

> **Kiểm tra tên icon trước khi import:** mở `src/components/icons/index.ts` xem có `PlayIcon`/`PauseIcon` không. Nếu không có, dùng icon MUI `Outlined` (D-157: tên kết thúc `Outline` đã bị bỏ) hoặc icon sẵn có tương đương — **đừng tạo icon mới**.

- [ ] **Step 3: Nối vào `QuizFieldMedia`**

Thêm prop `audioBudget` và nhánh rẽ **trước** nhánh `kind === "AUDIO"` hiện có:

```tsx
if (kind === "AUDIO" && audioBudget && audioBudget.maxPlays > 0) {
  return (
    <LimitedAudioPlayer
      url={url}
      lessonId={audioBudget.lessonId}
      questionId={audioBudget.questionId}
      maxPlays={audioBudget.maxPlays}
      playsUsed={audioBudget.playsUsed}
      attemptId={audioBudget.attemptId ?? null}
      shareToken={audioBudget.shareToken ?? null}
      t={audioBudget.t}
    />
  );
}
```

`maxPlays === 0` hoặc không có `audioBudget` ⇒ rơi xuống `<audio controls>` như cũ (mọi audio hiện có không đổi).

- [ ] **Step 4: Truyền budget từ `QuizQuestionItem`**

Ở L367, đổi thành:

```tsx
<QuizFieldMedia
  media={{ mediaUrl: q.mediaUrl, mediaKind: q.mediaKind }}
  audioBudget={
    q.mediaKind === "AUDIO" && (q.audioMaxPlays ?? 0) > 0
      ? {
          lessonId,
          questionId: q.id,
          maxPlays: q.audioMaxPlays!,
          playsUsed: q.audioPlaysUsed ?? 0,
          attemptId,
          shareToken,
          t,
        }
      : undefined
  }
/>
```

`lessonId`, `attemptId`, `shareToken` phải được truyền vào `QuizQuestionItem` qua props từ `QuizRunner`/`VideoLessonPlayer` (đọc chỗ gọi hiện có; `QuizRunner` đã giữ `attemptId`). Thêm `audioMaxPlays?: number; audioPlaysUsed?: number;` vào type `Question` trong `QuizQuestionItem.tsx`.

- [ ] **Step 5: Chạy test + build**

Run: `npx vitest run src/components/quiz src/app/courses/components/QuizQuestionItem`
Expected: PASS (test cũ không được đỏ — mọi audio không có budget vẫn ra `<audio controls>`).

Run: `npm run build`
Expected: xanh.

- [ ] **Step 6: Commit**

```bash
git add src/components/quiz src/app/courses/components/QuizQuestionItem.tsx "src/app/api/lessons/[id]/quiz"
git commit -m "feat(quiz): limited-play audio player with no seek bar

Nợ test (D-245): chưa có test component cho LimitedAudioPlayer."
```

---

### Task 6: Editor — ô "Số lần được nghe"

**Files:**

- Modify: `src/app/teach/components/QuizEditor.tsx` — draft type (~L150), `emptyQuestion` (~L193), `mapWireQuestion` (~L298), serialize top-level (~L2974) + `serializeChild` (~L344), dirty-check (~L2490), UI cạnh `MediaThumb` của prompt (~L687)

**Interfaces:**

- Produces: draft field `audioMaxPlays: number` (0 = không giới hạn), ghi vào `data.audioMaxPlays`.

> **Cẩn thận:** `data` hiện chỉ được serialize cho FILL_BLANK / MATCHING / CLASSIFICATION / CHART / GROUP. `audioMaxPlays` phải đi cùng **mọi** type (câu trắc nghiệm có audio là ca dùng chính). ⇒ Chỗ serialize phải **trộn** `audioMaxPlays` vào `data` **bất kể type**, và khi type là choice thì `data` không còn là `undefined` mà là `{ audioMaxPlays: n }`.

- [ ] **Step 1: Draft + đọc/ghi wire**

Thêm `audioMaxPlays: number;` vào type `Question`, `audioMaxPlays: 0,` vào `emptyQuestion` + `emptyChild`, và `audioMaxPlays: q.data?.audioMaxPlays ?? 0,` vào `mapWireQuestion`.

Ở chỗ serialize (cả `serializeChild` và top-level), bọc kết quả `data` hiện tại:

```ts
/** Trộn audioMaxPlays vào data của MỌI type (0 ⇒ bỏ hẳn field cho gọn). */
function withAudioBudget<T extends object | undefined>(data: T, audioMaxPlays: number) {
  if (audioMaxPlays <= 0) return data;
  return { ...(data ?? {}), audioMaxPlays } as NonNullable<T> & { audioMaxPlays: number };
}
```

rồi dùng `data: withAudioBudget(<biểu thức data hiện tại>, q.audioMaxPlays)`.

Dirty-check thêm: `if (q1.audioMaxPlays !== q2.audioMaxPlays) return true;`

- [ ] **Step 2: UI**

Ngay sau `<MediaThumb media={q.media} … />` của prompt (~L687), thêm — **chỉ hiện khi media là AUDIO**:

```tsx
{
  q.media?.kind === "AUDIO" ? (
    <Stack direction="row" sx={{ alignItems: "center", gap: 1, mt: 1 }}>
      <ModernTextField
        label={t("teach.quiz.audioMaxPlays")}
        type="number"
        size="small"
        value={q.audioMaxPlays}
        onChange={(e) =>
          updateQuestion(qi, {
            audioMaxPlays: Math.max(
              0,
              Math.min(AUDIO_MAX_PLAYS_LIMIT, Number(e.target.value) || 0),
            ),
          })
        }
        sx={{ width: 160 }}
      />
      <ModernHelpTooltip
        title={t("teach.quiz.audioMaxPlaysHint")}
        variant="info"
        bare
        ariaLabel={t("teach.quiz.audioMaxPlays")}
      />
    </Stack>
  ) : null;
}
```

Import `AUDIO_MAX_PLAYS_LIMIT` từ `@/lib/quiz-audio-plays`.

- [ ] **Step 3: Chạy test + build**

Run: `npx vitest run src/app/teach/components/QuizEditor`
Expected: PASS trừ các fail có sẵn từ trước (dialog video, một test save-flow flaky).

Run: `npm run build`
Expected: xanh.

- [ ] **Step 4: Commit**

```bash
git add src/app/teach/components/QuizEditor.tsx
git commit -m "feat(teach): set how many times learners may play a question's audio

Nợ test (D-245): chưa có test component cho ô audioMaxPlays."
```

---

### Task 7: i18n (vi + en)

**Files:**

- Modify: `src/i18n/messages/vi.ts`, `src/i18n/messages/en.ts`

- [ ] **Step 1: Khối `teach.quiz`**

`vi.ts`:

```ts
      audioMaxPlays: "Số lần được nghe",
      audioMaxPlaysHint:
        "0 = nghe không giới hạn. Đặt 1–10 để học viên chỉ được bắt đầu phát đúng số lần đó; hệ thống đếm ở phía server nên tải lại trang không làm lại lượt. Tạm dừng rồi phát tiếp trong cùng một lượt không bị tính thêm. Người xem qua link chia sẻ và giáo viên xem trước thì không bị giới hạn.",
```

`en.ts`:

```ts
      audioMaxPlays: "Plays allowed",
      audioMaxPlaysHint:
        "0 = unlimited. Set 1–10 and the learner may only start playback that many times; the count is kept on the server, so reloading the page does not reset it. Pausing and resuming within one play is free. Share-link visitors and teacher previews are not limited.",
```

- [ ] **Step 2: Khối `courses.quiz`**

`vi.ts`:

```ts
      audioPlay: "Phát",
      audioPause: "Tạm dừng",
      audioPlaysLeft: "Còn {{left}}/{{max}} lượt nghe",
      audioPlaysUsedUp: "Đã nghe đủ {{max}} lượt",
      audioUnlimited: "Nghe không giới hạn",
      audioPlaysExhausted: "Bạn đã dùng hết số lượt nghe cho câu này.",
      audioPlayFailed: "Không phát được audio. Kiểm tra kết nối rồi thử lại.",
```

`en.ts`:

```ts
      audioPlay: "Play",
      audioPause: "Pause",
      audioPlaysLeft: "{{left}}/{{max}} plays left",
      audioPlaysUsedUp: "All {{max}} plays used",
      audioUnlimited: "Unlimited plays",
      audioPlaysExhausted: "You have used all your plays for this question.",
      audioPlayFailed: "Could not play the audio. Check your connection and try again.",
```

> **Kiểm tra cú pháp nội suy thật của repo** (`{{left}}` vs `{left}`) bằng cách mở một chuỗi có tham số sẵn có, ví dụ `teach.quiz.pairLabel` dùng `{ number }`. Dùng đúng cú pháp đó, đừng copy `{{}}` nếu repo không dùng.

- [ ] **Step 3: Build + commit**

Run: `npm run build`

```bash
git add src/i18n/messages
git commit -m "i18n(quiz): vi+en copy for the audio play budget"
```

---

### Task 8: Kiểm thử thủ công + Decision Log

- [ ] **Step 1: Dựng đề trên dev**

Run: `npm run dev`

Teacher (premium+): tạo một câu quiz có audio ở prompt, đặt **Số lần được nghe = 2**, lưu.

- [ ] **Step 2: Kiểm thử học sinh (bắt buộc, D-213)**

Với **student đã enroll**:

- [ ] Player hiện **không có thanh tua**, badge "Còn 2/2 lượt nghe".
- [ ] Phát lần 1 → badge còn 1/2. Tạm dừng giữa bài rồi phát tiếp ⇒ **không** trừ thêm.
- [ ] Nghe hết bài, bấm phát lại ⇒ trừ thành 0/2.
- [ ] Hết lượt: nút play **disabled**, badge "Đã nghe đủ 2 lượt".
- [ ] **F5 reload trang** ⇒ vẫn "đã nghe đủ 2 lượt" (đây là điểm cốt lõi của cả tính năng).
- [ ] Xoá toàn bộ localStorage + đăng xuất/đăng nhập lại ⇒ vẫn hết lượt.
- [ ] Mở devtools, gọi tay `POST /api/lessons/<id>/quiz/audio-play` ⇒ **403**.
- [ ] Mở hai tab, cùng bấm phát khi còn 1 lượt ⇒ chỉ một tab phát được.

- [ ] **Step 3: Kiểm thử các role khác**

- [ ] **Guest** qua link chia sẻ ⇒ nghe không giới hạn (đúng như đã chốt), không tạo hàng nào trong `quiz_audio_plays`.
- [ ] **Owner/teacher xem trước** ⇒ không giới hạn.
- [ ] **Student chưa enroll** ⇒ 403.
- [ ] Quiz **có `maxAttempts` > 1**: làm lại lần 2 ⇒ **được nghe lại đủ 2 lượt** (ngân sách theo attempt).
- [ ] Câu audio **không đặt giới hạn** (0) ⇒ vẫn là `<audio controls>` gốc, có thanh tua, không gọi endpoint nào.

- [ ] **Step 4: Lint + build**

Run: `npm run lint && npm run build`

- [ ] **Step 5: Decision Log D-250**

`Edit` đuôi `];` của `DECISIONS[]` trong `docs/changelogs.html` (copy shape từ ~20 dòng cuối, **đừng đọc cả file**):

- `id`: `D-250`
- `title`: Quiz audio: giới hạn lượt nghe đếm ở server + player không thanh tua
- `decision`: Cấu hình `Question.data.audioMaxPlays` (1–10; 0/thiếu = không giới hạn) cho audio gắn ở prompt câu hỏi. **Server là nguồn sự thật**: bảng mới `QuizAudioPlay` unique `(userId, questionId, attemptKey)`, cấp lượt qua `POST /api/lessons/[id]/quiz/audio-play` — tăng counter **nguyên tử rồi mới kiểm tra trần** nên hai tab song song không cùng lách được, và **một lần xin là một lần tiêu** (không hoàn lại) để chặn spam-rồi-bỏ. Client không bao giờ tự quyết còn lượt. `attemptKey` = `QuizAttempt.id`, hoặc **chuỗi rỗng** khi quiz không tạo attempt (⇒ đếm trọn đời); cố ý không dùng `NULL` vì Postgres coi mỗi `NULL` là khác nhau trong unique index. Learner nghe bằng `LimitedAudioPlayer`: `<audio>` **không** `controls`, chỉ nút play + thanh tiến trình không bấm được, cộng `onSeeking` kéo `currentTime` về vị trí đã theo dõi.
- `notes`: **Giới hạn đã biết, owner chấp nhận (2026-07-25):** audio vẫn ở domain R2 **công khai** ⇒ ai copy được url thì tải file về nghe không giới hạn; route này chỉ chặn cách lách thực tế (reload, xoá localStorage, devtools, đổi máy/đăng nhập lại). **Chống tua chỉ là client** — HTTP Range khiến chặn ở server bất khả thi. **Guest (D-233) và owner/admin preview (D-227) KHÔNG bị giới hạn** vì cả hai không persist gì; đề thi thật phải dùng tài khoản học sinh đã enroll. Một "lượt" = một lần phát **từ đầu**; pause/resume miễn phí. Chỉ áp cho audio ở prompt — audio trên đáp án / cặp matching, **báo cáo cho giáo viên** (ai nghe mấy lần), và nút **transcript** đều ngoài phạm vi (nợ). **Nợ test (D-245):** component `LimitedAudioPlayer` + ô editor; route và lib đã có test đầy đủ theo role.

- [ ] **Step 6: Cập nhật memory**

Trong `…/memory/audio-media-epic.md`: phần "NỢ (owner hoãn 2026-07-25)" — bỏ mục "không có giới hạn số lần nghe" (đã làm, D-250), **giữ** mục nợ transcript. Trong `…/memory/aptis-multiple-matching-decision.md`: xoá dòng "CÒN MỞ ... giới hạn số lần nghe" và trỏ sang D-250.

- [ ] **Step 7: Commit**

```bash
git add docs/changelogs.html
git commit -m "docs: record D-250 server-counted quiz audio play budget"
```

---

## Ngoài phạm vi (cố ý, đã ghi nợ)

- **Khoá audio thành private + URL có ký** — owner chốt giữ public (2026-07-25). Đây là thứ duy nhất bít được lỗ "tải file về nghe".
- **Báo cáo cho giáo viên**: ai đã nghe mấy lần, trong gradebook / báo cáo proctoring (D-182).
- Giới hạn lượt nghe cho audio trên **đáp án** hoặc **cặp matching**.
- Ghi nhận số lần cố tua làm bằng chứng.
- Nút **"Hiện Transcript"** cho audio và video (nợ từ trước, xem memory `audio-media-epic`).
