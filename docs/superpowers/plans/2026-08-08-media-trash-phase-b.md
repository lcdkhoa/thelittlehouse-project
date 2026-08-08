# Media trash — Phase B (đếm ảnh từ cột SQL + chặn xoá) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: `superpowers:executing-plans` (Inline Execution).
> CLAUDE.md **cấm** `superpowers:subagent-driven-development` cho repo này. Steps dùng checkbox
> (`- [ ]`) để theo dõi.

**Goal:** Ảnh có số lượt dùng THẬT đếm từ mọi cột SQL có thể chứa URL ảnh, và một ảnh đang được
dùng **không vào được thùng rác** (409 `IN_USE`) — đóng khoảng hở đã biết của pha A (ảnh bìa/nền/
media câu hỏi bị bỏ vào thùng rác mà vẫn hiển thị).

**Architecture:** `countUsage` mở nhánh IMAGE, quét 8 cột SQL (`Course.coverImage`,
`Course.bgImage`, `Question.mediaUrl`, `QuestionOption.mediaUrl`, `BankQuestion.mediaUrl`,
`BankQuestionOption.mediaUrl`, `User.image`, `DiscussionMessage.imageUrl`) và trả **hai** trường
`{ count, complete }` theo bất biến #5. `findUsage` nhận thêm tham số `viewer` **bắt buộc**, liệt kê
đủ các bề mặt (bài học / khoá học / ngân hàng câu hỏi / ảnh đại diện) nhưng **chỉ trả về nơi người
hỏi được phép xem**, phần còn lại gộp thành `hiddenCount` ⇒ _"và n nơi khác"_. Chốt 409 tự áp ở
`assets/[id]/route.ts` vì nó đã đọc `countUsage` — không thêm nhánh mới.

**Tech Stack:** Next.js 16 route handlers, Prisma 7 (`groupBy`/`findMany`), React 19 + MUI 9,
Vitest + Testing Library, i18n `src/i18n/messages/{vi,en}.ts`.

## Global Constraints

- **Nhánh:** owner đã chốt — **làm tiếp thẳng trên `feat/media-trash-phase-a`**, không tạo nhánh mới.
  Commit pha B nối đuôi 13 commit pha A; một PR cho cả A+B.
- **Spec nguồn:** `docs/superpowers/specs/2026-08-08-media-trash-and-image-usage-design.md` §6
  (bảng cột), §3 bất biến #5, §5.6 (3 chỗ `usedCount ?? 0`), §12 (bảng chia pha).
- **Cố ý KHÔNG ở pha B** (đừng tự ý làm thêm): `Question.data.classification.cards[].mediaUrl`
  (JSONB) — pha C; `MediaBodyRef` / `mediaUsageKey` / backfill — pha C; `unusedOnly` cho ảnh —
  pha C (vẫn trả 0 dòng, xem Task 7); thùng rác cho `LessonAttachment` — epic khác.
- **`usageComplete` ở pha B là hằng theo `kind`**: `false` cho IMAGE (thân bài học là block JSON
  trên R2 — SQL chưa đọc được, `Lesson.bodyIndexedAt` **chưa tồn tại** trong schema, đã kiểm
  `prisma/schema.prisma`), `true` cho VIDEO/AUDIO. Pha C thay hằng này bằng cầu chì `bodyIndexedAt`.
- **Commit:** author `lcdkhoa <lcdkhoa@hotmail.com>`, **KHÔNG** `Co-Authored-By`. Message tiếng
  Việt, theo khuôn pha A (`feat(media): …` / `fix(media): …`). Nhiều dòng ⇒ `git commit -F <file>`.
- **Prettier chỉ trên file đã sửa**: `npx prettier --write <đúng file>`. **KHÔNG** `npm run format`.
- **i18n**: mọi chữ người dùng thấy phải có ở **cả** `vi.ts` và `en.ts` (D-200).
- **Test đủ 4 vai** ở mọi route/đơn vị rẽ theo vai: student ⇒ 403, teacher khác owner ⇒ 404,
  owner ⇒ OK, admin ⇒ bypass + `force=1` (D-213).
- **Bug fix ⇒ test ĐỎ trước** (rò rỉ `findUsage` là bug thật: `media-usage.ts` hiện trả tên bài học
  cho bất kỳ ai xem được asset).
- **Ngưỡng coverage: ~70% trên code mới**. Không hạ `coverage-baseline.json` hay floor.
- **Bẫy pha A còn nguyên giá trị:** (1) KHÔNG transform block JSON ở bất kỳ đâu; (2) action
  `logAdminAction` mới ⇒ phải khai ở `src/configs/admin-audit-actions.ts` + i18n vi/en — pha B
  **không thêm action mới** (`media_asset.trash` đã có, đã kiểm `admin-audit-actions.ts:40`);
  (3) `bunnyVideoId`/`url` là `@unique` nhưng `prismaMock` không bắt vi phạm; (4) `src/lib/**/*.test.ts`
  chạy env **node** — file test cho code chạy trên trình duyệt cần docblock `@vitest-environment jsdom`.
- **Mốc so sánh full suite trước khi bắt đầu:** 645 file / 7209 test xanh, 0 đỏ.

---

## File Structure

| File                                          | Trách nhiệm sau pha B                                                                                                                   |
| --------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `src/lib/media-usage.ts`                      | **Sửa.** `countUsage` trả `{count, complete}` + nhánh IMAGE 8 cột; `findUsage(asset, viewer)` trả `{refs, hiddenCount}` với lọc quyền   |
| `src/lib/media-usage.test.ts`                 | **Sửa.** Bỏ 2 test "ảnh không có số"; thêm test cho 8 cột, quyền xem, hiddenCount                                                       |
| `src/lib/media-trash.ts`                      | **Sửa.** `purgeAsset(asset, viewer)` chuyển tiếp viewer, trả thêm `hiddenCount`                                                         |
| `src/app/api/cron/media-purge/route.ts`       | **Sửa.** Viewer = owner nhận thông báo; câu báo lỗ kèm "và n nơi khác"; điều kiện báo tính cả ref bị ẩn                                 |
| `src/app/api/media/assets/route.ts`           | **Sửa.** `usedCount` là **số** cho mọi loại + `usageComplete`; ghi rõ vì sao `unusedOnly` cho ảnh vẫn 0 dòng                            |
| `src/app/api/media/assets/[id]/route.ts`      | **Sửa.** GET trả `usageHidden`; DELETE áp 409 cho ảnh; truyền viewer vào `findUsage`/`purgeAsset`                                       |
| `src/app/teach/multimedia/MediaManager.tsx`   | **Sửa.** `usedCount: number` + `usageComplete`; chip "Ít nhất n nơi"; 3 chỗ `usedCount ?? 0`; danh sách ref đa bề mặt + "và n nơi khác" |
| `src/components/Media/MediaLibraryPicker.tsx` | **Sửa.** Chỉ cập nhật comment (lý do ẩn bộ lọc "chưa dùng" cho ảnh đã đổi)                                                              |
| `src/i18n/messages/{vi,en}.ts`                | **Sửa.** `inUseAtLeast`, `usageAvatar`, `usageOthers`, `usageBank`, sửa `usedByEmpty`                                                   |
| `docs/changelogs.html`                        | **Sửa.** Append `D-352`                                                                                                                 |
| `docs/superpowers/specs/2026-08-08-…​.md`     | **Sửa.** Đổi Status sang "pha A+B thi hành xong"                                                                                        |

---

## Task 1: `countUsage` đếm ảnh từ 8 cột SQL, trả `{count, complete}`

**Files:**

- Modify: `src/lib/media-usage.ts:20-96`
- Test: `src/lib/media-usage.test.ts:10-55` (sửa) + thêm describe mới

**Interfaces:**

- Produces:
  ```ts
  export interface UsageCount {
    count: number;
    complete: boolean;
  }
  export async function countUsage(assets: UsageAsset[]): Promise<Map<string, UsageCount>>;
  ```
  `countUsage` đặt entry cho **MỌI** asset truyền vào (không còn `map.has() === false`).
- Consumes: không có.

- [ ] **Step 1: Viết test đỏ cho nhánh IMAGE + shape mới**

Sửa `src/lib/media-usage.test.ts`. **Xoá** hai test đã sai nghĩa:
`"never reports a count for an image (usage is unknown, spec §6)"` (dòng 33-36) và, ở Task 2,
`"returns nothing for an image"` (dòng 92-95). Sửa các assert cũ sang shape mới rồi thêm test mới:

```ts
describe("countUsage", () => {
  it("counts a video by matching lessons on bunnyVideoId", async () => {
    prismaMock.lesson.groupBy.mockResolvedValue([{ bunnyVideoId: "g", _count: { _all: 3 } }]);
    const map = await countUsage([{ id: "m1", kind: "VIDEO", bunnyVideoId: "g", url: null }]);
    expect(map.get("m1")).toEqual({ count: 3, complete: true });
  });

  it("đếm ảnh trên CẢ TÁM cột SQL — bỏ sót một cột là số 0 sai ⇒ mất ảnh", async () => {
    prismaMock.question.groupBy.mockResolvedValue([{ mediaUrl: "i.png", _count: { _all: 1 } }]);
    prismaMock.questionOption.groupBy.mockResolvedValue([
      { mediaUrl: "i.png", _count: { _all: 1 } },
    ]);
    prismaMock.bankQuestion.groupBy.mockResolvedValue([{ mediaUrl: "i.png", _count: { _all: 1 } }]);
    prismaMock.bankQuestionOption.groupBy.mockResolvedValue([
      { mediaUrl: "i.png", _count: { _all: 1 } },
    ]);
    // `course.groupBy` được gọi HAI lần (coverImage rồi bgImage) — mockResolvedValueOnce
    // theo đúng thứ tự trong Promise.all.
    prismaMock.course.groupBy
      .mockResolvedValueOnce([{ coverImage: "i.png", _count: { _all: 1 } }])
      .mockResolvedValueOnce([{ bgImage: "i.png", _count: { _all: 1 } }]);
    prismaMock.user.groupBy.mockResolvedValue([{ image: "i.png", _count: { _all: 1 } }]);
    prismaMock.discussionMessage.groupBy.mockResolvedValue([
      { imageUrl: "i.png", _count: { _all: 1 } },
    ]);

    const map = await countUsage([{ id: "i1", kind: "IMAGE", bunnyVideoId: null, url: "i.png" }]);
    expect(map.get("i1")).toEqual({ count: 8, complete: false });
  });

  it("ảnh KHÔNG BAO GIỜ complete ở pha B — thân bài học chưa được index (bất biến #5)", async () => {
    prismaMock.question.groupBy.mockResolvedValue([]);
    prismaMock.questionOption.groupBy.mockResolvedValue([]);
    prismaMock.bankQuestion.groupBy.mockResolvedValue([]);
    prismaMock.bankQuestionOption.groupBy.mockResolvedValue([]);
    prismaMock.course.groupBy.mockResolvedValue([]);
    prismaMock.user.groupBy.mockResolvedValue([]);
    prismaMock.discussionMessage.groupBy.mockResolvedValue([]);
    const map = await countUsage([{ id: "i1", kind: "IMAGE", bunnyVideoId: null, url: "i.png" }]);
    // count 0 + complete false ⇒ UI nói "Không xác định", KHÔNG nói "Chưa dùng".
    expect(map.get("i1")).toEqual({ count: 0, complete: false });
  });

  it("không đụng cột ảnh khi chỉ có audio — audio giữ đúng 5 cột như usedMediaKeys", async () => {
    prismaMock.lesson.groupBy.mockResolvedValue([{ audioUrl: "a.mp3", _count: { _all: 1 } }]);
    prismaMock.question.groupBy.mockResolvedValue([]);
    prismaMock.questionOption.groupBy.mockResolvedValue([]);
    prismaMock.bankQuestion.groupBy.mockResolvedValue([]);
    prismaMock.bankQuestionOption.groupBy.mockResolvedValue([]);
    const map = await countUsage([{ id: "a1", kind: "AUDIO", bunnyVideoId: null, url: "a.mp3" }]);
    expect(map.get("a1")).toEqual({ count: 1, complete: true });
    expect(prismaMock.course.groupBy).not.toHaveBeenCalled();
    expect(prismaMock.user.groupBy).not.toHaveBeenCalled();
  });

  it("đặt entry cho MỌI asset, kể cả cái không có khoá nào để đếm", async () => {
    const map = await countUsage([{ id: "v1", kind: "VIDEO", bunnyVideoId: null, url: null }]);
    expect(map.get("v1")).toEqual({ count: 0, complete: true });
    expect(prismaMock.lesson.groupBy).not.toHaveBeenCalled();
  });
});
```

