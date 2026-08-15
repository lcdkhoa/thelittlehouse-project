# Ô "Đề bài / Hướng dẫn thực hiện" cho bài VIDEO và AUDIO

**Ngày:** 2026-07-28
**Trạng thái:** Đã duyệt thiết kế, chưa triển khai
**Yêu cầu gốc (khách hàng):** "Nên thêm vào ở phần soạn bài học, tất cả các thể loại (trừ bài đọc,
bài tập, quiz) một hộp soạn thảo nhỏ giống như cái đang có của loại Bài tập, ở đó giáo viên có thể
soạn Đề bài / Hướng dẫn thực hiện cho học sinh biết sẽ học hay làm bài cho phân loại video, audio
như thế nào và các phân loại khác trong tương lai."

---

## 1. Bối cảnh — vì sao việc này rẻ

Ô _Đề bài / Hướng dẫn thực hiện_ của bài ASSIGNMENT **không phải cơ chế riêng của bài tập**. Nó
chính là **thân bài học** (block JSON của Tiptap lưu trong Cloudflare R2) mà **mọi** bài học đều có
sẵn một chỗ chứa — VIDEO/AUDIO hiện đơn giản là không dùng tới chỗ đó.

Tầng lưu trữ và tầng API đã **không phân biệt loại bài** từ đầu:

| Tầng                | Hiện trạng                                                                                                                               | Cần đổi? |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| Khoá R2             | `src/utils/lesson-content.ts:12` — `courses/<courseId>/lessons/<lessonId>.json`                                                          | Không    |
| API đọc/ghi         | `src/app/api/lessons/[id]/content/route.ts` — GET/PUT không đọc `lesson.type`; đã có sẵn gating bản nháp, module khoá, guest share token | Không    |
| Xoá theo cascade    | `lessons/[id]/route.ts:144`, `modules/[id]/route.ts:134`, `courses/[id]/route.ts:142` — gọi `deleteLessonContent` cho mọi bài            | Không    |
| Component soạn thảo | `<BlockEditor lessonId={...} />` — đã dùng lại nguyên vẹn cho ASSIGNMENT (`LessonEditor.tsx:1718`) và DISCUSSION (`:1697`)               | Không    |
| Player              | `LessonPane.tsx` `LessonBody` **đã nhận sẵn prop `content`**; nhánh VIDEO (`:837`) và AUDIO (`:866`) chỉ đang bỏ qua nó                  | Có       |

Vì vậy công việc chỉ là **nới các danh sách "loại bài được phép có thân bài"** đang bị hard-code rải
rác, chứ không phải xây thêm gì.

**Phạm vi thật:** sáu loại bài là READING, VIDEO, AUDIO, QUIZ, DISCUSSION, ASSIGNMENT. Trừ
đọc/bài tập/quiz theo yêu cầu khách hàng thì còn VIDEO, AUDIO và DISCUSSION — mà DISCUSSION **đã có
ô này rồi** (phần dẫn nhập/đề dẫn). Vậy việc cần làm là **VIDEO + AUDIO**.

## 2. Quyết định đã chốt với owner

1. **Vị trí ở màn hình học sinh:** hướng dẫn nằm **phía TRÊN trình phát** — giống hệt bài tập
   (đọc yêu cầu trước, rồi mới xem/nghe).
2. **Vá luôn lỗi backup bỏ sót bài THẢO LUẬN** trong cùng đợt này (xem §5).
3. **Không khoá theo gói cước** — miễn phí cho mọi tier, giống ASSIGNMENT và DISCUSSION. Không thêm
   key nào vào `FEATURE_REGISTRY`.

## 3. Kiến trúc: một nguồn sự thật cho "loại bài có thân bài"

Vấn đề cốt lõi không phải hai nhánh UI, mà là **danh sách loại bài đang bị chép ra bốn chỗ**. Repo
đã có bài học đau thương với kiểu này (D-254: năm `switch` theo question type rải rác trong
`QuizEditor`, thiếu một chỗ là không lưu được mà không hiện lỗi nào).

Thêm vào `src/lib/validation.ts`, ngay dưới `LESSON_TYPES` (dòng 124–131):

```ts
/** Loại bài học có "thân bài" (block JSON trong R2).
 *  - READING: nội dung bài đọc
 *  - ASSIGNMENT: đề bài / hướng dẫn, hiện trên form nộp bài
 *  - DISCUSSION: đề dẫn, hiện trên khung chat
 *  - VIDEO / AUDIO: hướng dẫn thực hiện, hiện trên trình phát
 *  Thêm loại bài mới vào đây là nó tự có ô soạn thảo + hiển thị + backup. */
export const LESSON_TYPES_WITH_BODY = [
  "READING",
  "ASSIGNMENT",
  "DISCUSSION",
  "VIDEO",
  "AUDIO",
] as const;

export function lessonTypeHasBody(type: string): boolean {
  return (LESSON_TYPES_WITH_BODY as readonly string[]).includes(type);
}
```

