# Xuất theo mẫu luận văn (Xem video + Thảo luận có ô) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.
> Repo này: implementer = OrcaRouter / agy (đọc `docs/agent-handbook/ANTIGRAVITY.md` trước Task 1); controller theo `docs/agent-handbook/CONTROLLER.md`.

**Goal:** Ghi nhận việc xem từng bài VIDEO + lần trả lời đầu của câu chèn, cho bài thảo luận có ô do giáo viên khai, và thêm 2 sheet "Xem video" / "Thảo luận có ô" vào file Sổ điểm .xlsx.

**Architecture:** Một dòng tổng hợp `VideoWatch` cho mỗi cặp học sinh × bài video, cập nhật qua `POST /api/lessons/[id]/video-watch` (nhịp ~15s, có giới hạn tốc độ phía server). Lần trả lời đầu của câu chèn lưu ở `CheckpointFirstAnswer`, khoá theo thứ tự câu. Thảo luận có ô = `Lesson.discussionFields` + `DiscussionMessage.fields`, `body` vẫn được sinh. `buildClassroomWorkbook` đọc các bảng này để dựng 2 sheet mới.

**Tech Stack:** Next.js 16 App Router, React 19, MUI 9, Prisma 7 / PostgreSQL, zod, ExcelJS, vitest.

**Spec:** `docs/superpowers/specs/2026-11-23-research-export-video-discussion-design.md` — đọc cả spec trước khi làm.

## Global Constraints

- **Hạn:** phần Video (Task 1–6) phải lên production **trước 02/12/2026**. Nếu thiếu thời gian, ship Task 1–6 trước, Task 7–10 sau.
- Skill chủ đề phải load: `database` (Task 1, 3, 4, 6, 8, 10), `rbac` (Task 3, 4, 8), `component-reuse` (Task 5, 9), `learning-platform` (mọi task), `legal-compliance` (Task 11).
- Mọi route: `export const runtime = "nodejs"`, `export const dynamic = "force-dynamic"`, thân hàm bọc `try/catch` → `handleApiError(err, "<METHOD> <path>", req)`; body qua zod ở `src/lib/validation.ts`.
- Ai được ghi xem video / câu chèn: `requireAuth` → `assertLearner` → **thêm** `user.role === "admin"` ⇒ không ghi → `getLessonGate` (`canView`, không `lock.locked`, `!isOwnerOrAdmin`, `type === "VIDEO"`) → `Enrollment` tồn tại. Sai ⇒ trả lỗi như route `progress` (401/403/404); client nuốt mọi lỗi.
- Ghi nhận **không bao giờ** làm thay đổi hành vi phát, chống tua, câu chèn hiện tại của trình phát.
- Giờ trong file xuất: `formatDateTime` (`EXPORT_TIME_ZONE = "Asia/Ho_Chi_Minh"`); chuỗi người dùng qua `sanitizeExcelText`.
- Mọi chữ người dùng thấy: i18n vi + en (`src/i18n/messages/vi.ts`, `en.ts`).
- Không đổi `LessonProgress`, nút "Hoàn thành & tiếp", chứng chỉ.
- Không chạm `LessonPane.tsx` (file chịu lực layout) trừ khi bắt buộc; nếu chạm ⇒ báo controller để chạy `npm run test:layout`.
- Coverage code mới ≥ 70% (D-234); test theo hành vi đủ vai (D-213).
- Implementer không chạy `db:migrate:deploy`, không đọc `.env*`, không `next dev`, không merge/push/tag, không `npm run format` (chỉ `npx prettier --write <file đã sửa>`).

## Review Focus