Cũng sửa hai test cũ còn lại trong describe này sang shape mới:
`"reports zero for a video no lesson references"` ⇒ `toEqual({ count: 0, complete: true })`;
`"sums an audio across lesson + question + bank references"` ⇒ `toEqual({ count: 3, complete: true })`;
`"reports zero for an audio no reference matches, ignoring null-key rows"` ⇒
`toEqual({ count: 0, complete: true })`.

- [ ] **Step 2: Chạy test, thấy ĐỎ**

```bash
npx vitest run src/lib/media-usage.test.ts
```

Kỳ vọng: FAIL — `expected undefined to deeply equal { count: 8, complete: false }` (nhánh IMAGE
chưa tồn tại) và các test cũ đỏ vì shape trả về vẫn là `number`.

- [ ] **Step 3: Cài đặt**

Trong `src/lib/media-usage.ts`, thay toàn bộ khối `countUsage` (dòng 20-96) bằng:

```ts
export interface UsageCount {
  /** Số dòng SQL đang trỏ vào tài nguyên này — trên MỌI cột đọc được. */
  count: number;
  /**
   * Đã soi hết mọi nơi chưa (bất biến #5, spec §3). Pha B: `true` cho VIDEO/AUDIO
   * (mọi cột của chúng đều là cột SQL), `false` cho IMAGE — ảnh còn nhúng được
   * trong block JSON trên R2 mà SQL không đọc được. Pha C thay hằng này bằng cầu
   * chì `Lesson.bodyIndexedAt`.
   *
   * `count` và `complete` phải đi CÙNG NHAU tới UI: `complete && 0` ⇒ "Chưa dùng";
   * `!complete && n>0` ⇒ "Ít nhất n nơi"; `!complete && 0` ⇒ "Không xác định".
   */
  complete: boolean;
}

/** Cộng dồn kết quả groupBy vào một bảng đếm chung, khoá là giá trị cột. */
function tallyRows(
  tally: Map<string, number>,
  rows: Array<Record<string, unknown> & { _count: { _all: number } }>,
  keyField: string,
) {
  for (const r of rows) {
    const key = r[keyField] as string | null;
    // Một groupBy có thể trả dòng khoá null — bỏ qua, không cộng nhầm cho asset.
    if (key) tally.set(key, (tally.get(key) ?? 0) + r._count._all);
  }
}

/**
 * Bao nhiêu nơi đang tham chiếu mỗi tài nguyên. Tính LIVE từ các cột tham chiếu —
 * không bao giờ là số đếm lưu sẵn (spec §3): số đếm lệch ở đúng chỗ chết người là
 * số 0 sai ⇒ purge mất ảnh.
 *
 * Nguyên tắc chọn cột (spec §6): **đếm MỌI cột SQL có thể chứa URL**, không loại
 * trừ bằng suy đoán "đường UI đó không tới được". Thêm một query song song tốn vài
 * ms; bỏ sót một cột thì mất ảnh của giáo viên.
 *
 * Hàm này đặt entry cho MỌI asset truyền vào — nơi gọi không phải đoán nghĩa của
 * một khoá vắng mặt.
 */
export async function countUsage(assets: UsageAsset[]): Promise<Map<string, UsageCount>> {
  const videoIds = assets
    .filter((a) => a.kind === "VIDEO" && a.bunnyVideoId)
    .map((a) => a.bunnyVideoId as string);
  const audioUrls = assets.filter((a) => a.kind === "AUDIO" && a.url).map((a) => a.url as string);
  const imageUrls = assets.filter((a) => a.kind === "IMAGE" && a.url).map((a) => a.url as string);

  const byVideo = new Map<string, number>();
  // Một bảng đếm chung cho AUDIO + IMAGE: `url` là `@unique` nên hai tập khoá rời
  // nhau, không có chuyện một URL vừa được đếm theo luật audio vừa theo luật ảnh.
  const byUrl = new Map<string, number>();

  const jobs: Promise<void>[] = [];

  if (videoIds.length) {
    jobs.push(
      prisma.lesson
        .groupBy({
          by: ["bunnyVideoId"],
          where: { bunnyVideoId: { in: videoIds } },
          _count: { _all: true },
        })
        .then((rows) => {
          for (const r of rows as Array<{ bunnyVideoId: string | null; _count: { _all: number } }>)
            if (r.bunnyVideoId) byVideo.set(r.bunnyVideoId, r._count._all);
        }),
    );
  }

  if (audioUrls.length) {
    // Năm cột một tệp âm thanh có thể xuất hiện. Tập cột này phải khớp ĐÚNG
    // `usedMediaKeys` — hai con số nói khác nhau là bộ lọc "chưa dùng" nói dối.
    jobs.push(
      Promise.all([
        prisma.lesson.groupBy({
          by: ["audioUrl"],
          where: { audioUrl: { in: audioUrls } },
          _count: { _all: true },
        }),
        prisma.question.groupBy({
          by: ["mediaUrl"],
          where: { mediaUrl: { in: audioUrls } },
          _count: { _all: true },
        }),
        prisma.questionOption.groupBy({
          by: ["mediaUrl"],
          where: { mediaUrl: { in: audioUrls } },
          _count: { _all: true },
        }),
        prisma.bankQuestion.groupBy({
          by: ["mediaUrl"],
          where: { mediaUrl: { in: audioUrls } },
          _count: { _all: true },
        }),
        prisma.bankQuestionOption.groupBy({
          by: ["mediaUrl"],
          where: { mediaUrl: { in: audioUrls } },
          _count: { _all: true },
        }),
      ]).then(([lesson, q, qo, bq, bqo]) => {
        tallyRows(byUrl, lesson as never, "audioUrl");
        tallyRows(byUrl, q as never, "mediaUrl");
        tallyRows(byUrl, qo as never, "mediaUrl");
        tallyRows(byUrl, bq as never, "mediaUrl");
        tallyRows(byUrl, bqo as never, "mediaUrl");
      }),
    );
  }

  if (imageUrls.length) {
    // Tám cột SQL một URL ảnh có thể nằm (spec §6). `User.image` có mặt vì tab
    // "URL trực tiếp" của ImagePickerDialog vẫn dán được URL thư viện làm avatar;
    // `DiscussionMessage.imageUrl` có mặt theo cùng nguyên tắc không-suy-đoán.
    jobs.push(
      Promise.all([
        prisma.question.groupBy({
          by: ["mediaUrl"],
          where: { mediaUrl: { in: imageUrls } },
          _count: { _all: true },
        }),
        prisma.questionOption.groupBy({
          by: ["mediaUrl"],
          where: { mediaUrl: { in: imageUrls } },
          _count: { _all: true },
        }),
        prisma.bankQuestion.groupBy({
          by: ["mediaUrl"],
          where: { mediaUrl: { in: imageUrls } },
          _count: { _all: true },
        }),
        prisma.bankQuestionOption.groupBy({
          by: ["mediaUrl"],
          where: { mediaUrl: { in: imageUrls } },
          _count: { _all: true },
        }),
        prisma.course.groupBy({
          by: ["coverImage"],
          where: { coverImage: { in: imageUrls } },
          _count: { _all: true },
        }),
        prisma.course.groupBy({
          by: ["bgImage"],
          where: { bgImage: { in: imageUrls } },
          _count: { _all: true },
        }),
        prisma.user.groupBy({
          by: ["image"],
          where: { image: { in: imageUrls } },
          _count: { _all: true },
        }),
        prisma.discussionMessage.groupBy({
          by: ["imageUrl"],
          where: { imageUrl: { in: imageUrls } },
          _count: { _all: true },
        }),
      ]).then(([q, qo, bq, bqo, cover, bg, avatar, discussion]) => {
        tallyRows(byUrl, q as never, "mediaUrl");
        tallyRows(byUrl, qo as never, "mediaUrl");
        tallyRows(byUrl, bq as never, "mediaUrl");
        tallyRows(byUrl, bqo as never, "mediaUrl");
        tallyRows(byUrl, cover as never, "coverImage");
        tallyRows(byUrl, bg as never, "bgImage");
        tallyRows(byUrl, avatar as never, "image");
        tallyRows(byUrl, discussion as never, "imageUrl");
      }),
    );
  }

  await Promise.all(jobs);

  const counts = new Map<string, UsageCount>();
  for (const a of assets) {
    const count =
      a.kind === "VIDEO"
        ? a.bunnyVideoId
          ? (byVideo.get(a.bunnyVideoId) ?? 0)
          : 0
        : a.url
          ? (byUrl.get(a.url) ?? 0)
          : 0;
    counts.set(a.id, { count, complete: a.kind !== "IMAGE" });
  }
  return counts;
}
```

