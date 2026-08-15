# Landing dựng lại — mở bằng buổi học, không bằng khẩu hiệu (D-354 pha 5) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans (repo rule: Inline
> Execution, KHÔNG subagent). Steps dùng checkbox `- [ ]`.

**Goal:** Hero của `/` mở bằng **rãnh chương của một khoá học có thật** — vật đặc trưng nhất của
sản phẩm — thay cho ảnh mascot toàn màn hình, kèm ba con số **đếm được từ dữ liệu thật**.

**Architecture:** `/` chỉ render cho **khách chưa đăng nhập** (`page.tsx:19` redirect người đã đăng
nhập về `/courses`) ⇒ dải dưới hero luôn là **"Khoá học nổi bật"**, không có nhánh "Học tiếp chỗ
dở". Ba con số đọc ở server qua `src/lib/landing-stats.ts` (`Category` count · `COURSE_LEVELS.length`
· hạn mức `max_active_students` của gói free **đọc từ DB**), gộp vào `Promise.all` sẵn có. Rãnh
chương là component **thuần trình bày** `HeroChapterRail`, nhận dữ liệu thật của khoá nổi bật nhất
và dùng lại primitive `LessonTypeIcon` — **không** dựng lại `PlayerRail`.

**Tech Stack:** Next.js 16 App Router · React 19 · MUI 9 · Prisma 7 · Vitest + Testing Library.

## Global Constraints

- Không hạ `coverage-baseline.json` / floor `vitest.config.ts`. Ngưỡng feature ~70% code mới (D-234).
- Không dark mode (D-157). Không hardcode màu — chỉ `theme.palette.*` / `var(--lh-*)`.
- Mọi chữ người dùng thấy phải có **cả vi và en** (`Landing/content.ts` là bảng copy của bề mặt này).
- Reuse component sẵn có; không fork bản gần-giống (CLAUDE.md).
- Commit tác giả `lcdkhoa <lcdkhoa@hotmail.com>`, không `Co-Authored-By`.
- `npx prettier --write` chỉ trên file đã sửa. Không `npm run format`.
- `npm test` (không có `test:run`). Build đỏ ở `.next/dev/types` ⇒ `rm -rf .next` rồi build lại.

## Ranh giới — quyết định trước, không phát hiện lại giữa chừng

1. **KHÔNG dùng lại `PlayerRail`.** Spec §4 ghi chú 2 nói "dùng lại đúng component đang chạy", nhưng
   `PlayerRail` (`PlayerRail.tsx:32-61`) đòi `modules`/`currentLessonId`/`courseSlug`/`preview`/
   `simulate`/`guestShareToken`/`showNotes`… và render link vào `/learn` mà **khách không mở được**.
   Bơm dữ liệu giả vào nó là đúng thứ CLAUDE.md cấm. Cách trung thực: component trình bày riêng,
   **dữ liệu thật**, dùng lại primitive chung `LessonTypeIcon`. Ghi rõ vào Decision Log là đã lệch
   spec và vì sao.
2. **Ba con số phải đếm được, không viết cứng** (spec §4). Nguồn: `prisma.category.count()` ·
   `COURSE_LEVELS.length` (`src/lib/validation.ts:101`, 6 phần tử) · hạn mức `max_active_students`
   của gói `free` đọc từ DB (seed đặt `"15"` — `plans.ts:391`).
3. **Khoá học nổi bật, không phải "học tiếp"** — `/` là bề mặt của khách; khối "Học tiếp chỗ dở"
   sẽ luôn rỗng nên **không dựng**.
4. **`MascotFigure` và `WeatherScene` phải giữ lại** — `GuestGate.tsx` cũng dùng. Đẩy mascot xuống
   dải giới thiệu (spec §4), đừng xoá file.
5. Hero **không còn `100dvh`**: phải chứa rãnh chương + ba con số.

## File Structure

| File                                                  | Trách nhiệm                                            |
| ----------------------------------------------------- | ------------------------------------------------------ |
| `src/lib/landing-stats.ts` (+ test)                   | server-only; đếm ba con số, best-effort.               |
| `src/components/Landing/HeroChapterRail.tsx` (+ test) | thẻ rãnh chương thuần trình bày.                       |
| `src/components/Landing/content.ts` (+ test)          | copy hero mới vi/en; bỏ copy đồng hồ/lời chào đã chết. |
| `src/components/Landing/index.tsx` (+ test)           | hero mới + dải mascot.                                 |
| `src/app/page.tsx`                                    | thêm truy vấn vào `Promise.all` sẵn có.                |

---

### Task 1: Ba con số của hero — `landing-stats.ts`

**Files:** Create `src/lib/landing-stats.ts`, `src/lib/landing-stats.test.ts`

**Interfaces produced:**

- `export type LandingStats = { subjectCount: number; levelCount: number; freeStudentCap: number }`
- `export const LANDING_STATS_FALLBACK: LandingStats`
- `export async function getLandingStats(): Promise<LandingStats>`

- [ ] **Step 1: Write the failing test** — mock `@/lib/prisma`; chốt: đếm từ DB thật; `levelCount`
      lấy từ `COURSE_LEVELS.length` chứ không phải hằng số gõ tay; giá trị hạn mức parse từ chuỗi;
      DB nổ ⇒ trả fallback chứ không ném (landing rỗng còn hơn landing sập — đúng khuôn
      `page.tsx:30` sẵn có); giá trị hỏng (`"abc"`, âm, thiếu hàng) ⇒ fallback.
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run, expect PASS.**
- [ ] **Step 5: Commit** — `feat(landing): count the three hero numbers from real data`