Đặt ở `validation.ts` vì `LESSON_TYPES` đã sống ở đó và file này đã được **cả** client
(`LessonEditor`, `CourseEditor`) lẫn server (`course-backup-schema`) import — không phá ranh giới
`server-only` nào.

Bốn nơi hard-code sẽ đọc từ hàm này. Loại bài mới trong tương lai chỉ cần thêm một dòng.

## 4. Thay đổi theo từng file

### 4.1 `src/lib/validation.ts`

Thêm `LESSON_TYPES_WITH_BODY` + `lessonTypeHasBody` như §3.

### 4.2 `src/i18n/messages/vi.ts` + `en.ts`

Thêm cặp key **trung tính** dưới nhóm `teach.lesson.*` (KHÔNG mượn `teach.assignment.instructions*`,
vì chữ "học sinh sẽ đọc nội dung này ngay trên khung nộp bài" sai ngữ cảnh với video/audio):

- `teach.lesson.instructionsTitle`
  - vi: `"Đề bài / Hướng dẫn thực hiện"`
  - en: `"Prompt / Instructions"`
- `teach.lesson.instructionsHint`
  - vi: `"Không bắt buộc — mô tả học sinh cần làm gì với nội dung này. Hiện phía trên trình phát."`
  - en: `"Optional — describe what learners should do with this media. Shown above the player."`

Theo D-200: bổ sung ở **cả hai** ngôn ngữ trong cùng một thay đổi.

### 4.3 `src/app/teach/components/LessonEditor.tsx` — màn hình giáo viên

Trong nhánh `type === "VIDEO"` (bắt đầu `:1576`) và `type === "AUDIO"` (`:1622`), chèn khối hướng dẫn
**lên đầu**, trước phần chọn media. Cấu trúc copy nguyên từ nhánh ASSIGNMENT (`:1710-1725`):

```tsx
<Box sx={{ mb: 4 }}>
  <Typography variant="h5" sx={{ mb: 0.5 }}>
    {t("teach.lesson.instructionsTitle")}
  </Typography>
  <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
    {t("teach.lesson.instructionsHint")}
  </Typography>
  <BlockEditor
    lessonId={lesson.id}
    onDirtyChange={handleDirtyChange}
    onStats={handleStats}
    autosaveEnabled={autosaveOn}
    autosaveIntervalSec={autosave.intervalSec}
  />
</Box>
```

Thứ tự mới trên trang soạn bài video: **Đề bài / Hướng dẫn → Video → Câu hỏi chèn trong video**.
Với audio: **Đề bài / Hướng dẫn → Nguồn audio (+ transcript) → Câu hỏi chèn**.

`BlockEditor` tự quản nút Lưu + autosave của riêng nó, và `handleDirtyChange` đã nối vào cơ chế
cảnh báo rời trang — không phải làm gì thêm về trạng thái lưu.

**Về `onStats`:** hàm này đặt `wordCount`/`imageCount`, dùng cho `readingMinutes` — nhưng
`autoMinutes` (`:311-318`) với VIDEO/AUDIO lấy từ **độ dài media**, không từ số chữ, nên tính năng
tự điền thời lượng **không bị ảnh hưởng**. Vẫn truyền `onStats` để dải chip thống kê đầu trang có số
liệu; nếu chip đó hiển thị số chữ gây khó hiểu cho bài video thì xử lý ở bước triển khai (chi tiết
nhỏ, không đổi thiết kế).

### 4.4 `src/app/courses/[slug]/learn/page.tsx` — nạp dữ liệu

Dòng 98–103, thay ba phép so sánh `type === ...` bằng `lessonTypeHasBody(current.lesson.type)`.
Điều kiện `!current.module.lock.locked` **giữ nguyên**. Cập nhật comment ở `:93-96` cho khớp.

Không phải đụng tới RBAC/gating: `GET /api/lessons/[id]/content` vốn đã tự kiểm tra bản nháp, module
khoá và guest share token, và vốn đã không phân biệt loại bài.

### 4.5 `src/app/courses/components/LessonPane.tsx` — màn hình học sinh

Trong `LessonBody`, nhánh VIDEO (`:837`) và AUDIO (`:866`): bọc phần trả về hiện tại và chèn phần
hướng dẫn lên trên, theo đúng khuôn của nhánh ASSIGNMENT (`:928-939`):