Giữ nguyên `usedMediaKeys` (không đụng) — nhưng sửa câu cuối trong docblock của nó, đoạn nói
"IMAGE không có ở đây … nơi gọi phải tự loại ảnh ra", thành:

```ts
 * IMAGE cố ý vắng mặt ở đây KỂ CẢ SAU PHA B: `countUsage` đã đếm được ảnh từ 8
 * cột SQL, nhưng thân bài học (block JSON trên R2) thì chưa — nên "chưa dùng" cho
 * ảnh vẫn là lời nói dối cho tới khi pha C có index. Nơi gọi phải tự loại ảnh ra.
```

- [ ] **Step 4: Chạy test, thấy XANH**

```bash
npx vitest run src/lib/media-usage.test.ts
```

Kỳ vọng: PASS (describe `findUsage` có thể còn đỏ do shape trả về — nếu vậy, chạy có lọc:
`npx vitest run src/lib/media-usage.test.ts -t countUsage`; nhóm `findUsage` sẽ xanh ở Task 2).

- [ ] **Step 5: Commit**

```bash
npx prettier --write src/lib/media-usage.ts src/lib/media-usage.test.ts
git add src/lib/media-usage.ts src/lib/media-usage.test.ts
git commit -m "feat(media): dem anh tu 8 cot SQL, tra kem co usageComplete"
```

(Message tiếng Việt có dấu ⇒ dùng `git commit -F`; xem Global Constraints.)

---

## Task 2: `findUsage` liệt kê đa bề mặt + lọc theo quyền xem (bịt rò rỉ #6)

**Files:**

- Modify: `src/lib/media-usage.ts:11-18` (interface) và `:172-200` (`findUsage`)
- Test: `src/lib/media-usage.test.ts` (describe `findUsage`)

**Interfaces:**

- Produces:
  ```ts
  export interface UsageRef {
    kind: "lesson" | "course" | "bank" | "avatar";
    lessonId?: string;
    lessonTitle?: string;
    courseId?: string;
    courseSlug?: string;
    label: string; // nhãn DỮ LIỆU (tên bài học / khoá học / đầu câu hỏi)
    labelKey?: string; // nhãn i18n cho ref không mang dữ liệu (avatar)
  }
  export interface UsageViewer {
    userId: string;
    isAdmin: boolean;
  }
  export interface UsageListing {
    refs: UsageRef[];
    hiddenCount: number;
  }
  export async function findUsage(asset: UsageAsset, viewer: UsageViewer): Promise<UsageListing>;
  ```
  `viewer` **bắt buộc** — có default an toàn nào cũng là cái bẫy: quên truyền ở một call-site mới
  là rò rỉ trở lại, mà `tsc` thì im lặng. Bắt buộc ⇒ mọi call-site đỏ cho tới khi khai báo rõ.
- Consumes: `UsageAsset` (Task 1, không đổi).

**Ghi chú thiết kế (đọc trước khi code):**

- `kind: "question"` trong union cũ **biến mất**: ref của media câu hỏi được quy về **bài học**
  qua `quiz.lesson` (spec §6) nên nó là một `lesson` ref, và dedup theo `lesson:<id>` gộp chung với
  ref theo `audioUrl`. Không nơi nào trong repo tạo ref `"question"` (đã grep) ⇒ xoá an toàn.
- **`DiscussionMessage` được ĐẾM (Task 1) nhưng KHÔNG BAO GIỜ liệt kê** — kể cả cho admin. Nó là
  nội dung của người khác và không có bề mặt sửa nào cho giáo viên; nó chỉ cộng vào `hiddenCount`.
  Đây là giới hạn có chủ ý, ghi rõ trong comment.
- **`hiddenCount` = số nơi bị lọc vì QUYỀN + số tin nhắn thảo luận.** Nó KHÔNG bằng
  `count − refs.length` của `countUsage`: dedup (một bài học vừa có `audioUrl` vừa có câu hỏi cùng
  URL) gộp hai dòng thành một ref mà không cộng vào `hiddenCount`. Chốt nghĩa: `refs` = **nơi bạn
  xem được**, `hiddenCount` = **nơi bạn không xem được**.
- Bài học không có `module.course` (dữ liệu lệch) ⇒ **ẩn** với người không phải admin: không chứng
  minh được quyền thì không nói ra.