1. YouTube trả `getDuration() = 0` trước khi có metadata ⇒ server bỏ qua `duration ≤ 0` khi chưa biết thời lượng, không bao giờ ghi `NaN`/`Infinity`, `watchedPct` không chia cho 0. (Test ở Task 2 + Task 3.)
2. Em đóng tab giữa chừng ⇒ nhịp cuối gửi bằng `keepalive` lúc `pagehide`; mất tối đa một nhịp. (Test ở Task 5.)
3. Giáo viên mở bài ở chế độ xem thử / mô phỏng (`preview`, `simulate`) ⇒ client không gửi gì. (Test ở Task 5.)
4. Mạng lỗi, 429, 403 ⇒ trình phát chạy y như cũ, không toast, không console error lặp. (Test ở Task 5.)
5. Em trong lớp chưa từng mở video, và bài không có câu chèn ⇒ dòng xuất `Chưa · 0 · (trống) · 0 · (trống)`, không lỗi. (Test ở Task 6.)

---

### Task 0 (controller): Nhánh + commit spec/plan

- [ ] `git checkout -b feat/research-export master`
- [ ] Commit spec + plan (commit này là `FIX_BASE`).

### Task 1: Schema + migration

**Files:**
- Modify: `prisma/schema.prisma` (thêm `VideoWatch`, `CheckpointFirstAnswer` đúng như spec §5; thêm `Lesson.discussionFields Json?`, `DiscussionMessage.fields Json?`; back-relation trên `User` và `Lesson`)
- Create: `prisma/migrations/20261123120000_research_export/migration.sql` (viết tay, theo format `20261120120000_class_student_codes`: `CREATE TABLE` + `CREATE UNIQUE INDEX` + `CREATE INDEX` + `ADD FOREIGN KEY` ON DELETE CASCADE; `ALTER TABLE ... ADD COLUMN "discussionFields" JSONB`, `ADD COLUMN "fields" JSONB`)

**Interfaces:** Produces Prisma models `videoWatch`, `checkpointFirstAnswer`; unique keys `userId_lessonId` và `userId_lessonId_ordinal`.

- [ ] Sửa schema đúng spec §5 (cột `durationSec Float`, `maxWatchedSec Float @default(0)`; `CheckpointFirstAnswer` **không** có relation tới `Question`).
- [ ] Viết `migration.sql`; tên index/constraint theo quy ước Prisma (`video_watches_userId_lessonId_key`, `checkpoint_first_answers_userId_lessonId_ordinal_key`, `..._lessonId_idx`).
- [ ] `npm run db:generate` ⇒ không lỗi; `npx tsc --noEmit` ⇒ không lỗi mới.
- [ ] Commit `feat(db): bảng ghi nhận xem video + cột ô thảo luận`.
- [ ] **(controller)** Áp migration lên DB dùng chung: `npm run db:migrate:deploy`.

### Task 2: Logic thuần ghi nhận xem video

**Files:**
- Create: `src/lib/video-watch.ts` (thuần, không `server-only`), `src/lib/video-watch.test.ts`
- Modify: `src/lib/lesson-completion.ts` — export `WATCH_THRESHOLD_TOLERANCE_PCT = 1` (việc `VideoLessonPlayer.tsx:28` import hằng này thay hằng cục bộ làm ở Task 5, cùng lượt sửa file đó).

**Interfaces — Produces:**
```ts
export const RATE_CAP_MULTIPLIER = 2;
export const RATE_CAP_GRACE_SEC = 20;
export type WatchState = {
  durationSec: number; maxWatchedSec: number; fullWatchedAt: Date | null;
  rewatchCount: number; lastSessionId: string | null; lastBeatAt: Date | null;
};
export type WatchEvent = {
  sessionId: string; event: "play" | "beat" | "ended";
  position: number; duration: number; fromEnded?: boolean;
};
export function applyWatchEvent(prev: WatchState | null, ev: WatchEvent, now: Date, serverDurationSec: number | null): WatchState;
export function watchedPct(maxWatchedSec: number, durationSec: number): number; // số nguyên 0–100
export function isFullyWatched(maxWatchedSec: number, durationSec: number): boolean;
export function checkpointOrdinal(checkpoints: { id: string; atSeconds: number; sortOrder: number }[], questionId: string): number | null;
export function checkpointColumn(totalCheckpoints: number, answers: { ordinal: number; correct: boolean }[]): 0 | 1 | null;
```