---

### Task 2: `HeroChapterRail` — rãnh chương của khoá thật

**Files:** Create `src/components/Landing/HeroChapterRail.tsx`, `.test.tsx`

**Interfaces produced:**

```ts
export type HeroRailLesson = {
  id: string;
  title: LocalizedString | string;
  type: string;
  durationMinutes: number | null;
};
export type HeroRailData = {
  courseSlug: string;
  courseTitle: LocalizedString | string;
  moduleTitle: LocalizedString | string;
  moduleIndex: number;
  lessonCount: number;
  lessons: HeroRailLesson[];
};
export default function HeroChapterRail({
  data,
}: {
  data: HeroRailData | null;
}): JSX.Element | null;
```

- [ ] **Step 1: Write the failing test** — chốt: `null` ⇒ không render (hero vẫn dựng được khi DB
      trống); tên khoá/chương đi qua `resolveLocale` (không index thẳng `LocalizedString`);
      hiện `lessons.length`/`lessonCount`; thời lượng `null` ⇒ **không** in "null phút"; dùng
      `LessonTypeIcon` cho từng dòng; toàn thẻ trỏ tới `/courses/<slug>` (khách mở được), **không**
      trỏ `/learn`.
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run, expect PASS.**
- [ ] **Step 5: Commit** — `feat(landing): add the hero chapter rail`

---

### Task 3: Copy hero mới (vi + en)

**Files:** Modify `src/components/Landing/content.ts`, `content.test.ts`

Copy theo mockup §2: eyebrow "Dành cho thầy cô tự mở lớp" · h1 "Lớp của thầy cô, **trên nền tảng
của thầy cô**." · subline "Soạn bài, ra đề, chấm điểm và theo dõi từng học sinh — trong một chỗ.
Học sinh vào học bằng đường link, không cần cài gì." · CTA "Mở lớp miễn phí" + "Xem thư viện khoá
học" · ba nhãn số ("môn theo khung GDPT 2018" · "cấp — tiểu học đến người đi làm" · "học sinh miễn
phí, không cần thẻ").

Bỏ `greeting`/`welcome`/`dateLocale` + `greetingFor` (chết sau khi hero đổi) và test của chúng.

- [ ] **Step 1:** Sửa test trước cho hình dạng mới, chạy — expect FAIL.
- [ ] **Step 2:** Sửa `content.ts`, chạy — expect PASS.
- [ ] **Step 3: Commit** — `feat(landing): rewrite the hero copy in vi + en`

---

### Task 4: Hero mới trong `Landing/index.tsx`

**Files:** Modify `src/components/Landing/index.tsx`, `index.test.tsx`

- [ ] **Step 1: Write the failing tests** — chốt: h1 + hai CTA đúng đích (`/signup`, `/courses`);
      ba con số hiện **đúng giá trị truyền vào** (không phải chuỗi cứng); rail hiện khi có dữ liệu
      và **vắng mặt** khi `null`; mascot vẫn còn trên trang nhưng **không** nằm trong `<header>`/hero;
      đổi `locale` thì chữ đổi.
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement** — thay khối lời chào/đồng hồ bằng hero mockup; giữ top bar +
      `WeatherScene`; chuyển `MascotFigure` xuống dải giới thiệu trên `MarketingSections`.
- [ ] **Step 4: Run, expect PASS.**
- [ ] **Step 5: Commit** — `feat(landing): open the hero with a real chapter rail`

---

### Task 5: Nối dữ liệu ở `page.tsx`

**Files:** Modify `src/app/page.tsx`

- [ ] **Step 1:** Thêm `getLandingStats()` + truy vấn rãnh chương vào **`Promise.all` sẵn có**
      (bài học D-355: đừng thêm `await` tuần tự). Rãnh lấy khoá `PUBLIC` nhiều lượt ghi danh nhất,
      module đầu theo `order`, tối đa 4 bài.
- [ ] **Step 2:** `npx tsc --noEmit` (sau `rm -rf .next`) — expect sạch.
- [ ] **Step 3: Commit** — `feat(landing): feed the hero from the catalog`

---

### Task 6: Nghiệm thu + đóng gói

- [ ] **Step 1:** Trình duyệt thật, **khách chưa đăng nhập**: hero hiện rãnh chương của khoá thật,
      ba con số khớp DB, hai CTA đi đúng chỗ, mascot nằm dưới, không lỗi console.
- [ ] **Step 2:** Đăng nhập ⇒ `/` vẫn redirect `/courses` (không hồi quy).
- [ ] **Step 3:** Brand `hoc-vui` vẫn ra `HocVuiLanding` (không đụng).
- [ ] **Step 4:** `npm test` · `rm -rf .next && npm run build` · `npm run lint` (đúng 9 lỗi cũ).
- [ ] **Step 5:** `npx prettier --write` các file đã sửa.
- [ ] **Step 6:** Decision Log `D-361` + cập nhật spec §4 với chỗ lệch (không dùng lại `PlayerRail`).
- [ ] **Step 7:** Merge vào master.