- [ ] **Step 1: Viết test ĐỎ (rò rỉ #6 là bug thật — test này phải đỏ trước)**

Thay toàn bộ `describe("findUsage")` trong `src/lib/media-usage.test.ts`:

```ts
const OWNER = { userId: "u1", isAdmin: false };
const ADMIN = { userId: "adm", isAdmin: true };

/** Không nhánh nào của findUsage được phép nổ vì một model chưa mock. */
function mockNoRefs() {
  prismaMock.lesson.findMany.mockResolvedValue([]);
  prismaMock.question.findMany.mockResolvedValue([]);
  prismaMock.questionOption.findMany.mockResolvedValue([]);
  prismaMock.bankQuestion.findMany.mockResolvedValue([]);
  prismaMock.bankQuestionOption.findMany.mockResolvedValue([]);
  prismaMock.course.findMany.mockResolvedValue([]);
  prismaMock.user.findMany.mockResolvedValue([]);
  prismaMock.discussionMessage.count.mockResolvedValue(0);
}

describe("findUsage", () => {
  beforeEach(mockNoRefs);

  it("liệt kê bài học của video khi người hỏi dạy khoá đó", async () => {
    prismaMock.lesson.findMany.mockResolvedValue([
      { id: "l1", title: "Lesson 1", module: { course: { id: "c1", slug: "s1" } } },
    ]);
    // Truy vấn quyền trả về đúng c1 ⇒ nhìn thấy.
    prismaMock.course.findMany.mockResolvedValue([{ id: "c1" }]);
    const { refs, hiddenCount } = await findUsage(
      { id: "m1", kind: "VIDEO", bunnyVideoId: "g", url: null },
      OWNER,
    );
    expect(refs).toEqual([
      {
        kind: "lesson",
        lessonId: "l1",
        lessonTitle: "Lesson 1",
        courseId: "c1",
        courseSlug: "s1",
        label: "Lesson 1",
      },
    ]);
    expect(hiddenCount).toBe(0);
  });

  it("KHÔNG lộ bài học của khoá học người hỏi không dạy — gộp vào 'n nơi khác'", async () => {
    // Bug #6: ref chéo chủ sở hữu là có thật (restore copy `mediaUrl` nguyên văn).
    prismaMock.lesson.findMany.mockResolvedValue([
      { id: "l9", title: "Bí mật của người khác", module: { course: { id: "cX", slug: "sx" } } },
    ]);
    prismaMock.course.findMany.mockResolvedValue([]); // cX không thuộc quyền u1
    const { refs, hiddenCount } = await findUsage(
      { id: "m1", kind: "VIDEO", bunnyVideoId: "g", url: null },
      OWNER,
    );
    expect(refs).toEqual([]);
    expect(hiddenCount).toBe(1);
  });

  it("admin thấy hết, không có nơi nào bị ẩn", async () => {
    prismaMock.lesson.findMany.mockResolvedValue([
      { id: "l9", title: "L9", module: { course: { id: "cX", slug: "sx" } } },
    ]);
    const { refs, hiddenCount } = await findUsage(
      { id: "m1", kind: "VIDEO", bunnyVideoId: "g", url: null },
      ADMIN,
    );
    expect(refs).toHaveLength(1);
    expect(hiddenCount).toBe(0);
    // Admin bỏ qua hẳn truy vấn quyền.
    expect(prismaMock.course.findMany).not.toHaveBeenCalled();
  });

  it("co-teacher ACCEPTED được tính là xem được (truy vấn nêu đúng điều kiện)", async () => {
    prismaMock.lesson.findMany.mockResolvedValue([
      { id: "l1", title: "L1", module: { course: { id: "c1", slug: "s1" } } },
    ]);
    prismaMock.course.findMany.mockResolvedValue([{ id: "c1" }]);
    await findUsage({ id: "m1", kind: "VIDEO", bunnyVideoId: "g", url: null }, OWNER);
    expect(prismaMock.course.findMany).toHaveBeenCalledWith({
      where: {
        id: { in: ["c1"] },
        OR: [{ ownerId: "u1" }, { teachers: { some: { userId: "u1", status: "ACCEPTED" } } }],
      },
      select: { id: true },
    });
  });

  it("ảnh: gom bài học + khoá học + ngân hàng + avatar, dedup bài học trùng", async () => {
    // Cùng một bài học vừa dùng ảnh ở audioUrl-path (không có) vừa ở câu hỏi ⇒ 1 ref.
    prismaMock.question.findMany.mockResolvedValue([
      {
        id: "q1",
        quiz: { lesson: { id: "l1", title: "L1", module: { course: { id: "c1", slug: "s1" } } } },
      },
    ]);
    prismaMock.questionOption.findMany.mockResolvedValue([
      {
        id: "qo1",
        question: {
          quiz: { lesson: { id: "l1", title: "L1", module: { course: { id: "c1", slug: "s1" } } } },
        },
      },
    ]);
    prismaMock.course.findMany
      .mockResolvedValueOnce([{ id: "c2", slug: "s2", title: "Khoá 2", ownerId: "u1" }]) // cover/bg
      .mockResolvedValueOnce([{ id: "c1" }, { id: "c2" }]); // truy vấn quyền
    prismaMock.bankQuestion.findMany.mockResolvedValue([
      { id: "b1", prompt: "Câu hỏi ngân hàng", ownerId: "u1" },
    ]);
    prismaMock.user.findMany.mockResolvedValue([{ id: "u1", name: "Tôi" }]);

    const { refs, hiddenCount } = await findUsage(
      { id: "i1", kind: "IMAGE", bunnyVideoId: null, url: "i.png" },
      OWNER,
    );
    expect(refs.map((r) => r.kind).sort()).toEqual(["avatar", "bank", "course", "lesson"]);
    expect(refs.filter((r) => r.kind === "lesson")).toHaveLength(1); // dedup
    expect(refs.find((r) => r.kind === "avatar")).toMatchObject({
      labelKey: "teach.media.usageAvatar",
    });
    expect(hiddenCount).toBe(0);
  });

  it("ảnh dùng làm avatar của NGƯỜI KHÁC ⇒ chỉ đếm, không liệt kê", async () => {
    prismaMock.user.findMany.mockResolvedValue([{ id: "someone-else", name: "Ai đó" }]);
    const { refs, hiddenCount } = await findUsage(
      { id: "i1", kind: "IMAGE", bunnyVideoId: null, url: "i.png" },
      OWNER,
    );
    expect(refs).toEqual([]);
    expect(hiddenCount).toBe(1);
  });

  it("tin nhắn thảo luận chỉ cộng vào 'n nơi khác', không bao giờ liệt kê", async () => {
    prismaMock.discussionMessage.count.mockResolvedValue(3);
    const { refs, hiddenCount } = await findUsage(
      { id: "i1", kind: "IMAGE", bunnyVideoId: null, url: "i.png" },
      ADMIN,
    );
    expect(refs).toEqual([]);
    expect(hiddenCount).toBe(3);
  });

  it("ngân hàng câu hỏi của người khác không lộ prompt", async () => {
    prismaMock.bankQuestion.findMany.mockResolvedValue([
      { id: "b9", prompt: "Đề thi mật", ownerId: "other" },
    ]);
    const { refs, hiddenCount } = await findUsage(
      { id: "i1", kind: "IMAGE", bunnyVideoId: null, url: "i.png" },
      OWNER,
    );
    expect(refs).toEqual([]);
    expect(hiddenCount).toBe(1);
  });

  it("bài học không có khoá học ⇒ ẩn với giáo viên, hiện với admin", async () => {
    prismaMock.lesson.findMany.mockResolvedValue([{ id: "l3", title: "Orphan", module: null }]);
    const asTeacher = await findUsage(
      { id: "v1", kind: "VIDEO", bunnyVideoId: "g", url: null },
      OWNER,
    );
    expect(asTeacher).toEqual({ refs: [], hiddenCount: 1 });
    const asAdmin = await findUsage(
      { id: "v1", kind: "VIDEO", bunnyVideoId: "g", url: null },
      ADMIN,
    );
    expect(asAdmin.refs[0]).toMatchObject({ lessonId: "l3", courseId: undefined });
  });

  it("asset chưa có khoá tham chiếu ⇒ không truy vấn gì", async () => {
    const out = await findUsage({ id: "v1", kind: "VIDEO", bunnyVideoId: null, url: null }, OWNER);
    expect(out).toEqual({ refs: [], hiddenCount: 0 });
    expect(prismaMock.lesson.findMany).not.toHaveBeenCalled();
  });
});
```

- [ ] **Step 2: Chạy test, thấy ĐỎ**

```bash
npx vitest run src/lib/media-usage.test.ts -t findUsage
```

Kỳ vọng: FAIL — test rò rỉ đỏ vì `findUsage` hiện trả **mảng** và **không lọc quyền** (bằng chứng
của bug #6), test ảnh đỏ vì chưa có nhánh nào.

- [ ] **Step 3: Cài đặt**

Thay `UsageRef` (dòng 11-18) và toàn bộ `findUsage` (dòng 172-200) trong `src/lib/media-usage.ts`:

```ts
export interface UsageRef {
  kind: "lesson" | "course" | "bank" | "avatar";
  lessonId?: string;
  lessonTitle?: string;
  courseId?: string;
  courseSlug?: string;
  /** Nhãn DỮ LIỆU: tên bài học / tên khoá học / đầu câu hỏi ngân hàng. */
  label: string;
  /**
   * Nhãn i18n cho ref KHÔNG mang dữ liệu người dùng (hiện chỉ avatar). Client ưu
   * tiên key này; `label` là bản dự phòng cho bề mặt server (thông báo cron).
   */
  labelKey?: string;
}

/** Người đang hỏi — quyết định được liệt kê những nơi nào. */
export interface UsageViewer {
  userId: string;
  isAdmin: boolean;
}

export interface UsageListing {
  /** Những nơi người hỏi ĐƯỢC PHÉP xem. */
  refs: UsageRef[];
  /**
   * Những nơi có tham chiếu nhưng người hỏi không được xem ⇒ UI nói "và n nơi
   * khác". Vẫn ĐẾM đủ (con số phục vụ an toàn khi xoá), chỉ giới hạn phần LIỆT KÊ.
   */
  hiddenCount: number;
}

type LessonShape = {
  id: string;
  title: string;
  module?: { course?: { id: string; slug: string } | null } | null;
};

const LESSON_SELECT = {
  id: true,
  title: true,
  module: { select: { course: { select: { id: true, slug: true } } } },
} as const;

/** Một nơi có thể liệt kê, kèm căn cứ để xét quyền xem. */
interface Candidate {
  /** Khoá dedup — hai dòng SQL cùng trỏ vào một bài học chỉ ra một ref. */
  key: string;
  ref: UsageRef;
  /** Quyền xem quyết định bởi khoá học này (bài học / ảnh bìa / ảnh nền). */
  courseId?: string | null;
  /** Quyền xem quyết định bởi chính người này (ngân hàng câu hỏi, ảnh đại diện). */
  userId?: string | null;
}

function lessonCandidate(l: LessonShape): Candidate {
  const courseId = l.module?.course?.id;
  return {
    key: `lesson:${l.id}`,
    courseId: courseId ?? null,
    ref: {
      kind: "lesson",
      lessonId: l.id,
      lessonTitle: l.title,
      courseId,
      courseSlug: l.module?.course?.slug,
      label: l.title,
    },
  };
}

/**
 * Lọc danh sách theo quyền XEM của người hỏi (bịt lỗ rò #6: `findUsage` cũ trả
 * tên bài học + slug khoá học cho bất kỳ ai xem được asset, mà ref chéo chủ sở
 * hữu là có thật — `course-backup-restore` copy `mediaUrl` nguyên văn).
 */
async function gateCandidates(candidates: Candidate[], viewer: UsageViewer): Promise<UsageListing> {
  const unique = new Map<string, Candidate>();
  for (const c of candidates) if (!unique.has(c.key)) unique.set(c.key, c);
  const list = [...unique.values()];

  if (viewer.isAdmin) return { refs: list.map((c) => c.ref), hiddenCount: 0 };

  const courseIds = [...new Set(list.map((c) => c.courseId).filter((v): v is string => !!v))];
  const visibleCourses = new Set<string>(
    courseIds.length
      ? (
          await prisma.course.findMany({
            where: {
              id: { in: courseIds },
              // Chủ khoá học HOẶC co-teacher ĐÃ NHẬN LỜI — đúng tập người được
              // xem nội dung khoá học đó ở /teach.
              OR: [
                { ownerId: viewer.userId },
                { teachers: { some: { userId: viewer.userId, status: "ACCEPTED" } } },
              ],
            },
            select: { id: true },
          })
        ).map((c) => c.id)
      : [],
  );

  const refs: UsageRef[] = [];
  let hiddenCount = 0;
  for (const c of list) {
    // Không có căn cứ nào (bài học mồ côi) ⇒ ẩn: chưa chứng minh được quyền thì
    // không nói ra.
    const visible = c.courseId
      ? visibleCourses.has(c.courseId)
      : c.userId
        ? c.userId === viewer.userId
        : false;
    if (visible) refs.push(c.ref);
    else hiddenCount += 1;
  }
  return { refs, hiddenCount };
}

/**
 * Những nơi cụ thể đang dùng một tài nguyên (khung chi tiết + câu 409 + báo lỗ khi
 * purge).
 *
 * VIDEO khớp theo `bunnyVideoId`; AUDIO/IMAGE khớp theo `url` trên mọi bề mặt liệt
 * kê được: bài học (`audioUrl`), bài học qua media câu hỏi (`quiz.lesson`), khoá
 * học (ảnh bìa / ảnh nền), ngân hàng câu hỏi, ảnh đại diện.
 *
 * `DiscussionMessage.imageUrl` cố ý CHỈ ĐẾM, không liệt kê cho ai: nó là nội dung
 * của người khác và giáo viên không có bề mặt nào để sửa nó — nó chỉ cộng vào
 * `hiddenCount` để con số hiện ra không nhỏ hơn sự thật.
 */
export async function findUsage(asset: UsageAsset, viewer: UsageViewer): Promise<UsageListing> {
  if (asset.kind === "VIDEO") {
    if (!asset.bunnyVideoId) return { refs: [], hiddenCount: 0 };
    const lessons = (await prisma.lesson.findMany({
      where: { bunnyVideoId: asset.bunnyVideoId },
      select: LESSON_SELECT,
    })) as LessonShape[];
    return gateCandidates(lessons.map(lessonCandidate), viewer);
  }

  const url = asset.url;
  if (!url) return { refs: [], hiddenCount: 0 };

  const [
    lessons,
    questions,
    questionOptions,
    bankQuestions,
    bankOptions,
    courses,
    avatars,
    discussions,
  ] = await Promise.all([
    prisma.lesson.findMany({ where: { audioUrl: url }, select: LESSON_SELECT }),
    prisma.question.findMany({
      where: { mediaUrl: url },
      select: { id: true, quiz: { select: { lesson: { select: LESSON_SELECT } } } },
    }),
    prisma.questionOption.findMany({
      where: { mediaUrl: url },
      select: {
        id: true,
        question: { select: { quiz: { select: { lesson: { select: LESSON_SELECT } } } } },
      },
    }),
    prisma.bankQuestion.findMany({
      where: { mediaUrl: url },
      select: { id: true, prompt: true, ownerId: true },
    }),
    prisma.bankQuestionOption.findMany({
      where: { mediaUrl: url },
      select: { bankQuestion: { select: { id: true, prompt: true, ownerId: true } } },
    }),
    prisma.course.findMany({
      where: { OR: [{ coverImage: url }, { bgImage: url }] },
      select: { id: true, slug: true, title: true },
    }),
    prisma.user.findMany({ where: { image: url }, select: { id: true } }),
    prisma.discussionMessage.count({ where: { imageUrl: url } }),
  ]);

  const candidates: Candidate[] = [];
  for (const l of lessons as LessonShape[]) candidates.push(lessonCandidate(l));
  for (const q of questions as Array<{ quiz?: { lesson?: LessonShape | null } | null }>) {
    if (q.quiz?.lesson) candidates.push(lessonCandidate(q.quiz.lesson));
  }
  for (const qo of questionOptions as Array<{
    question?: { quiz?: { lesson?: LessonShape | null } | null } | null;
  }>) {
    if (qo.question?.quiz?.lesson) candidates.push(lessonCandidate(qo.question.quiz.lesson));
  }
  const bankRows = [
    ...(bankQuestions as Array<{ id: string; prompt: string; ownerId: string }>),
    ...(
      bankOptions as Array<{
        bankQuestion?: { id: string; prompt: string; ownerId: string } | null;
      }>
    )
      .map((o) => o.bankQuestion)
      .filter((b): b is { id: string; prompt: string; ownerId: string } => !!b),
  ];
  for (const b of bankRows) {
    candidates.push({
      key: `bank:${b.id}`,
      userId: b.ownerId,
      // Cắt prompt: nhãn nằm trong một dòng danh sách, không phải một đoạn văn.
      ref: { kind: "bank", label: b.prompt.slice(0, 80) },
    });
  }
  for (const c of courses as Array<{ id: string; slug: string; title: string }>) {
    candidates.push({
      key: `course:${c.id}`,
      courseId: c.id,
      ref: { kind: "course", courseId: c.id, courseSlug: c.slug, label: c.title },
    });
  }
  for (const u of avatars as Array<{ id: string }>) {
    candidates.push({
      key: `avatar:${u.id}`,
      userId: u.id,
      // `label` là bản dự phòng tiếng Việt cho thông báo cron (server không biết
      // locale của người nhận); client hiển thị theo `labelKey`.
      ref: { kind: "avatar", label: "Ảnh đại diện", labelKey: "teach.media.usageAvatar" },
    });
  }

  const gated = await gateCandidates(candidates, viewer);
  return { refs: gated.refs, hiddenCount: gated.hiddenCount + (discussions as number) };
}
```

- [ ] **Step 4: Chạy test, thấy XANH**

```bash
npx vitest run src/lib/media-usage.test.ts
```

Kỳ vọng: PASS toàn bộ file.

- [ ] **Step 5: Commit**

```bash
npx prettier --write src/lib/media-usage.ts src/lib/media-usage.test.ts
git add src/lib/media-usage.ts src/lib/media-usage.test.ts
git commit -F <file-message>   # "fix(media): findUsage liet ke da be mat, chi lo noi duoc phep xem"
```

---

## Task 3: `purgeAsset` + cron `media-purge` theo shape mới

**Files:**

- Modify: `src/lib/media-trash.ts:71-88`
- Modify: `src/app/api/cron/media-purge/route.ts:101-145`
- Test: `src/lib/media-trash.test.ts`, `src/app/api/cron/media-purge/route.test.ts`

**Interfaces:**

- Consumes: `findUsage(asset, viewer)` → `UsageListing` (Task 2).
- Produces: `purgeAsset(asset: PurgeTarget, viewer: UsageViewer): Promise<UsageListing>`.

- [ ] **Step 1: Viết test đỏ**

Trong `src/lib/media-trash.test.ts` (mock `@/lib/media-usage`), thêm:

```ts
it("purgeAsset chuyển tiếp viewer và tính ref TRƯỚC khi xoá row", async () => {
  mockedFindUsage.mockResolvedValue({ refs: [{ kind: "lesson", label: "L1" }], hiddenCount: 2 });
  const out = await purgeAsset(
    { id: "m1", kind: "AUDIO", bunnyVideoId: null, url: "u", providerKey: "k" },
    { userId: "u1", isAdmin: false },
  );
  expect(mockedFindUsage).toHaveBeenCalledWith(expect.objectContaining({ id: "m1" }), {
    userId: "u1",
    isAdmin: false,
  });
  expect(out).toEqual({ refs: [{ kind: "lesson", label: "L1" }], hiddenCount: 2 });
});
```

Trong `src/app/api/cron/media-purge/route.test.ts`:

```ts
it("báo lỗ kể cả khi MỌI nơi đang dùng đều bị ẩn khỏi owner", async () => {
  // Ref chéo chủ sở hữu: owner không xem được nơi nào, nhưng nội dung VẪN vừa hổng
  // ⇒ im lặng là mất dấu vết cuối cùng.
  mockedPurgeAsset.mockResolvedValue({ refs: [], hiddenCount: 2 });
  // …dựng 1 row tới hạn purge như các test sẵn có…
  const res = await GET(makeReq());
  expect((await res.json()).data.reported).toBe(1);
  expect(mockedNotify).toHaveBeenCalledWith(
    expect.objectContaining({ body: expect.stringContaining("2 nơi khác") }),
  );
});
```

- [ ] **Step 2: Chạy test, thấy ĐỎ**

```bash
npx vitest run src/lib/media-trash.test.ts src/app/api/cron/media-purge/route.test.ts
```

Kỳ vọng: FAIL — `purgeAsset` chưa nhận `viewer`; `reported` là 0 khi `refs` rỗng.

- [ ] **Step 3: Cài đặt**

`src/lib/media-trash.ts` — sửa import + `purgeAsset`:

```ts
import { findUsage, type UsageListing, type UsageViewer } from "@/lib/media-usage";

/**
 * Xoá vĩnh viễn. Trả về những nơi CÒN LẠI đang dùng để nơi gọi báo lỗ cho owner.
 *
 * Thứ tự bắt buộc: **tính ref TRƯỚC khi xoá row**. Sau khi row biến mất thì không
 * còn cách nào dựng lại danh sách, và thông báo báo-lỗ sẽ luôn rỗng — một tính
 * năng an toàn xanh vỏ.
 *
 * `viewer` quyết định phần LIỆT KÊ (spec §6); phần bị ẩn vẫn được đếm trong
 * `hiddenCount` nên nơi gọi không bao giờ báo ít hơn sự thật.
 */
export async function purgeAsset(asset: PurgeTarget, viewer: UsageViewer): Promise<UsageListing> {
  const usage = await findUsage(
    { id: asset.id, kind: asset.kind, bunnyVideoId: asset.bunnyVideoId, url: asset.url },
    viewer,
  );
  await prisma.mediaAsset.delete({ where: { id: asset.id } });
  await deleteProviderBits(asset);
  return usage;
}
```

`src/app/api/cron/media-purge/route.ts` — sửa vòng lặp purge:

```ts
let purged = 0;
let reported = 0;
for (const a of toPurge) {
  let refs: UsageRef[];
  let hiddenCount: number;
  try {
    // Người nhận thông báo là OWNER ⇒ chỉ nêu tên những nơi họ xem được; phần
    // còn lại (khoá học của người khác sau restore, tin nhắn thảo luận) gộp
    // thành "và n nơi khác".
    ({ refs, hiddenCount } = await purgeAsset(
      {
        id: a.id,
        kind: a.kind,
        bunnyVideoId: a.bunnyVideoId,
        url: a.url,
        providerKey: a.providerKey,
      },
      { userId: a.ownerId as string, isAdmin: false },
    ));
  } catch (err) {
    console.error("[media-purge] purge failed for", a.id, err);
    continue;
  }
  purged += 1;

  // ── 3. Báo lỗ ──
  // Điều kiện tính CẢ nơi bị ẩn: nội dung vẫn vừa mất một mảnh dù owner không
  // xem được nơi đó — im lặng là xoá nốt dấu vết cuối cùng.
  if ((refs.length || hiddenCount) && a.ownerId) {
    reported += 1;
    const names = refs.map((r) => r.label).slice(0, NAMES_IN_BODY);
    if (hiddenCount) names.push(`${hiddenCount} nơi khác`);
    const where = names.join(", ");
    // …phần createTransactionalNotification giữ nguyên…
  }
}
```

- [ ] **Step 4: Chạy test, thấy XANH**

```bash
npx vitest run src/lib/media-trash.test.ts src/app/api/cron/media-purge/route.test.ts
```

Sửa các test cũ trong hai file này còn dùng shape `{ refs }` / `purgeAsset(x)` một tham số.

- [ ] **Step 5: Commit**

```bash
npx prettier --write src/lib/media-trash.ts src/app/api/cron/media-purge/route.ts src/lib/media-trash.test.ts src/app/api/cron/media-purge/route.test.ts
git add -A src/lib/media-trash.ts src/app/api/cron/media-purge src/lib/media-trash.test.ts
git commit -F <file-message>   # "fix(media): cron bao lo tinh ca noi bi an khoi owner"
```

---

## Task 4: `GET /api/media/assets` trả `usedCount` là số cho mọi loại + `usageComplete`

**Files:**

- Modify: `src/app/api/media/assets/route.ts:109-113` (comment `unusedOnly`), `:158-176` (payload)
- Test: `src/app/api/media/assets/route.test.ts:86,243-270`

**Interfaces:**

- Consumes: `countUsage` → `Map<string, UsageCount>` (Task 1).
- Produces: mỗi phần tử `assets[]` mang `usedCount: number` (không còn `null`) và
  `usageComplete: boolean`.

- [ ] **Step 1: Viết test đỏ**

Trong `src/app/api/media/assets/route.test.ts`, sửa mock `countUsage` sang shape mới và thay
assert dòng 270:

```ts
it("trả số thật cho ảnh kèm cờ usageComplete=false (thân bài chưa index)", async () => {
  // …dựng rows như test "derives url/thumbnail/usedCount…" sẵn có…
  mockedCountUsage.mockResolvedValue(
    new Map([
      ["a1", { count: 3, complete: true }],
      ["a3", { count: 2, complete: false }],
    ]),
  );
  const res = await GET(makeReq());
  const { assets } = (await res.json()).data;
  const img = assets.find((a: { id: string }) => a.id === "a3");
  // Trước pha B chỗ này là `usedCount: null` ⇒ UI luôn nói "Không xác định".
  expect(img).toMatchObject({ usedCount: 2, usageComplete: false });
  expect(assets.find((a: { id: string }) => a.id === "a1")).toMatchObject({
    usedCount: 3,
    usageComplete: true,
  });
});
```

- [ ] **Step 2: Chạy test, thấy ĐỎ**

```bash
npx vitest run src/app/api/media/assets/route.test.ts
```

Kỳ vọng: FAIL — `usedCount` là `null` cho IMAGE, `usageComplete` là `undefined`.

- [ ] **Step 3: Cài đặt**

Trong `src/app/api/media/assets/route.ts`, thay khối map (dòng 162-176):

```ts
const assets = rows.map((r) => {
  /* v8 ignore next -- countUsage đặt entry cho MỌI asset truyền vào; nhánh
         fallback chỉ tồn tại để không phải dùng non-null assertion. */
  const u = usage.get(r.id) ?? { count: 0, complete: r.kind !== "IMAGE" };
  return {
    ...r,
    // A Bunny video stores no url (derived from the id at request time, spec §4).
    url: r.kind === "VIDEO" && r.bunnyVideoId ? bunnyHlsUrl(r.bunnyVideoId) : r.url,
    updatedAt: r.updatedAt.toISOString(),
    createdAt: r.createdAt.toISOString(),
    thumbnailUrl: r.kind === "VIDEO" && r.bunnyVideoId ? bunnySignedThumbUrl(r.bunnyVideoId) : null,
    // Hai trường ĐI CÙNG NHAU (bất biến #5): số đếm được, và đã soi hết chưa.
    // Ảnh ở pha B luôn `complete: false` — thân bài học là block JSON trên R2.
    usedCount: u.count,
    usageComplete: u.complete,
    daysLeft: r.deletedAt ? daysLeftBeforePurge(r.deletedAt) : null,
  };
});
```

Và sửa comment `unusedOnly` (dòng 109-111) thành:

```ts
// IMAGE cố ý không có nhánh, KỂ CẢ SAU PHA B: pha B đếm được ảnh từ 8 cột
// SQL, nhưng thân bài học (block JSON trên R2) thì chưa — nên "chưa dùng"
// cho ảnh vẫn là lời nói dối cho tới khi pha C có index + cầu chì
// `bodyIndexedAt`. `?kind=IMAGE&unusedOnly=1` ⇒ 0 dòng, nói bằng
// `{ in: [] }` cho thẳng thắn thay vì `OR: []`.
```

- [ ] **Step 4: Chạy test, thấy XANH**

```bash
npx vitest run src/app/api/media/assets/route.test.ts
```

- [ ] **Step 5: Commit**

```bash
npx prettier --write src/app/api/media/assets/route.ts src/app/api/media/assets/route.test.ts
git add src/app/api/media/assets/route.ts src/app/api/media/assets/route.test.ts
git commit -F <file-message>   # "feat(media): danh sach tra so luot dung that cho anh"
```

---

## Task 5: `assets/[id]` — 409 chặn ảnh đang dùng + `usageHidden`

**Files:**

- Modify: `src/app/api/media/assets/[id]/route.ts:54-86` (GET), `:129-218` (DELETE)
- Test: `src/app/api/media/assets/[id]/route.test.ts`

**Interfaces:**

- Consumes: `countUsage` → `Map<string, UsageCount>`; `findUsage(asset, viewer)` → `UsageListing`;
  `purgeAsset(asset, viewer)` → `UsageListing`.
- Produces: GET trả `{ asset, usage: UsageRef[], usageHidden: number }`; DELETE 409 trả
  `{ usedCount, usage, usageHidden }`.

- [ ] **Step 1: Viết test đỏ (đủ 4 vai)**

Trong `src/app/api/media/assets/[id]/route.test.ts`, sửa mock module:

```ts
vi.mock("@/lib/media-usage", () => ({
  countUsage: vi.fn(),
  findUsage: vi.fn().mockResolvedValue({ refs: [], hiddenCount: 0 }),
}));
```

và trong `beforeEach`: `mockedFind.mockResolvedValue({ refs: [], hiddenCount: 0 });`
`mockedPurgeAsset.mockResolvedValue({ refs: [], hiddenCount: 0 } as never);`

Thêm:

```ts
describe("DELETE — chặn ảnh đang dùng (pha B)", () => {
  const IMAGE = {
    id: "m1",
    ownerId: "u1",
    kind: "IMAGE",
    bunnyVideoId: null,
    url: "i.png",
    providerKey: "pk",
    name: "Ảnh bìa",
    deletedAt: null,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  it("owner: ảnh đang làm ảnh bìa KHÔNG vào được thùng rác (409 IN_USE)", async () => {
    prismaMock.mediaAsset.findUnique.mockResolvedValue(IMAGE);
    mockedCount.mockResolvedValue(new Map([["m1", { count: 1, complete: false }]]));
    mockedFind.mockResolvedValue({
      refs: [{ kind: "course", courseId: "c1", label: "Khoá 1" }],
      hiddenCount: 3,
    });
    const res = await DELETE(makeReq(), params);
    const json = await res.json();
    expect(res.status).toBe(409);
    expect(json.error).toBe("IN_USE");
    expect(json.usedCount).toBe(1);
    expect(json.usageHidden).toBe(3);
    expect(prismaMock.mediaAsset.update).not.toHaveBeenCalled();
  });

  it("owner: ảnh KHÔNG nơi nào dùng vẫn vào được thùng rác", async () => {
    prismaMock.mediaAsset.findUnique.mockResolvedValue(IMAGE);
    mockedCount.mockResolvedValue(new Map([["m1", { count: 0, complete: false }]]));
    const res = await DELETE(makeReq(), params);
    expect(res.status).toBe(200);
    expect(prismaMock.mediaAsset.update).toHaveBeenCalled();
  });

  it("admin: ?force=1 vượt đúng cái 409 đó và ghi audit", async () => {
    mockedAuth.mockResolvedValue({ id: "adm", role: "admin", email: "a@x.com" } as never);
    prismaMock.mediaAsset.findUnique.mockResolvedValue(IMAGE);
    mockedCount.mockResolvedValue(new Map([["m1", { count: 1, complete: false }]]));
    const res = await DELETE(makeReq(undefined, "http://x/api/media/assets/m1?force=1"), params);
    expect(res.status).toBe(200);
    expect(logAdminAction).toHaveBeenCalledWith(
      expect.objectContaining({ action: "media_asset.trash" }),
    );
  });

  it("teacher khác owner ⇒ 404, student ⇒ 403 (không lộ tồn tại)", async () => {
    prismaMock.mediaAsset.findUnique.mockResolvedValue({ ...IMAGE, ownerId: "other" });
    expect((await DELETE(makeReq(), params)).status).toBe(404);
    mockedAuth.mockResolvedValue({ id: "s1", role: "student", email: "s@x.com" } as never);
    expect((await DELETE(makeReq(), params)).status).toBe(403);
  });

  it("findUsage nhận đúng viewer của người gọi (không phải viewer hệ thống)", async () => {
    prismaMock.mediaAsset.findUnique.mockResolvedValue(IMAGE);
    await GET(makeReq(), params);
    expect(mockedFind).toHaveBeenCalledWith(expect.objectContaining({ id: "m1" }), {
      userId: "u1",
      isAdmin: false,
    });
  });
});
```

- [ ] **Step 2: Chạy test, thấy ĐỎ**

```bash
npx vitest run "src/app/api/media/assets/[id]/route.test.ts"
```

Kỳ vọng: FAIL — hiện DELETE trả 200 cho ảnh đang dùng (đúng khoảng hở của pha A), `usageHidden`
`undefined`, `findUsage` được gọi với 1 tham số.

- [ ] **Step 3: Cài đặt**

Trong `src/app/api/media/assets/[id]/route.ts`:

1. Ngay sau mỗi `requireAuth` + kiểm quyền, dựng viewer:

```ts
const viewer = { userId: user.id, isAdmin: user.role === "admin" };
```

2. GET (dòng 68-82):

```ts
    const { refs, hiddenCount } = await findUsage(
      { id: asset.id, kind: asset.kind, bunnyVideoId: asset.bunnyVideoId, url: asset.url },
      viewer,
    );

    return jsonOk({
      asset: { ...asset, createdAt: …, updatedAt: … },
      usage: refs,
      // Nơi có tham chiếu nhưng người hỏi không được xem (spec §6) — vẫn đếm đủ,
      // chỉ giới hạn phần liệt kê.
      usageHidden: hiddenCount,
    });
```

3. DELETE — nhánh `permanent` (dòng 156-177): `const { refs } = await purgeAsset({…}, viewer);`
   (phần audit giữ nguyên).

4. DELETE — nhánh bỏ vào thùng rác (dòng 179-194): thay comment + đọc shape mới:

```ts
// Lượt dùng tính live (spec §3/§6). Từ PHA B nhánh này chạm CẢ ẢNH: chốt 409
// ở bước bỏ vào thùng rác chính là thứ THAY CHO việc ẩn ảnh bìa / ảnh nền /
// media câu hỏi — một ảnh đang làm cover thì không vào được thùng rác, nên
// không cần đụng 28 chỗ đọc `coverImage` (spec §5.4).
const usage = await countUsage([
  { id: asset.id, kind: asset.kind, bunnyVideoId: asset.bunnyVideoId, url: asset.url },
]);
const usedCount = usage.get(asset.id)?.count ?? 0;

if (usedCount > 0 && !forced) {
  const { refs, hiddenCount } = await findUsage(
    { id: asset.id, kind: asset.kind, bunnyVideoId: asset.bunnyVideoId, url: asset.url },
    viewer,
  );
  return jsonError(409, "IN_USE", { usedCount, usage: refs, usageHidden: hiddenCount });
}
```

- [ ] **Step 4: Chạy test, thấy XANH**

```bash
npx vitest run "src/app/api/media/assets/[id]/route.test.ts"
```

- [ ] **Step 5: Commit**

```bash
npx prettier --write "src/app/api/media/assets/[id]/route.ts" "src/app/api/media/assets/[id]/route.test.ts"
git add "src/app/api/media/assets/[id]"
git commit -F <file-message>   # "feat(media): anh dang dung khong vao duoc thung rac (409)"
```

---

## Task 6: `MediaManager` — 3 chỗ `usedCount ?? 0`, chip "Ít nhất n nơi", danh sách ref đa bề mặt

**Files:**

- Modify: `src/app/teach/multimedia/MediaManager.tsx` — `UsageRef` (`:45-51`), `AssetRow`
  (`:74`), state usage (`:145`, `:248`), bulk (`:289`), `doDelete` (`:368,378`), cờ
  (`:505-514`), `usageChip` (`:520-525`), danh sách ref trong drawer (`:950-975`), copy dialog
  (`:1015-1016`)
- Modify: `src/i18n/messages/vi.ts`, `src/i18n/messages/en.ts`
- Test: `src/app/teach/multimedia/MediaManager.test.tsx`,
  `src/app/teach/multimedia/MediaManager.branches.test.tsx`

**Interfaces:**

- Consumes: payload `{ usedCount: number, usageComplete: boolean }` (Task 4);
  `{ usage: UsageRef[], usageHidden: number }` (Task 5).

**Cảnh báo trước khi sửa (bẫy đã gặp ở D-350):** `grep` các chuỗi i18n sắp đổi trong test **trước**
khi đổi, nếu không suite sẽ đỏ ở chỗ không đụng tới:

```bash
grep -rn "Chưa được dùng trong bài học nào\|usedByEmpty\|inUseUnknown\|inUseCount" src/ --include=*.test.tsx
```

- [ ] **Step 1: Thêm key i18n (vi + en)**

`src/i18n/messages/vi.ts`, trong block `teach.media` (cạnh `inUseCount`, dòng ~1673):

```ts
      inUseAtLeast: "Ít nhất {count} nơi",
      usageAvatar: "Ảnh đại diện",
      usageBank: "Ngân hàng câu hỏi",
      usageOthers: "và {count} nơi khác bạn không xem được",
```

và sửa `usedByEmpty` (dòng ~1688) từ `"Chưa được dùng trong bài học nào."` thành
`"Chưa được dùng ở đâu."` (ref giờ có cả khoá học / ngân hàng câu hỏi / ảnh đại diện).

`src/i18n/messages/en.ts`, cùng vị trí:

```ts
      inUseAtLeast: "At least {count} place(s)",
      usageAvatar: "Profile picture",
      usageBank: "Question bank",
      usageOthers: "and {count} other place(s) you can't view",
```

và `usedByEmpty: "Not used anywhere yet."`.

- [ ] **Step 2: Viết test đỏ**

Trong `src/app/teach/multimedia/MediaManager.test.tsx` (hoặc `.branches.test.tsx` cho nhánh admin):

```ts
it("ảnh có 2 nơi dùng nhưng chưa soi hết ⇒ chip 'Ít nhất 2 nơi', KHÔNG rơi về 'Không xác định'", async () => {
  mockFetchList([{ ...IMAGE, usedCount: 2, usageComplete: false }]);
  render(<MediaManager />);
  expect(await screen.findByText("Ít nhất 2 nơi")).toBeInTheDocument();
});

it("ảnh 0 nơi + chưa soi hết ⇒ 'Không xác định' (bất biến #5)", async () => {
  mockFetchList([{ ...IMAGE, usedCount: 0, usageComplete: false }]);
  render(<MediaManager />);
  expect(await screen.findByText("Không xác định")).toBeInTheDocument();
});

it("video 0 nơi + đã soi hết ⇒ 'Chưa dùng'", async () => {
  mockFetchList([{ ...VIDEO, usedCount: 0, usageComplete: true }]);
  render(<MediaManager />);
  expect(await screen.findByText("Chưa dùng")).toBeInTheDocument();
});

it("giáo viên KHÔNG xoá được ảnh đang dùng — nút bị chặn kèm số nơi", async () => {
  // Trước pha B ảnh luôn `usedCount: null` nên nút này luôn mở ⇒ đúng khoảng hở.
  mockFetchDetail({ ...IMAGE, usedCount: 1, usageComplete: false });
  // …mở drawer…
  expect(await screen.findByText(/Không thể xoá/)).toBeInTheDocument();
});

it("xoá hàng loạt BỎ QUA ảnh đang dùng với giáo viên", async () => {
  // rows: 1 ảnh usedCount=1, 1 ảnh usedCount=0 ⇒ chỉ gọi DELETE một lần.
});

it("admin xoá hàng loạt ảnh đang dùng ⇒ tự gửi force=1", async () => {
  // fetch được gọi với "?force=1" cho dòng usedCount>0.
});

it("danh sách nơi dùng hiện đủ khoá học / ngân hàng / ảnh đại diện + 'n nơi khác'", async () => {
  mockFetchDetailUsage({
    usage: [
      { kind: "course", courseId: "c1", label: "Khoá 1" },
      { kind: "bank", label: "Câu hỏi X" },
      { kind: "avatar", label: "Ảnh đại diện", labelKey: "teach.media.usageAvatar" },
    ],
    usageHidden: 2,
  });
  // …mở drawer…
  expect(await screen.findByRole("link", { name: "Khoá 1" })).toHaveAttribute(
    "href",
    "/teach/courses/c1",
  );
  expect(screen.getByText("và 2 nơi khác bạn không xem được")).toBeInTheDocument();
});

it("báo 'nếu ảnh đang dùng…' theo usageComplete, không theo kind", async () => {
  // asset AUDIO với usageComplete=false ⇒ vẫn hiện câu cảnh báo; IMAGE với
  // usageComplete=true (giả định pha C) ⇒ dùng câu thường.
});
```

Cập nhật `MediaManager.branches.test.tsx:383-420` (`describe` "unknown usage (usedCount null)"):
đổi tên và fixture sang `{ usedCount: 0, usageComplete: false }` — `usedCount: null` không còn tồn
tại trong payload; assert cũ "isAdmin true nhưng không force" vẫn đúng vì `usedCount === 0`.
Thêm `usageComplete: true` vào fixture chung ở `:65` và `MediaManager.test.tsx:49,64`.

- [ ] **Step 3: Chạy test, thấy ĐỎ**

```bash
npx vitest run src/app/teach/multimedia
```

- [ ] **Step 4: Cài đặt**

```tsx
// :45 — union đồng bộ với UsageRef của server (media-usage.ts)
interface UsageRef {
  kind: "lesson" | "course" | "bank" | "avatar";
  lessonId?: string;
  lessonTitle?: string;
  courseId?: string;
  courseSlug?: string;
  label: string;
  labelKey?: string;
}

// :74 — hai trường ĐI CÙNG NHAU (bất biến #5). `usedCount` không còn nullable:
// pha B trả số cho MỌI loại; cái chưa chắc chắn nằm ở `usageComplete`.
usedCount: number;
usageComplete: boolean;
```

```tsx
// :145 — thêm state
const [usageHidden, setUsageHidden] = useState(0);
// :248 — cạnh setUsage(...)
setUsageHidden((json.data.usageHidden as number) ?? 0);
```

```tsx
// :289 — bulk: `?? 0` giờ CHỈ còn nghĩa "không tìm thấy dòng", không còn nghĩa
// "ảnh nên bỏ qua kiểm tra". Hệ quả cố ý: ảnh đang dùng bị giáo viên skip / admin force.
const used = row?.usedCount ?? 0;

// :368
const forced = !permanent && isAdmin && selected.usedCount > 0;

// :378 — theo CỜ chứ không theo kind: pha C sẽ lật cờ này cho ảnh mà không phải
// sửa lại chỗ này.
else if (!selected.usageComplete) snackbar.success(t("teach.media.trashedUnknownUsage"));

// :505
const selectedInUse = !!selected && selected.usedCount > 0;
// :506 — `selectedIsImage` KHÔNG còn dùng ⇒ xoá hẳn (copy cảnh báo giờ theo usageComplete)
// :514
const displayedUsedCount = selected?.usedCount ?? 0;
```

```tsx
// :520 — nhãn theo bất biến #5
const usageChip = (r: AssetRow) => {
  if (r.usedCount === 0)
    return (
      <ModernChip
        tone="neutral"
        label={t(r.usageComplete ? "teach.media.notUsed" : "teach.media.inUseUnknown")}
      />
    );
  return (
    <ModernChip
      tone="info"
      label={t(r.usageComplete ? "teach.media.inUseCount" : "teach.media.inUseAtLeast", {
        count: r.usedCount,
      })}
    />
  );
};
```

```tsx
// :950 — danh sách nơi dùng, đa bề mặt + dòng "n nơi khác"
const usageHref = (u: UsageRef) =>
  u.kind === "lesson" && u.lessonId
    ? `/teach/lessons/${u.lessonId}`
    : u.kind === "course" && u.courseId
      ? `/teach/courses/${u.courseId}`
      : u.kind === "bank"
        ? "/teach/questions"
        : null;

<DrawerSection title={t("teach.media.usedByTitle")}>
  {usage === null ? null : usage.length === 0 && usageHidden === 0 ? (
    <Typography variant="body2" color="text.secondary">
      {t("teach.media.usedByEmpty")}
    </Typography>
  ) : (
    <Stack spacing={0.75}>
      {usage.map((u, i) => {
        // `labelKey` cho ref không mang dữ liệu người dùng (ảnh đại diện) — server
        // không biết locale nên gửi key, không gửi câu.
        const text = u.labelKey ? t(u.labelKey) : u.label;
        const href = usageHref(u);
        return href ? (
          <MuiLink key={`${u.kind}-${i}`} component={NextLink} href={href} variant="body2">
            {text}
          </MuiLink>
        ) : (
          <Typography key={`${u.kind}-${i}`} variant="body2">
            {text}
          </Typography>
        );
      })}
      {usageHidden > 0 ? (
        <Typography variant="body2" color="text.secondary">
          {t("teach.media.usageOthers", { count: usageHidden })}
        </Typography>
      ) : null}
    </Stack>
  )}
</DrawerSection>;
```

```tsx
// :1015 — copy dialog theo CỜ, không theo kind
: !selected?.usageComplete
  ? t("teach.media.trashImageUnknown")
```

Nhớ reset `setUsageHidden(0)` trong `closeDrawer()` cạnh `setUsage(null)`.

- [ ] **Step 5: Chạy test, thấy XANH**

```bash
npx vitest run src/app/teach/multimedia src/components/Media
```

- [ ] **Step 6: Commit**

```bash
npx prettier --write src/app/teach/multimedia/MediaManager.tsx src/app/teach/multimedia/*.test.tsx src/i18n/messages/vi.ts src/i18n/messages/en.ts
git add src/app/teach/multimedia src/i18n/messages/vi.ts src/i18n/messages/en.ts
git commit -F <file-message>   # "feat(media): chip 'it nhat n noi', danh sach noi dung da be mat"
```

---

## Task 7: Ghi rõ vì sao `unusedOnly` cho ảnh VẪN 0 dòng + chốt bằng test

**Files:**

- Modify: `src/components/Media/MediaLibraryPicker.tsx:67-72` (comment)
- Test: `src/components/Media/MediaLibraryPicker.test.tsx:269-270` (comment),
  `src/app/api/media/assets/route.test.ts` (thêm 1 test chốt)

**Vì sao có task này:** sau pha B, lý do cũ ("`usedCount` của IMAGE là `null`") **không còn đúng** —
ảnh đã có số. Nếu để nguyên, phiên sau đọc comment sai rồi bật bộ lọc lên và trả về một danh sách
**sai** (ảnh đang nhúng trong thân bài sẽ hiện là "chưa dùng"). Đây là cái bẫy đắt nhất còn lại của
pha B.

- [ ] **Step 1: Viết test chốt**

`src/app/api/media/assets/route.test.ts`:

```ts
it("unusedOnly + kind=IMAGE vẫn trả 0 dòng SAU pha B (chưa có index thân bài)", async () => {
  // Bộ lọc này chỉ được bật ở pha C, khi có `MediaBodyRef` + cầu chì
  // `Lesson.bodyIndexedAt`. Bật sớm = nói dối "chưa dùng" rồi purge mất ảnh.
  const res = await GET(makeReq("http://x/api/media/assets?kind=IMAGE&unusedOnly=1"));
  expect(res.status).toBe(200);
  expect(prismaMock.mediaAsset.findMany).toHaveBeenCalledWith(
    expect.objectContaining({
      where: expect.objectContaining({ AND: [{ kind: { in: [] } }] }),
    }),
  );
});
```

- [ ] **Step 2: Chạy test**

```bash
npx vitest run src/app/api/media/assets/route.test.ts -t unusedOnly
```

Kỳ vọng: PASS ngay (hành vi đã đúng) — test này là **chốt hồi quy**, không phải test đỏ-trước.
Nếu nó ĐỎ thì hành vi đã lệch khỏi spec, dừng lại và soi.

- [ ] **Step 3: Sửa comment ở picker**

`src/components/Media/MediaLibraryPicker.tsx:67-72`:

```tsx
// "Chưa dùng" CỐ Ý vắng mặt ở picker ảnh. Từ pha B (spec 2026-08-08 §6) ảnh ĐÃ
// có số lượt dùng thật từ 8 cột SQL, nhưng bộ lọc `unusedOnly` cho ảnh vẫn trả
// 0 dòng ở API: thân bài học là block JSON trên R2, chưa có index (pha C) nên
// "chưa dùng" cho ảnh vẫn là lời nói dối. Bật nhóm này trong danh sách toàn
// ảnh ⇒ luôn rỗng kèm câu "không có tệp nào khớp". Ở `MediaManager` thì khác:
// danh sách trộn ba loại nên loại ảnh ra khỏi kết quả là hành vi đã ghi nhận.
```

Và sửa comment tương ứng ở `MediaLibraryPicker.test.tsx:269-270` cho khớp.

- [ ] **Step 4: Chạy test**

```bash
npx vitest run src/components/Media/MediaLibraryPicker.test.tsx src/app/api/media/assets/route.test.ts
```

- [ ] **Step 5: Commit**

```bash
npx prettier --write src/components/Media/MediaLibraryPicker.tsx src/components/Media/MediaLibraryPicker.test.tsx src/app/api/media/assets/route.test.ts
git add src/components/Media src/app/api/media/assets/route.test.ts
git commit -F <file-message>   # "docs(media): ghi ro vi sao loc 'chua dung' cho anh doi den pha C"
```

---

## Task 8: Chốt hạ — lint, build, full suite, Decision Log, spec

**Files:**

- Modify: `docs/changelogs.html` (append `D-352`)
- Modify: `docs/superpowers/specs/2026-08-08-media-trash-and-image-usage-design.md:4` (Status)

- [ ] **Step 1: Quét call-site còn sót**

```bash
grep -rn "findUsage\|countUsage\|purgeAsset" src/ --include=*.ts --include=*.tsx | grep -v "\.test\."
```

Mọi `findUsage`/`purgeAsset` phải có tham số viewer; mọi `countUsage(...)` phải đọc `.count`.
`npm run build` sẽ bắt phần còn lại (tham số bắt buộc), nhưng đọc bằng mắt trước rẻ hơn.

- [ ] **Step 2: Lint + build**

```bash
npm run lint
npm run build
```

Kỳ vọng: cả hai xanh. Nếu `tsc` đỏ ở route đã gỡ ⇒ xoá `.next` rồi build lại (CLAUDE.md).

- [ ] **Step 3: Full suite**

```bash
npm run test
```

Kỳ vọng: **0 đỏ**. Mốc so sánh: 645 file / 7209 test xanh (số test sẽ tăng vì pha B thêm test).
Bất kỳ đỏ nào cũng là của nhánh này — mốc đỏ = 0 đã được lập lại 2026-08-08.

- [ ] **Step 4: Coverage phần code mới**

```bash
npx vitest run --coverage src/lib/media-usage.ts src/app/api/media/assets
```

Kỳ vọng: ~70% branches trở lên trên phần vừa viết. **Không** hạ `coverage-baseline.json` hay floor.

- [ ] **Step 5: Decision Log**

`Edit` phần đuôi `];` của mảng `DECISIONS[]` trong `docs/changelogs.html` — **không đọc cả file**:

```js
,{ "id":"D-352", "date":"2026-08-08", "decision":"**Ảnh đếm được lượt dùng từ 8 cột SQL, và ảnh đang dùng không vào được thùng rác (pha B).** `countUsage` mở nhánh IMAGE quét `Course.coverImage`/`bgImage`, `Question.mediaUrl`, `QuestionOption.mediaUrl`, `BankQuestion.mediaUrl`, `BankQuestionOption.mediaUrl`, `User.image`, `DiscussionMessage.imageUrl`, và trả **hai** trường `{count, complete}` — `complete:false` cho mọi ảnh cho tới pha C. Chốt 409 `IN_USE` tự áp ở bước **bỏ vào thùng rác**, đóng khoảng hở của pha A (ảnh bìa/nền bị bỏ vào rác mà vẫn hiển thị). `findUsage` nhận `viewer` **bắt buộc**: chỉ liệt kê nơi người hỏi được phép xem, phần còn lại gộp `hiddenCount` ⇒ *và n nơi khác* — bịt rò rỉ tên bài học/slug khoá học của người khác qua ref chéo chủ sở hữu sau restore.",
   "notes":"Nhãn theo bất biến #5: `complete && 0` ⇒ Chưa dùng; `!complete && n>0` ⇒ **Ít nhất n nơi**; `!complete && 0` ⇒ Không xác định — nên trước pha C không ảnh nào nói *Chưa dùng*. Cố ý KHÔNG làm: `Question.data.classification.cards[].mediaUrl` (JSONB, pha C); `unusedOnly` cho ảnh vẫn trả 0 dòng (bật sớm = nói dối rồi purge mất ảnh) — đã chốt bằng test hồi quy. `DiscussionMessage` chỉ ĐẾM, không liệt kê cho ai kể cả admin: nội dung của người khác, giáo viên không có bề mặt sửa. Cron báo lỗ giờ tính cả nơi bị ẩn khỏi owner, nếu không một purge chéo chủ sở hữu sẽ im lặng.",
   "tags":["Media","Security","Testing"] }
```

- [ ] **Step 6: Cập nhật Status của spec**

`docs/superpowers/specs/2026-08-08-media-trash-and-image-usage-design.md:4`:

```md
**Status:** pha A + B thi hành xong (D-351, D-352); pha C chưa làm
```

- [ ] **Step 7: Commit**

```bash
npx prettier --write docs/superpowers/specs/2026-08-08-media-trash-and-image-usage-design.md
git add docs/changelogs.html docs/superpowers/specs/2026-08-08-media-trash-and-image-usage-design.md
git commit -F <file-message>   # "docs: D-352 — dem anh tu cot SQL, chan xoa anh dang dung"
```

- [ ] **Step 8: Memory (ngoài repo)**

Cập nhật `C:\Users\lcdkhoa\.claude\projects\D--personal-repo-littlehouse-project\memory\media-trash-epic-phase-a.md`
(đổi tên tiêu đề sang "pha A+B") hoặc tạo file mới `media-trash-epic-phase-b.md` + một dòng trong
`MEMORY.md`. Ghi: pha B xong, nhánh vẫn là `feat/media-trash-phase-a` (owner chốt không cắt nhánh
mới), pha C còn lại, và bẫy mới: **`unusedOnly` cho ảnh vẫn phải trả 0 dòng cho tới khi có cầu chì
`bodyIndexedAt`**.

---

## Self-review (đã chạy)

**1. Phủ spec §6:**

| Yêu cầu §6                                     | Task   |
| ---------------------------------------------- | ------ |
| Đếm 8 cột SQL, không loại trừ bằng suy đoán    | Task 1 |
| `usageComplete` (bất biến #5)                  | Task 1 |
| `findUsage` nhánh ảnh: cover/bg → khoá học     | Task 2 |
| media câu hỏi → bài học qua `quiz.lesson`      | Task 2 |
| bank → ngân hàng câu hỏi                       | Task 2 |
| `User.image` → nhãn "ảnh đại diện", không link | Task 2 |
| Bịt rò rỉ #6, gộp "và n nơi khác", vẫn đếm đủ  | Task 2 |
| 409 `IN_USE` ở bước bỏ vào thùng rác           | Task 5 |
| Admin `?force=1` vượt + `logAdminAction`       | Task 5 |
| Nhãn chip "ít nhất n nơi"                      | Task 6 |
| 3 chỗ `usedCount ?? 0` (§5.6)                  | Task 6 |
| Cố ý KHÔNG: classification JSONB               | Global |

**2. Rủi ro đã thấy, nói ra kể cả không sửa:**

- **Trước pha C, KHÔNG ảnh nào hiện "Chưa dùng"** — mọi ảnh chưa dùng đều nói "Không xác định".
  Đúng theo bất biến #5 nhưng là bước lùi về mặt trải nghiệm so với kỳ vọng "cột ĐANG DÙNG có số".
  Chấp nhận có ý thức: nói dối ở đây là mất ảnh.
- **`hiddenCount` có thể vênh với `usedCount`** khi hai dòng SQL trỏ cùng một bài học (dedup gộp
  ref mà không cộng vào hidden). Chốt nghĩa trong comment: refs = nơi xem được, hidden = nơi không
  xem được; con số ở chip là **số dòng tham chiếu**. Không sửa — sửa cho khớp tuyệt đối sẽ phải
  bỏ dedup và danh sách hiện bài học hai lần.
- **`findUsage` giờ chạy tới 8 truy vấn** cho một asset URL. Chạy ở GET chi tiết, ở 409, và mỗi row
  trong cron purge (≤50/lần). Chấp nhận; nếu chậm thì pha C đọc thẳng `MediaBodyRef` (đã có index).
- **Ảnh dùng làm avatar của học sinh sẽ chặn giáo viên xoá ảnh đó** (409 với `usedCount ≥ 1` mà
  `findUsage` không liệt kê nơi nào ⇒ giáo viên thấy "1 nơi" nhưng danh sách trống, chỉ có dòng
  "và 1 nơi khác"). Đây là đánh đổi của "đếm đủ, liệt kê có kiểm soát"; đường thoát là admin
  `?force=1`. Cần owner biết trước khi lên production.
- **Trang thảo luận** dùng chung `/api/discussion/upload-image` (không đăng ký `MediaAsset`), nên
  cột `DiscussionMessage.imageUrl` chỉ khớp khi học sinh/giáo viên dán URL thư viện. Việc đếm nó
  vẫn đúng nguyên tắc không-suy-đoán.

**3. Nhất quán kiểu:** `UsageCount{count,complete}` (T1) — đọc ở T4 `u.count/u.complete`, T5
`usage.get(id)?.count`. `UsageListing{refs,hiddenCount}` (T2) — trả ở T3 `purgeAsset`, T5 GET/409,
tiêu thụ ở T6 (`usage`, `usageHidden`). `UsageViewer{userId,isAdmin}` — dựng ở T3 (cron: owner),
T5 (`{ userId: user.id, isAdmin: user.role === "admin" }`). `UsageRef.kind` bỏ `"question"`, thêm
`"course" | "bank" | "avatar"` — client (T6) khai đúng union đó.