Luật (spec §6.2–6.5):
- `durationSec`: `serverDurationSec` nếu > 0; ngược lại giữ `prev.durationSec` nếu > 0; ngược lại `ev.duration` nếu hữu hạn > 0; ngược lại 0.
- `maxWatchedSec = clamp(max(prev, min(position, prev + elapsed × 2 + 20)), 0, durationSec || +∞)`; `elapsed = (now − lastBeatAt)/1000`, dòng mới ⇒ trần `20`. `position` không hữu hạn/âm ⇒ coi như 0.
- `isFullyWatched` = `durationSec > 0 && maxWatchedSec / durationSec × 100 ≥ 100 − WATCH_THRESHOLD_TOLERANCE_PCT`. Lần đầu đúng ⇒ `fullWatchedAt = now`, không đổi lại.
- Xem lại: chỉ khi `event === "play"` **và** `prev?.fullWatchedAt` đã có **trước** sự kiện này **và** (`sessionId !== prev.lastSessionId` **hoặc** `fromEnded`) ⇒ `+1`. Luôn đặt `lastSessionId = sessionId`, `lastBeatAt = now`.
- `checkpointOrdinal`: sắp `atSeconds` tăng rồi `sortOrder` tăng, trả vị trí 1-based; không có ⇒ `null`.
- `checkpointColumn`: `total = 0` ⇒ `null`; có `ordinal ≤ total` sai ⇒ `0`; đủ `1…total` đều đúng ⇒ `1`; còn lại ⇒ `null`.

- [ ] **Viết test đỏ** `video-watch.test.ts`:
  - `"dòng mới chỉ nhận tối đa 20 giây"`: `applyWatchEvent(null, {event:"beat", position:300, duration:600,...}, t0, null).maxWatchedSec === 20`.
  - `"nhảy cóc bị cắt theo 2× thời gian thực + 20s"`: prev `maxWatchedSec 100, lastBeatAt t0`, now `t0+15s`, position 500 ⇒ `130`.
  - `"không vượt thời lượng"`; `"position NaN/âm ⇒ không đổi"`; `"duration 0 ⇒ durationSec 0, watchedPct 0, không fullWatchedAt"`.
  - `"đạt 99% ⇒ fullWatchedAt = now; lần sau không đổi"`.
  - Xem lại: `"chưa đủ 100% ⇒ play phiên mới không tính"`, `"đã đủ, phiên mới ⇒ +1"`, `"đã đủ, cùng phiên, play lại sau pause ⇒ 0"`, `"đã đủ, cùng phiên, fromEnded ⇒ +1"`, `"play đúng nhịp vừa đạt 100% lần đầu ⇒ 0"`.
  - `checkpointOrdinal` (thứ tự theo atSeconds rồi sortOrder; id lạ ⇒ null); `checkpointColumn` 4 trạng thái (`0 câu ⇒ null`, `có sai ⇒ 0`, `đủ đúng ⇒ 1`, `thiếu câu chưa sai ⇒ null`).
- [ ] Chạy `npx vitest run src/lib/video-watch.test.ts` ⇒ FAIL (module chưa có).
- [ ] Viết `video-watch.ts`.
- [ ] Chạy lại ⇒ PASS. Commit `feat: logic ghi nhận xem video`.

### Task 3: Route `POST /api/lessons/[id]/video-watch`

**Files:**
- Create: `src/app/api/lessons/[id]/video-watch/route.ts`, `route.test.ts`
- Create: `src/lib/video-watch-service.ts` (`import "server-only"`)
- Modify: `src/lib/validation.ts` — `videoWatchEventSchema`