```tsx
{
  !isEmptyDoc(content) ? (
    <Box ref={bodyRef} sx={{ display: "flow-root", mb: 4 }}>
      {renderDoc(content)}
    </Box>
  ) : null;
}
```

Ba điểm bắt buộc:

- **`isEmptyDoc` là điều kiện bắt buộc** — bài chưa soạn hướng dẫn thì không render gì, giao diện y
  hệt hiện nay. Không có bài học cũ nào bị đổi hình thức.
- **Giữ `bodyRef`** để tính năng bôi vàng / ghi chú neo theo nội dung (D-145) hoạt động luôn cho
  hướng dẫn của video/audio.
- **Không đụng `key={lessonId}`** trên `VideoLessonPlayer` — cơ chế remount khi chuyển bài phải
  nguyên vẹn.

Nhánh guest (`:827`) vẫn chỉ khoá ASSIGNMENT/DISCUSSION; khách xem thử **được** đọc hướng dẫn của
video/audio, đúng nguyên tắc D-233 "nội dung học thì mở".

### 4.6 `src/lib/course-backup-export.ts` + `course-backup-restore.ts`

- `course-backup-export.ts:114-117`: thay `lesson.type === "READING" || lesson.type === "ASSIGNMENT"`
  bằng `lessonTypeHasBody(lesson.type)`.
- `course-backup-restore.ts:90-92`: `hasReadableBody` trả về `lessonTypeHasBody(lesson.type)`.

Đây đồng thời là **bản vá cho lỗi sẵn có** (§5). Không đổi `BACKUP_VERSION`: file backup cũ vẫn nạp
được (bài không có khoá `content` thì bỏ qua — điều kiện `lesson.content !== undefined` ở
`restore:116` đã lo việc này), và file backup mới vẫn nạp được bởi code cũ (chỉ bị bỏ qua phần thân
bài của loại mới). Tương thích hai chiều.

## 5. Lỗi sẵn có được vá kèm

`course-backup-export.ts:115` chỉ export thân bài của READING và ASSIGNMENT ⇒ **phần đề dẫn của bài
THẢO LUẬN đang bị mất khi sao lưu rồi khôi phục khoá học**. Lỗi này có từ khi tính năng đề dẫn thảo
luận ra đời, độc lập với yêu cầu hiện tại, nhưng nằm đúng dòng code phải sửa nên vá luôn.

## 6. Không đụng tới

`prisma/schema.prisma` · migration · `FEATURE_REGISTRY` / entitlements · `QuizEditor` và câu hỏi chèn
trong video · cơ chế tự tính thời lượng · `requirePermission` / RBAC · `BACKUP_VERSION`.

## 7. Kiểm chứng

Theo tình trạng **tạm dừng test D-245**, cổng chất lượng là `npm run build` + `npm run lint` (cả hai
phải xanh). **Không** chạy `npm run test` / `test:coverage`.

Rà tay trên dev:

1. Bài VIDEO: soạn hướng dẫn → lưu → mở `/learn` thấy hướng dẫn nằm trên trình phát.
2. Bài AUDIO: tương tự.
3. Bài VIDEO **không** soạn hướng dẫn → `/learn` không có khoảng trống thừa nào.
4. Câu hỏi chèn trong video vẫn chạy đúng sau khi thêm hướng dẫn.
5. Học sinh ở module đang khoá: không lộ hướng dẫn.
6. Backup khoá học có bài video-có-hướng-dẫn và bài thảo luận-có-đề-dẫn → restore → cả hai còn nguyên.

**Nợ test ghi nhận (trả sau khi owner mở lại kỷ luật test):**

- `LessonEditor.*.test.tsx` và `LessonPane.*.test.tsx` nhiều khả năng đỏ do cây DOM đổi.
- Cần test cho `lessonTypeHasBody`, cho nhánh render VIDEO/AUDIO có và không có hướng dẫn, và cho
  vòng export→restore của thân bài DISCUSSION/VIDEO/AUDIO.
- Theo D-213: phủ cả hai vai trò — học sinh và giáo viên xem trước.

## 8. Ghi chép khi đóng phiên

- Thêm một entry `D-<n>` vào `docs/changelogs.html`: mở rộng thân bài học sang VIDEO/AUDIO, thống
  nhất qua `LESSON_TYPES_WITH_BODY`, kèm bản vá backup bỏ sót DISCUSSION.
- Không cần cập nhật bộ tài liệu blueprint (`docs/html/` + `docs/md/`): đây không phải thay đổi cấu
  trúc lớn theo chính sách tiết kiệm token đã ghi trong `CLAUDE.md`.