**Interfaces:**
- Consumes: `applyWatchEvent` (Task 2).
- Produces: `POST` trả `jsonOk({ maxWatchedSec: number, durationSec: number })`; `recordWatchEvent(userId: string, lessonId: string, ev: WatchEvent): Promise<{ maxWatchedSec: number; durationSec: number }>`.
- `videoWatchEventSchema = z.object({ sessionId: z.string().min(8).max(64), event: z.enum(["play","beat","ended"]), position: z.number().finite().min(0).max(86400), duration: z.number().finite().min(0).max(86400), fromEnded: z.boolean().optional() })`.

Service: transaction `Serializable`, đọc dòng `videoWatch` (unique `userId_lessonId`), lấy `MediaAsset.durationSec` khi `lesson.bunnyVideoId` có, gọi `applyWatchEvent`, upsert. `P2002`/`P2034` (hai nhịp đồng thời tạo dòng) ⇒ thử lại một lần.

Route: chuỗi kiểm ở Global Constraints; `enforceRateLimit(user.id, { name: "video-watch", limit: 30, windowSec: 60 })` **sau** `requireAuth`.

- [ ] **Test đỏ** (mock prisma theo mẫu `progress/route.test.ts`):
  - `"401 khi chưa đăng nhập"`; `"403 teacher (assertLearner)"`; `"403/không ghi với admin"`; `"404 không xem được"`; `"403 bài khoá"`; `"400 bài không phải VIDEO"`; `"403 chưa ghi danh"`; `"400 body sai (duration NaN, event lạ)"`.
  - `"học sinh: dòng mới được upsert với maxWatchedSec ≤ 20 và trả về giá trị đó"`.
  - `"video Bunny: durationSec lấy từ MediaAsset, bỏ qua duration client"`.
  - Đủ vai D-213: chủ khoá và co-teacher ACCEPTED (`isOwnerOrAdmin: true`) ⇒ không ghi, không gọi upsert.
- [ ] `npx vitest run "src/app/api/lessons/[id]/video-watch"` ⇒ FAIL.
- [ ] Viết service + route + schema.
- [ ] Chạy lại ⇒ PASS; `npx tsc --noEmit` sạch. Commit `feat(api): ghi nhận xem video`.

### Task 4: Ghi lần trả lời đầu của câu chèn

**Files:**
- Modify: `src/app/api/lessons/[id]/quiz/check/route.ts`, `route.test.ts` (tạo nếu chưa có)
- Modify: `src/lib/validation.ts` — `quizCheckSchema` thêm `recordOnly: z.boolean().optional()`

**Interfaces:** Consumes `checkpointOrdinal` (Task 2). Hành vi trả về **không đổi**: `jsonOk({ correct })`; với `recordOnly: true` trả `jsonOk({ recorded: true })` (không lộ `correct` — câu không bắt buộc không có phản hồi đúng/sai mid-video).

- Sau khi chấm: nếu người gọi đủ điều kiện ghi (cùng chuỗi kiểm Task 3, nhưng **không** chặn chấm cho người không đủ điều kiện — chủ khoá xem thử vẫn chấm được như cũ), tính `ordinal` từ các câu `atSeconds != null` của quiz bài này, `createMany({ data: [{ userId, lessonId, ordinal, questionId, atSeconds, correct }], skipDuplicates: true })`.
- Ghi lỗi ⇒ log + bỏ qua, không đổi phản hồi.

- [ ] **Test đỏ**: `"lần đầu sai rồi đúng ⇒ chỉ một dòng correct=false"` (lần 2 `createMany` với `skipDuplicates`, assert dữ liệu gửi vào); `"recordOnly ⇒ không trả correct"`; `"chủ khoá/co-teacher/admin ⇒ vẫn chấm, không ghi"`; `"teacher không ghi danh ⇒ không ghi"`; `"phản hồi không chứa đáp án"`; `"lỗi ghi ⇒ vẫn trả {correct}"`.
- [ ] Chạy ⇒ FAIL; sửa route; chạy ⇒ PASS. Commit `feat(api): lưu lần trả lời đầu của câu chèn`.

### Task 5: Client — bộ đếm ghi nhận + nối vào trình phát

**Files:**
- Create: `src/app/courses/components/useVideoWatchTracker.ts`, `useVideoWatchTracker.test.ts`
- Modify: `src/app/courses/components/VideoLessonPlayer.tsx`, `VideoLessonPlayer.test.tsx`

**Interfaces — Produces:**
```ts
export function useVideoWatchTracker(opts: { lessonId: string; enabled: boolean }): {
  onTick(time: number, duration: number): void;   // gọi từ tick 400ms hiện có
  onPlay(): void;                                  // mỗi lần chuyển sang phát
  onEnded(): void;
};
```
- `enabled = mediaTag === "video" && isAuthenticated && !preview && !simulate` (tính trong `VideoLessonPlayer`).
- `sessionId`: `crypto.randomUUID()` một lần mỗi mount.
- Mốc liên tục: chỉ tăng khi `0 < time − mốc ≤ CONTINUOUS_STEP_SEC (2)`; mồi bằng `maxWatchedSec` trả về từ phản hồi `play` (`mốc = max(mốc, server)`).
- "Đang phát" = `time` tăng giữa hai tick. Gửi `beat` khi đang phát và đã ≥ 15s kể từ lần gửi trước; gửi một `beat` khi chuyển từ phát sang dừng; `pagehide` / `visibilitychange→hidden` ⇒ `fetch(..., { method:"POST", keepalive:true })`.
- `fromEnded = true` cho `play` đầu tiên sau `onEnded`.
- Mọi lỗi fetch / `!res.ok` ⇒ nuốt im lặng.
- Nối provider: direct/HLS `v.addEventListener("play")`; YouTube `onStateChange` `e.data === 1` (PLAYING); Vimeo `player.on("play")`. Gỡ listener khi teardown.
- Câu chèn **không bắt buộc**: trong `confirmAnswer`, khi `!requiredRef.current && enabled && activeQ.atSeconds != null` và câu chưa gửi trong mount này ⇒ `POST quiz/check` với `recordOnly: true`, fire-and-forget, UI không đổi.
- Sửa khoá localStorage chống tua: `lh:maxWatched:${userId}:${lessonId}` (`userId` từ `useAuth()`); khoá cũ bỏ qua.

- [ ] **Test đỏ** (hook, fake timers + mock `fetch`):
  - `"enabled=false ⇒ không gọi fetch"` (preview/simulate/audio/khách).
  - `"tua từ 10 lên 300 không nâng mốc; phát liên tục thì nâng"`.
  - `"đang phát 15s ⇒ đúng 1 beat; dừng ⇒ thêm 1 beat; không phát ⇒ không gửi"`.
  - `"phản hồi play mồi mốc từ server"`.
  - `"ended rồi play ⇒ fromEnded true; play lần sau ⇒ không có fromEnded"`.
  - `"pagehide ⇒ fetch với keepalive"`.
  - `"fetch reject / 429 ⇒ không throw, không console.error"`.
  - Trong `VideoLessonPlayer.test.tsx`: `"câu chèn không bắt buộc ⇒ gửi recordOnly, video không bị chặn"`; `"khoá localStorage theo userId"`.
- [ ] Chạy ⇒ FAIL; viết hook + nối; chạy ⇒ PASS; chạy cả `src/app/courses/components` ⇒ không đỏ test cũ. Commit `feat(player): gửi ghi nhận xem video`.
- [ ] **(controller)** Kiểm tay trên app thật với một bài YouTube và một bài upload: xem → đọc dòng `video_watches`.

### Task 6: Sheet "Xem video" trong file Sổ điểm

**Files:**
- Modify: `src/lib/classroom-excel.ts` (+ test hiện có của nó), `src/i18n/messages/vi.ts`, `en.ts` (`teach.gradebook.excel.*`)

**Interfaces:** Consumes `watchedPct`, `checkpointColumn` (Task 2). Produces helper export `moduleLessonNumber(moduleTitle: string, moduleIndex: number): number` (dùng lại ở Task 10) — regex `/^\s*(?:bài\s*)?(\d+)/i`, không khớp ⇒ `moduleIndex` (1-based).

- Thêm sheet thứ 4 `k("sheetVideo")`, frozen hàng 1. Cột (i18n key → nhãn vi): `colStudentCode` Mã HS · `colName` Họ tên · `colClass` Lớp · `colAccountType` Loại tài khoản · `colUnit` Bài · `colVideoSegment` Đoạn video · `colWatchedAll` Đã xem hết đoạn · `colWatchedPct` Tỉ lệ đã xem (%) · `colWatchedAt` Xem xong lúc · `colRewatch` Số lần xem lại · `colCheckpointFirst` Câu hỏi chèn: đúng ở lần trả lời đầu · `colLessonTitle` Tên bài. Giá trị: `valueHS` "HS", `valueYes` "Có", `valueNo` "Chưa". en dịch tương ứng.
- Dòng: mọi `memberIds` × mọi bài `VIDEO` của khoá, thứ tự bài theo `module.sortOrder`, `section.sortOrder ?? -1`, `lesson.sortOrder` (như `getGradebookItems`); "Đoạn" = vị trí của bài trong các bài VIDEO cùng module (1-based). Xếp dòng theo Mã HS (chưa có mã ⇒ cuối, theo tên) rồi thứ tự bài.
- Lớp = `Class.title` (null ⇒ ô trống). Truy vấn `videoWatch` và `checkpointFirstAnswer` một lần mỗi bảng (`userId in`, `lessonId in`); số câu chèn hiện tại của mỗi bài = số `Question` có `atSeconds != null`.

- [ ] **Test đỏ**: `"em chưa xem vẫn có dòng: Chưa · 0 · '' · 0 · ''"`; `"đã xem đủ: Có · 100 · dd/mm/yyyy hh:mm giờ VN"`; `"đoạn đánh số lại theo từng module"`; `"Bài lấy từ 'Bài 7: …' và fallback thứ tự module"`; `"chỉ thành viên lớp"`; `"cột K theo checkpointColumn"`; `"Loại tài khoản luôn HS"`.
- [ ] Chạy ⇒ FAIL; viết; ⇒ PASS; `npm run test:i18n` xanh. Commit `feat(export): sheet Xem video`.
- [ ] **(controller)** Mốc phát hành sớm được phép: review → merge → tag phần Video nếu Task 7–10 chưa xong trước ~30/11.

### Task 7: Logic thuần ô thảo luận

**Files:** Create `src/lib/discussion-fields.ts` (thuần), `discussion-fields.test.ts`; Modify `src/lib/validation.ts`.

**Interfaces — Produces:**
```ts
export type DiscussionField = { id: string; label: string; kind: "TEXT" | "NUMBER" };
export type DiscussionFieldValues = Record<string, string | number>;
export const MAX_DISCUSSION_FIELDS = 8;
export function parseDiscussionFields(raw: unknown): DiscussionField[];           // rác ⇒ []
export function validateFieldValues(fields: DiscussionField[], raw: unknown):
  { ok: true; values: DiscussionFieldValues } | { ok: false; fieldId: string; error: string }; // error = i18n key
export function buildBodyFromFields(fields: DiscussionField[], values: DiscussionFieldValues): string; // "Nhãn: giá trị" mỗi dòng, theo thứ tự ô
export function removedFieldIdsWithAnswers(oldFields: DiscussionField[], newFields: DiscussionField[], answeredIds: Set<string>): string[];
```
- zod: `discussionFieldsSchema = z.array(z.object({ id: z.string().min(1).max(40), label: z.string().trim().min(1).max(100), kind: z.enum(["TEXT","NUMBER"]) })).max(8)` (id duy nhất — refine); `lessonUpdateSchema` thêm `discussionFields: discussionFieldsSchema.nullable().optional()`; `discussionMessageSchema` thêm `fields: z.record(z.string(), z.union([z.string(), z.number()])).optional()` và refine chấp nhận "có `fields`" thay cho body/ảnh.
- `TEXT`: trim, 1–2000 ký tự; `NUMBER`: số nguyên 0–9999 (nhận cả chuỗi số). Mã lỗi i18n: `errors.discussionField.required`, `.tooLong`, `.notInteger`, `.outOfRange`.

- [ ] **Test đỏ**: thiếu ô ⇒ lỗi đúng `fieldId`; số `12.5` / `-1` / `10000` / `"abc"` ⇒ lỗi; chuỗi `"32"` ⇒ `32`; ô lạ không thuộc danh sách ⇒ bị bỏ; `buildBodyFromFields` đúng thứ tự; `removedFieldIdsWithAnswers` chỉ trả ô bị xoá **và** có câu trả lời; `parseDiscussionFields(null) = []`.
- [ ] FAIL → viết → PASS. Commit `feat: logic ô thảo luận`.

### Task 8: API thảo luận có ô

**Files:** Modify `src/app/api/lessons/[id]/discussion/route.ts` (+test), `src/app/api/discussion/[id]/route.ts` (+test), `src/app/api/lessons/[id]/route.ts` (+test).

**Interfaces:** Consumes Task 7. GET `/api/lessons/[id]/discussion` đổi thành `jsonOk({ messages, fields })` (`fields: DiscussionField[]`, mỗi message thêm `fields: DiscussionFieldValues | null`) — cập nhật mọi chỗ đọc (chỉ `DiscussionThread.tsx`, Task 9).

- POST: bài có ô **và** tin gốc (`!parentId`) **và** người đăng không thuộc đội dạy/admin (`!gate.isOwnerOrAdmin`) ⇒ bắt buộc `fields`, `validateFieldValues` lỗi ⇒ `DomainError` có `field: <fieldId>`, 400; `body = buildBodyFromFields(...)`, lưu `fields`. Đội dạy/admin hoặc reply ⇒ như cũ, `fields` bị bỏ qua.
- DELETE `/api/discussion/[id]`: tác giả **không** thuộc đội dạy/admin, tin gốc có `fields != null` ⇒ 403. Đội dạy/admin xoá như cũ.
- PATCH `/api/lessons/[id]`: có `discussionFields` ⇒ chỉ cho `type === "DISCUSSION"` (khác ⇒ 400); đọc các `fields` đã nộp của bài, `removedFieldIdsWithAnswers` ≠ [] ⇒ `DomainError` field `discussionFields`, 409; `[]` hoặc `null` lưu `Prisma.JsonNull`.

- [ ] **Test đỏ**: học sinh thiếu ô ⇒ 400 có `field`; học sinh đủ ô ⇒ 201, `body` ghép đúng, `fields` lưu dạng số cho NUMBER; reply trong bài có ô ⇒ chữ tự do; chủ khoá / co-teacher / admin đăng gốc chữ tự do ⇒ 201; GET trả `fields` cấu hình; học sinh xoá tin gốc có ô ⇒ 403, xoá reply của mình ⇒ 200; chủ khoá / co-teacher / admin xoá tin có ô ⇒ 200; PATCH xoá ô đã có câu trả lời ⇒ 409, đổi nhãn ⇒ 200; PATCH `discussionFields` cho bài VIDEO ⇒ 400.
- [ ] FAIL → viết → PASS. Commit `feat(api): thảo luận có ô`.

### Task 9: UI — khai ô + điền ô + hiển thị

**Files:**
- Create: `src/app/teach/components/DiscussionFieldsEditor.tsx` (+`.test.tsx`)
- Modify: `src/app/teach/components/LessonEditor.tsx` (nhánh `type === "DISCUSSION"`, dòng ~1761; lưu qua cùng lệnh `PATCH /api/lessons/[id]` của phần cài đặt bài, dòng ~774), `src/app/courses/components/DiscussionThread.tsx` (+test), i18n vi + en.

**Interfaces:** `DiscussionFieldsEditor({ value: DiscussionField[]; onChange(next: DiscussionField[]): void; error?: string })`. `id` ô mới = `crypto.randomUUID().slice(0, 8)`.

- Editor: danh sách ô (nhãn `ModernTextField` có `id`, loại chữ/số, lên/xuống, xoá), nút "Thêm ô" có icon; tối đa 8; lỗi 409 hiện tầng 1 dưới khối (`ModernField`). Chữ hành động kèm icon.
- Thread: `fields.length > 0` và người xem là học sinh ⇒ form gốc là các ô có nhãn (TEXT = `ModernTextField multiline`, NUMBER = `ModernTextField type="number"`), lỗi theo `field` của envelope dưới đúng ô, focus ô lỗi đầu tiên, nút gửi luôn bật. Tin có `fields` hiển thị từng đoạn "nhãn" (đậm) + giá trị theo nhãn **hiện hành**; giá trị của ô không còn ⇒ hiện dưới nhãn i18n "Ô đã xoá". Ẩn nút xoá ở tin gốc có ô của chính học sinh.
- [ ] **Test đỏ**: editor thêm/xoá/đổi thứ tự/giới hạn 8; thread học sinh thấy 4 ô, gửi thiếu ⇒ lỗi dưới ô, đủ ⇒ gọi POST với `fields`; chủ khoá thấy ô soạn tự do; tin có ô hiện nhãn; học sinh không thấy nút xoá tin gốc có ô.
- [ ] FAIL → viết → PASS. Commit `feat(ui): thảo luận có ô`.

### Task 10: Sheet "Thảo luận có ô"

**Files:** Modify `src/lib/classroom-excel.ts` (+test), i18n vi + en.

**Interfaces:** Consumes `parseDiscussionFields` (Task 7), `moduleLessonNumber` (Task 6).

- Sheet thứ 5 `k("sheetDiscussion")`. Cột: A–E như Task 6 · `colPostedAt` Nộp lúc · một cột mỗi **nhãn** ô (gộp nhãn trùng giữa các bài, thứ tự theo lần xuất hiện đầu, bài theo thứ tự Task 6) · `colDiscussionLesson` Tên mục.
- Dòng: mọi tin **gốc** có `fields != null`, `userId ∈ memberIds`, ở mọi bài DISCUSSION có `discussionFields` khác rỗng; xếp Mã HS rồi `createdAt`. NUMBER ghi số; TEXT qua `sanitizeExcelText`.
- [ ] **Test đỏ**: một em đăng 2 lần ⇒ 2 dòng; em lớp khác bị loại; reply bị loại; giá trị `=SUM(A1)` bị chặn công thức; NUMBER là ô số; hai bài cùng nhãn ⇒ chung cột.
- [ ] FAIL → viết → PASS. Commit `feat(export): sheet Thảo luận có ô`.

### Task 11 (controller): Sổ pháp lý, Decision Log, memory

- [ ] `docs/legal-compliance.md`: §2.2 nhóm "Học tập" thêm `VideoWatch` (mức xem tổng hợp, số lần xem lại), `CheckpointFirstAnswer`, `DiscussionMessage.fields`; nhóm "Lớp học" ghi file xuất có 2 sheet mới (không email); §9 dòng `2026-11-23 | D-467 | …`, R-05 giữ mở; `node .claude/skills/legal-compliance/build-html.mjs`.
- [ ] Decision Log `D-467` (tag `Export`, `Video`, `Discussion`): quyết định Q1–Q7 của spec, khoá thứ tự câu chèn, bộ đếm riêng, ghi nhận vẫn do client gửi; owner quyết không sửa privacy / không nhắc đồng ý; R-05.
- [ ] Memory: file dự án mới + dòng index.
- [ ] Cổng: `npm run lint`, `npx tsc --noEmit`, vitest đầy đủ, `npm run build`; reviewer Opus 4 vai (CONTROLLER §5).
