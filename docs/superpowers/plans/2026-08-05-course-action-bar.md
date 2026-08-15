# Thanh quản lí khoá học gọn lại — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: dùng `superpowers:executing-plans` để thi hành plan
> này theo từng task (Inline Execution). **KHÔNG dùng `subagent-driven-development`** — `CLAUDE.md`
> §Conventions cấm. Các step dùng checkbox (`- [ ]`) để theo dõi.

**Goal:** Thay thanh 8 nút ngang hàng ở đầu `CourseEditor` bằng 5 điều khiển trên một dòng, trong đó
4 mục ít dùng gom vào một bảng "Quản lí khoá" — và mỗi ô trong bảng nói luôn trạng thái hiện tại
(bao nhiêu trợ giảng, chứng chỉ bật chưa, giám sát bật chưa).

**Architecture:** Một route đọc `GET /api/courses/[id]/ops-summary` trả về các con số trạng thái,
gọi một lần khi mở trình soạn khoá. Một component mới `CourseActionMenu` vẽ bảng bằng MUI `Popover`
(được Esc + click-ra-ngoài + bẫy focus sẵn). `CourseEditor` chỉ đổi phần JSX của thanh — **không**
đụng vào state hay các drawer/dialog đang có.

**Tech Stack:** Next.js 16 App Router, React 19, MUI 9, Prisma 7, Vitest + React Testing Library.

## Global Constraints

- **KHÔNG BỊA CODE.** Mọi khẳng định về hành vi phải dựa trên thứ đọc tận mắt trong repo. Chưa chắc
  thì đọc/grep trước.
- **Mọi chữ người dùng thấy phải có i18n cả `vi` và `en`.** Không hardcode chuỗi UI.
- **Reuse component sẵn có.** Không tạo component dùng chung mới ngoài `CourseActionMenu`. Cần sửa
  một component dùng chung ⇒ hỏi owner trước.
- **Admin bypass** mọi ownership check (`requirePermission` tự lo).
- **Test đủ 4 vai (D-213):** `student` / `teacher` (owner) / **co-teacher ACCEPTED** / `admin`.
- **Ngưỡng test:** ~70% coverage trên code mới. File mới trong `src/app/api/**` ⇒ **phải** có
  `.test.ts` cùng thư mục. Component có logic ⇒ **phải** có `.test.tsx`.
- **Bug fix** ⇒ test đỏ trước, thấy nó ĐỎ rồi mới sửa.
- **Prettier:** chỉ `npx prettier --write <file đã sửa>`. **KHÔNG** `npm run format` (làm churn ~873
  file vì CRLF).
- **Commit:** author `lcdkhoa <lcdkhoa@hotmail.com>`, **KHÔNG** trailer `Co-Authored-By:`.
- **Không hạ** `coverage-baseline.json` hay floor trong `vitest.config.ts` để làm xanh.

## Bối cảnh: thanh hiện tại

`src/app/teach/components/CourseEditor.tsx:664-785` là một `<Paper variant="outlined">` chứa 8
`ModernButton buttonVariant="ghost" size="small"` ngăn nhau bằng `<Divider orientation="vertical">`:

| #   | Nhãn                                 | State mở                                                                | Chỉ chủ khoá?                           |
| --- | ------------------------------------ | ----------------------------------------------------------------------- | --------------------------------------- |
| 1   | `t("teach.course.settings")`         | `setInfoOpen(true)`                                                     | không                                   |
| 2   | `t("teach.classroom.title")`         | `setClassroomOpen(true)`                                                | không                                   |
| 3   | `t("certs.sectionTitle")`            | `setCertOpen(true)`                                                     | **có**                                  |
| 4   | `t("proctor.title")`                 | `setProctorOpen(true)`                                                  | **có**                                  |
| 5   | `t("teach.backup.sectionTitle")`     | `setBackupOpen(true)`                                                   | **có**                                  |
| 6   | `t("teach.attachments.courseTitle")` | `setFilesOpen(true)`                                                    | không (cố ý — route cho co-teacher ghi) |
| 7   | `t("teach.gradebook.link")`          | `<Link href={/teach/classroom/${course.id}/gradebook}>`                 | không                                   |
| 8   | `t("teach.common.preview")`          | `<Link href={/courses/${course.slug}/learn?preview=1} target="_blank">` | không                                   |

Nút 1 mang một badge đếm thay đổi chưa lưu: `hasAttemptedLeave && changedCount > 0` →
`<Box component="span" sx={{ bgcolor:"warning.main", ... }}>{changedCount}</Box>`. **Phải giữ
nguyên hành vi badge này.**

`isOwner` định nghĩa ở `CourseEditor.tsx:390`:
`const isOwner = user?.role === "admin" || !course.ownerId || course.ownerId === user?.id;`

## Hình dạng mới

```
[⚙ Cài đặt (2)] [📎 Tệp (14)] │ [✨ Quản lí khoá ▾]        …        [📊 Sổ điểm] [Xem trước ↗]
                                        │
                                        └─ Popover 2 cột:
                                           Thông báo & trợ giảng — "2 trợ giảng · 3 thông báo"
                                           Chứng chỉ hoàn thành  — "Đang bật · 8 chứng chỉ đã cấp"   (owner)
                                           Giám sát bài kiểm tra — "Đang tắt"                        (owner)
                                           Sao lưu & khôi phục   — "Tải bản .zip hoặc khôi phục"     (owner)
```

**Đã bỏ so với bản thiết kế đã duyệt:** ô Sao lưu **không** có dòng "Sao lưu gần nhất: N ngày
trước". Đã kiểm: `src/app/api/courses/[id]/backup/route.ts` **không ghi gì vào DB** (không có
`prisma.*.create/update/upsert`) và schema **không có** bảng lịch sử sao lưu — không có nguồn dữ
liệu nào cho con số đó. Ô này dùng câu mô tả tĩnh. Muốn có mốc thời gian thật thì phải thêm cột
`Course.lastBackupAt` + ghi trong route backup; **ngoài phạm vi plan này**, xem "Nợ kỹ thuật".

## File Structure

**Tạo mới**

| File                                                 | Trách nhiệm                                 |
| ---------------------------------------------------- | ------------------------------------------- |
| `src/app/api/courses/[id]/ops-summary/route.ts`      | GET các con số trạng thái của khoá          |
| `src/app/api/courses/[id]/ops-summary/route.test.ts` | Test cho trên                               |
| `src/app/teach/components/CourseActionMenu.tsx`      | Nút + Popover chứa các ô có dòng trạng thái |
| `src/app/teach/components/CourseActionMenu.test.tsx` | Test cho trên                               |

**Sửa**

| File                                        | Sửa gì                                                                             |
| ------------------------------------------- | ---------------------------------------------------------------------------------- |
| `src/app/teach/components/CourseEditor.tsx` | Thay JSX thanh (dòng 664-785); thêm fetch ops-summary; **không** đụng state/drawer |
| `src/i18n/messages/vi.ts`                   | Khối `teach.courseMenu.*`                                                          |
| `src/i18n/messages/en.ts`                   | Khối `teach.courseMenu.*`                                                          |
| `docs/changelogs.html`                      | Entry D-330                                                                        |

---

### Task 1: Route `GET /api/courses/[id]/ops-summary`

**Files:**

- Create: `src/app/api/courses/[id]/ops-summary/route.ts`
- Test: `src/app/api/courses/[id]/ops-summary/route.test.ts`

**Interfaces:**

- Consumes: `requirePermission` (`@/lib/auth`), `listCourseAnnouncements` (`@/lib/notifications`,
  chữ ký thật: `(courseId: string, opts: { limit?: number; classId?: string } = {})`), `prisma`.
- Produces: `jsonOk({ coTeachers, announcements, certEnabled, certIssued, proctorEnabled, attachments })`
  — tất cả `number` trừ hai cờ `boolean`.

**Vì sao cần route riêng:** `SafeCourseDetail` (`src/utils/get-course.ts:120`) chỉ gồm course +
modules + lessons. Không có số trợ giảng, thông báo, cấu hình chứng chỉ/giám sát. Các con số này
**không** chặn render — thanh vẽ ngay, số điền sau khi fetch xong.

**Quyền:** dùng `requirePermission(req, "update", "course", { courseId })` — **đúng** mức mà
`GET /api/courses/[id]/announcements` đang dùng (`announcements/route.ts:27`), và co-teacher
ACCEPTED hiện đã mở được panel Thông báo & trợ giảng qua đường đó, nên chắc chắn co-teacher qua
được cổng này. Student bị chặn 403 tại đây.

- [ ] **Step 1: Viết test đỏ**

Tạo `src/app/api/courses/[id]/ops-summary/route.test.ts`:

```ts
import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/auth", () => ({ requirePermission: vi.fn() }));
vi.mock("@/lib/notifications", () => ({ listCourseAnnouncements: vi.fn() }));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    course: { findUnique: vi.fn() },
    courseTeacher: { count: vi.fn() },
    certificate: { count: vi.fn() },
    courseCertConfig: { findUnique: vi.fn() },
    courseProctorConfig: { findUnique: vi.fn() },
    lessonAttachment: { count: vi.fn() },
  },
}));

import { GET } from "./route";
import { requirePermission } from "@/lib/auth";
import { listCourseAnnouncements } from "@/lib/notifications";
import { prisma } from "@/lib/prisma";
import { AuthError } from "@/lib/auth-errors";

const asMock = (fn: unknown) => fn as ReturnType<typeof vi.fn>;
const params = { params: Promise.resolve({ id: "c1" }) };
const req = () => new Request("http://x/api/courses/c1/ops-summary") as never;

beforeEach(() => {
  vi.clearAllMocks();
  asMock(requirePermission).mockResolvedValue({ user: { id: "owner-1", role: "teacher" } });
  asMock(prisma.course.findUnique).mockResolvedValue({ id: "c1" });
  asMock(prisma.courseTeacher.count).mockResolvedValue(2);
  asMock(listCourseAnnouncements).mockResolvedValue([{ id: "n1" }, { id: "n2" }, { id: "n3" }]);
  asMock(prisma.courseCertConfig.findUnique).mockResolvedValue({ enabled: true });
  asMock(prisma.certificate.count).mockResolvedValue(8);
  asMock(prisma.courseProctorConfig.findUnique).mockResolvedValue({ enabled: false });
  asMock(prisma.lessonAttachment.count).mockResolvedValue(14);
});

describe("GET /api/courses/[id]/ops-summary", () => {
  it("chủ khoá nhận đủ các con số trạng thái", async () => {
    const res = await GET(req(), params);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.data).toEqual({
      coTeachers: 2,
      announcements: 3,
      certEnabled: true,
      certIssued: 8,
      proctorEnabled: false,
      attachments: 14,
    });
  });

  it("chỉ đếm trợ giảng ĐÃ NHẬN lời mời, không đếm PENDING/DECLINED", async () => {
    await GET(req(), params);
    expect(asMock(prisma.courseTeacher.count).mock.calls[0][0]).toEqual({
      where: { courseId: "c1", status: "ACCEPTED" },
    });
  });

  it("không đếm chứng chỉ đã thu hồi", async () => {
    await GET(req(), params);
    expect(asMock(prisma.certificate.count).mock.calls[0][0]).toEqual({
      where: { courseId: "c1", revoked: false },
    });
  });

  it("khoá chưa từng cấu hình chứng chỉ/giám sát thì trả false, không phải null", async () => {
    asMock(prisma.courseCertConfig.findUnique).mockResolvedValue(null);
    asMock(prisma.courseProctorConfig.findUnique).mockResolvedValue(null);
    const json = await (await GET(req(), params)).json();
    expect(json.data.certEnabled).toBe(false);
    expect(json.data.proctorEnabled).toBe(false);
  });

  it("co-teacher ACCEPTED cũng đọc được (cùng mức quyền với panel Thông báo)", async () => {
    asMock(requirePermission).mockResolvedValue({ user: { id: "co-1", role: "teacher" } });
    expect((await GET(req(), params)).status).toBe(200);
  });

  it("admin đọc được", async () => {
    asMock(requirePermission).mockResolvedValue({ user: { id: "a1", role: "admin" } });
    expect((await GET(req(), params)).status).toBe(200);
  });

  it("student bị requirePermission chặn 403", async () => {
    asMock(requirePermission).mockRejectedValue(new AuthError("Forbidden", 403));
    expect((await GET(req(), params)).status).toBe(403);
  });

  it("404 khi khoá học không tồn tại", async () => {
    asMock(prisma.course.findUnique).mockResolvedValue(null);
    expect((await GET(req(), params)).status).toBe(404);
  });

  it("thông báo hỏng không làm sập cả bảng — trả 0 thay vì 500", async () => {
    asMock(listCourseAnnouncements).mockRejectedValue(new Error("notification store down"));
    const res = await GET(req(), params);
    expect(res.status).toBe(200);
    expect((await res.json()).data.announcements).toBe(0);
  });
});
```

> **Kiểm trước khi chạy:** mở `src/lib/auth-errors.ts` (hoặc grep `class AuthError`) để xác nhận
> đường import và chữ ký `new AuthError(message, status)`. Nếu `AuthError` nằm trong `@/lib/auth`
> thì mock ở trên phải export thêm nó — sửa import cho khớp, **đừng** đổi source.

- [ ] **Step 2: Chạy test, xác nhận ĐỎ**

Run: `npx vitest run "src/app/api/courses/[id]/ops-summary/route.test.ts"`
Expected: FAIL — `Cannot find module './route'`.

- [ ] **Step 3: Cài đặt route**

Tạo `src/app/api/courses/[id]/ops-summary/route.ts`:

```ts
import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requirePermission } from "@/lib/auth";
import { listCourseAnnouncements } from "@/lib/notifications";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// ─── GET /api/courses/[id]/ops-summary ───────────────────────────────────────
// Các con số trạng thái cho bảng "Quản lí khoá" ở đầu trình soạn khoá (D-330).
// Mỗi ô trong bảng nói ra tình trạng hiện tại thay vì chỉ là một cái nhãn, nên
// giáo viên không phải mở từng hộp thoại ra mới biết chứng chỉ đã bật chưa.
//
// CỐ Ý không nhét mấy con số này vào `getCourseDetail*`: đó là hàm dùng chung
// với cả phía học sinh, thêm 6 truy vấn vào đó là bắt mọi lượt xem khoá phải
// trả giá cho một cái menu của giáo viên.
//
// Quyền: "update course" — ĐÚNG mức mà GET /announcements đang dùng, nên
// co-teacher ACCEPTED qua được, student thì không. Admin bypass sẵn.
//
// KHÔNG có "lần sao lưu gần nhất": route backup không ghi gì vào DB và schema
// không có bảng lịch sử, nên con số đó hiện không tồn tại.
export async function GET(req: NextRequest, { params }: Params) {
  try {
    const { id: courseId } = await params;
    await requirePermission(req, "update", "course", { courseId });

    const course = await prisma.course.findUnique({
      where: { id: courseId },
      select: { id: true },
    });
    if (!course) return jsonError(404, "Course not found");

    const [coTeachers, announcements, certConfig, certIssued, proctorConfig, attachments] =
      await Promise.all([
        prisma.courseTeacher.count({ where: { courseId, status: "ACCEPTED" } }),
        // Thông báo đi qua kho notification chứ không phải một bảng riêng, nên
        // dùng helper thay vì tự dựng where. Hỏng thì coi như 0: một cái menu
        // không đáng để làm sập cả trình soạn khoá.
        listCourseAnnouncements(courseId)
          .then((rows) => rows.length)
          .catch(() => 0),
        prisma.courseCertConfig.findUnique({
          where: { courseId },
          select: { enabled: true },
        }),
        // Chứng chỉ đã thu hồi không còn là "đã cấp" dưới mắt giáo viên.
        prisma.certificate.count({ where: { courseId, revoked: false } }),
        prisma.courseProctorConfig.findUnique({
          where: { courseId },
          select: { enabled: true },
        }),
        prisma.lessonAttachment.count({ where: { courseId } }),
      ]);

    return jsonOk({
      coTeachers,
      announcements,
      // Chưa cấu hình lần nào ⇒ chưa bật. Trả false chứ không trả null để client
      // khỏi phải phân biệt "tắt" với "chưa biết".
      certEnabled: certConfig?.enabled ?? false,
      certIssued,
      proctorEnabled: proctorConfig?.enabled ?? false,
      attachments,
    });
  } catch (error) {
    return handleApiError(error, "GET /api/courses/[id]/ops-summary");
  }
}
```

- [ ] **Step 4: Chạy test, xác nhận XANH**

Run: `npx vitest run "src/app/api/courses/[id]/ops-summary/route.test.ts"`
Expected: PASS toàn bộ.

- [ ] **Step 5: Commit**

```bash
npx prettier --write "src/app/api/courses/[id]/ops-summary/route.ts" "src/app/api/courses/[id]/ops-summary/route.test.ts"
git add "src/app/api/courses/[id]/ops-summary"
git commit -m "feat(course-menu): route ops-summary cho bang Quan li khoa (D-330)"
```

---

### Task 2: Chuỗi i18n cho bảng "Quản lí khoá"

**Files:**

- Modify: `src/i18n/messages/vi.ts`
- Modify: `src/i18n/messages/en.ts`

**Interfaces:**

- Produces: nhánh `teach.courseMenu.*` dùng được qua `t("teach.courseMenu.<key>")`.

**Làm task này TRƯỚC component** để Task 3 viết test là có chuỗi thật mà assert, không phải sửa hai
lần.

- [ ] **Step 1: Thêm khối vi**

Trong `src/i18n/messages/vi.ts`, tìm khối `attachments: {` **thứ hai** (khối trong `teach`, bắt đầu
ở dòng ~1497 — khối ở ~1456 là của `courses`). Chèn **ngay trước** `attachments: {` của `teach`:

```ts
    courseMenu: {
      trigger: "Quản lí khoá",
      heading: "Dựng & vận hành khoá",
      rare: "Ít dùng hằng ngày",
      coTeachersState: "{teachers} trợ giảng · {posts} thông báo",
      certOn: "Đang bật · {count} chứng chỉ đã cấp",
      certOff: "Đang tắt",
      proctorOn: "Đang bật",
      proctorOff: "Đang tắt",
      backupHint: "Tải bản .zip hoặc khôi phục từ tệp",
      ownerOnly: "Chứng chỉ, giám sát và sao lưu chỉ chủ khoá mở được.",
      filesCount: "Tệp",
    },
```

- [ ] **Step 2: Thêm khối en**

Trong `src/i18n/messages/en.ts`, cùng vị trí (ngay trước `attachments: {` của `teach`, ~dòng 1498):

```ts
    courseMenu: {
      trigger: "Manage course",
      heading: "Set up & run the course",
      rare: "Not needed every day",
      coTeachersState: "{teachers} co-teachers · {posts} announcements",
      certOn: "On · {count} certificates issued",
      certOff: "Off",
      proctorOn: "On",
      proctorOff: "Off",
      backupHint: "Download a .zip or restore from a file",
      ownerOnly: "Only the course owner can open certificates, proctoring and backup.",
      filesCount: "Files",
    },
```

- [ ] **Step 3: Xác nhận không vỡ i18n**

Run: `npx vitest run src/i18n`
Expected: PASS. Nếu repo có test so khớp cây khoá vi/en, nó phải xanh — hai khối trên có **cùng bộ
khoá**.

- [ ] **Step 4: Commit**

```bash
npx prettier --write src/i18n/messages/vi.ts src/i18n/messages/en.ts
git add src/i18n/messages/vi.ts src/i18n/messages/en.ts
git commit -m "feat(course-menu): chuoi i18n vi+en cho bang Quan li khoa (D-330)"
```

---

### Task 3: Component `CourseActionMenu`

**Files:**

- Create: `src/app/teach/components/CourseActionMenu.tsx`
- Test: `src/app/teach/components/CourseActionMenu.test.tsx`

**Interfaces:**

- Consumes: `teach.courseMenu.*` (Task 2); payload của Task 1.
- Produces:

```ts
export interface CourseOpsSummary {
  coTeachers: number;
  announcements: number;
  certEnabled: boolean;
  certIssued: number;
  proctorEnabled: boolean;
  attachments: number;
}

export default function CourseActionMenu(props: {
  isOwner: boolean;
  /** null = chưa tải xong; ô vẫn bấm được, chỉ chưa có dòng trạng thái. */
  summary: CourseOpsSummary | null;
  onOpenClassroom: () => void;
  onOpenCert: () => void;
  onOpenProctor: () => void;
  onOpenBackup: () => void;
}): JSX.Element;
```

**Vì sao dùng MUI `Popover`:** nó lo sẵn Esc, click ra ngoài, và trả focus về nút khi đóng. Tự viết
`document.addEventListener("click")` là đúng cái bẫy dễ rò listener và bỏ quên bàn phím.

- [ ] **Step 1: Viết test đỏ**

Tạo `src/app/teach/components/CourseActionMenu.test.tsx`:

```tsx
import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../../../../test/render";
import CourseActionMenu, { type CourseOpsSummary } from "./CourseActionMenu";

const SUMMARY: CourseOpsSummary = {
  coTeachers: 2,
  announcements: 3,
  certEnabled: true,
  certIssued: 8,
  proctorEnabled: false,
  attachments: 14,
};

const handlers = () => ({
  onOpenClassroom: vi.fn(),
  onOpenCert: vi.fn(),
  onOpenProctor: vi.fn(),
  onOpenBackup: vi.fn(),
});

const render = (props: Partial<Parameters<typeof CourseActionMenu>[0]> = {}) => {
  const h = handlers();
  renderWithProviders(<CourseActionMenu isOwner summary={SUMMARY} {...h} {...props} />, {
    locale: "vi",
  });
  return h;
};

beforeEach(() => vi.clearAllMocks());

describe("CourseActionMenu", () => {
  it("bảng đóng lúc đầu — không mục nào lộ ra", () => {
    render();
    expect(screen.queryByText("Chứng chỉ hoàn thành")).not.toBeInTheDocument();
  });

  it("bấm nút thì mở bảng và hiện đủ 4 mục cho chủ khoá", async () => {
    render();
    await userEvent.click(screen.getByRole("button", { name: /Quản lí khoá/ }));
    expect(await screen.findByText("Thông báo & trợ giảng")).toBeInTheDocument();
    expect(screen.getByText("Chứng chỉ hoàn thành")).toBeInTheDocument();
    expect(screen.getByText("Giám sát bài kiểm tra")).toBeInTheDocument();
    expect(screen.getByText("Sao lưu & Khôi phục")).toBeInTheDocument();
  });

  it("hiện dòng trạng thái lấy từ summary", async () => {
    render();
    await userEvent.click(screen.getByRole("button", { name: /Quản lí khoá/ }));
    expect(await screen.findByText("2 trợ giảng · 3 thông báo")).toBeInTheDocument();
    expect(screen.getByText("Đang bật · 8 chứng chỉ đã cấp")).toBeInTheDocument();
  });

  it("chứng chỉ tắt thì nói 'Đang tắt', không nói số đã cấp", async () => {
    render({ summary: { ...SUMMARY, certEnabled: false } });
    await userEvent.click(screen.getByRole("button", { name: /Quản lí khoá/ }));
    await screen.findByText("Chứng chỉ hoàn thành");
    expect(screen.queryByText(/chứng chỉ đã cấp/)).not.toBeInTheDocument();
  });

  it("CO-TEACHER: không thấy 3 mục chỉ-chủ-khoá, vẫn thấy Thông báo & trợ giảng", async () => {
    render({ isOwner: false });
    await userEvent.click(screen.getByRole("button", { name: /Quản lí khoá/ }));
    expect(await screen.findByText("Thông báo & trợ giảng")).toBeInTheDocument();
    expect(screen.queryByText("Chứng chỉ hoàn thành")).not.toBeInTheDocument();
    expect(screen.queryByText("Giám sát bài kiểm tra")).not.toBeInTheDocument();
    expect(screen.queryByText("Sao lưu & Khôi phục")).not.toBeInTheDocument();
  });

  it("CO-TEACHER: nói rõ vì sao thiếu mục, không im lặng", async () => {
    render({ isOwner: false });
    await userEvent.click(screen.getByRole("button", { name: /Quản lí khoá/ }));
    expect(await screen.findByText(/chỉ chủ khoá mở được/)).toBeInTheDocument();
  });

  it("summary chưa về thì ô vẫn bấm được, chỉ không có dòng trạng thái", async () => {
    const h = render({ summary: null });
    await userEvent.click(screen.getByRole("button", { name: /Quản lí khoá/ }));
    await userEvent.click(await screen.findByText("Chứng chỉ hoàn thành"));
    expect(h.onOpenCert).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(/trợ giảng ·/)).not.toBeInTheDocument();
  });

  it("chọn một ô thì gọi đúng handler và ĐÓNG bảng lại", async () => {
    const h = render();
    await userEvent.click(screen.getByRole("button", { name: /Quản lí khoá/ }));
    await userEvent.click(await screen.findByText("Giám sát bài kiểm tra"));
    expect(h.onOpenProctor).toHaveBeenCalledTimes(1);
    expect(h.onOpenCert).not.toHaveBeenCalled();
    await waitFor(() =>
      expect(screen.queryByText("Giám sát bài kiểm tra")).not.toBeInTheDocument(),
    );
  });

  it("Escape đóng bảng", async () => {
    render();
    await userEvent.click(screen.getByRole("button", { name: /Quản lí khoá/ }));
    await screen.findByText("Chứng chỉ hoàn thành");
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByText("Chứng chỉ hoàn thành")).not.toBeInTheDocument());
  });

  it("nút khai báo trạng thái mở/đóng cho trình đọc màn hình", async () => {
    render();
    const btn = screen.getByRole("button", { name: /Quản lí khoá/ });
    expect(btn).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(btn);
    await waitFor(() => expect(btn).toHaveAttribute("aria-expanded", "true"));
  });
});
```

- [ ] **Step 2: Chạy test, xác nhận ĐỎ**

Run: `npx vitest run src/app/teach/components/CourseActionMenu.test.tsx`
Expected: FAIL — `Cannot find module './CourseActionMenu'`.

- [ ] **Step 3: Cài đặt component**

Tạo `src/app/teach/components/CourseActionMenu.tsx`:

```tsx
"use client";

import { Box, Popover, Stack, Typography } from "@mui/material";
import { useId, useRef, useState, type ReactNode } from "react";
import ModernButton from "@/components/ModernButton";
import {
  ChatIcon,
  ChevronIcon,
  LockIcon,
  MedalIcon,
  EyeIcon,
  RestoreIcon,
  SparkleIcon,
} from "@/components/icons";
import { useTranslation } from "@/contexts/LocaleContext";
import { tokens } from "@/styles/color";

export interface CourseOpsSummary {
  coTeachers: number;
  announcements: number;
  certEnabled: boolean;
  certIssued: number;
  proctorEnabled: boolean;
  attachments: number;
}

/**
 * Bảng "Quản lí khoá" ở đầu trình soạn khoá (D-330).
 *
 * Gom 4 việc chỉ làm lúc DỰNG khoá (thông báo/trợ giảng, chứng chỉ, giám sát,
 * sao lưu) ra khỏi thanh công cụ, để thanh còn lại đúng những thứ chạm tới khi
 * SOẠN bài. Đổi lại một cú bấm, mỗi ô nói luôn trạng thái — thứ mà thanh cũ bắt
 * mở từng hộp thoại mới biết.
 *
 * `summary === null` nghĩa là số liệu chưa về (hoặc gọi hỏng). CỐ Ý vẫn cho bấm:
 * mấy con số chỉ để tham khảo, chặn thao tác vì chúng chưa tải xong là biến một
 * tiện ích thành chướng ngại.
 *
 * Ba ô chỉ dành cho chủ khoá được ẨN chứ không disable, khớp với cách thanh cũ
 * làm (`isOwner ? … : null`) và với việc server chặn thật. Nhưng có một dòng nói
 * vì sao chúng vắng mặt — trợ giảng nhìn vào không phải đoán.
 */
export default function CourseActionMenu({
  isOwner,
  summary,
  onOpenClassroom,
  onOpenCert,
  onOpenProctor,
  onOpenBackup,
}: {
  isOwner: boolean;
  summary: CourseOpsSummary | null;
  onOpenClassroom: () => void;
  onOpenCert: () => void;
  onOpenProctor: () => void;
  onOpenBackup: () => void;
}) {
  const { t } = useTranslation();
  // Neo Popover vào span bọc ngoài, không vào nút — xem ghi chú ở JSX bên dưới.
  const anchorRef = useRef<HTMLSpanElement>(null);
  const [open, setOpen] = useState(false);
  const panelId = useId();

  /** Chọn xong là đóng: bảng đã làm xong việc của nó, để mở là che mất hộp thoại vừa bật. */
  const pick = (fn: () => void) => () => {
    setOpen(false);
    fn();
  };

  return (
    <>
      {/* ĐÃ KIỂM: ModernButton KHÔNG bọc forwardRef (src/components/ModernButton/index.tsx:91
          — hàm nhận props đã destructure, không có ref), nên không neo Popover
          thẳng vào nó được. Bọc một span để làm mốc neo, thay vì sửa component
          dùng chung. */}
      <Box component="span" ref={anchorRef} sx={{ display: "inline-flex" }}>
        <ModernButton
          buttonVariant="ghost"
          size="small"
          startIcon={<SparkleIcon size={18} />}
          endIcon={<ChevronIcon size={16} />}
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-controls={open ? panelId : undefined}
          onClick={() => setOpen(true)}
        >
          {t("teach.courseMenu.trigger")}
        </ModernButton>
      </Box>

      <Popover
        id={panelId}
        open={open}
        anchorEl={anchorRef.current}
        onClose={() => setOpen(false)}
        anchorOrigin={{ vertical: "bottom", horizontal: "left" }}
        transformOrigin={{ vertical: "top", horizontal: "left" }}
        slotProps={{
          paper: {
            sx: {
              mt: 1,
              p: 1,
              width: 440,
              maxWidth: "calc(100vw - 32px)",
              borderRadius: `${tokens.radius.md}px`,
              border: "1px solid",
              borderColor: "divider",
            },
          },
        }}
      >
        <Stack
          direction="row"
          sx={{ alignItems: "center", justifyContent: "space-between", px: 1.25, pt: 1, pb: 1.25 }}
        >
          <Typography
            variant="caption"
            sx={{
              fontWeight: 700,
              letterSpacing: ".1em",
              textTransform: "uppercase",
              color: "text.secondary",
            }}
          >
            {t("teach.courseMenu.heading")}
          </Typography>
        </Stack>

        <Box
          sx={{
            display: "grid",
            gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" },
            gap: 0.5,
          }}
        >
          <Tile
            icon={<ChatIcon size={18} />}
            name={t("teach.classroom.title")}
            state={
              summary
                ? t("teach.courseMenu.coTeachersState", {
                    teachers: summary.coTeachers,
                    posts: summary.announcements,
                  })
                : null
            }
            onClick={pick(onOpenClassroom)}
          />
          {isOwner ? (
            <>
              <Tile
                icon={<MedalIcon size={18} />}
                name={t("certs.sectionTitle")}
                state={
                  summary
                    ? summary.certEnabled
                      ? t("teach.courseMenu.certOn", { count: summary.certIssued })
                      : t("teach.courseMenu.certOff")
                    : null
                }
                onClick={pick(onOpenCert)}
              />
              <Tile
                icon={<EyeIcon size={18} />}
                name={t("proctor.title")}
                state={
                  summary
                    ? summary.proctorEnabled
                      ? t("teach.courseMenu.proctorOn")
                      : t("teach.courseMenu.proctorOff")
                    : null
                }
                onClick={pick(onOpenProctor)}
              />
              <Tile
                icon={<RestoreIcon size={18} />}
                name={t("teach.backup.sectionTitle")}
                // Không có dòng trạng thái thật: route backup không ghi lịch sử
                // vào DB, nên "sao lưu gần nhất" hiện không tồn tại (D-330).
                state={t("teach.courseMenu.backupHint")}
                onClick={pick(onOpenBackup)}
              />
            </>
          ) : (
            <Stack
              direction="row"
              sx={{
                gridColumn: "1 / -1",
                alignItems: "center",
                gap: 1,
                m: 0.5,
                px: 1.25,
                py: 1,
                borderRadius: `${tokens.radius.sm}px`,
                bgcolor: "action.hover",
              }}
            >
              <LockIcon size={16} />
              <Typography variant="caption" sx={{ color: "text.secondary" }}>
                {t("teach.courseMenu.ownerOnly")}
              </Typography>
            </Stack>
          )}
        </Box>
      </Popover>
    </>
  );
}

function Tile({
  icon,
  name,
  state,
  onClick,
}: {
  icon: ReactNode;
  name: ReactNode;
  state: ReactNode | null;
  onClick: () => void;
}) {
  return (
    <Box
      component="button"
      type="button"
      onClick={onClick}
      sx={{
        display: "flex",
        gap: 1.25,
        alignItems: "flex-start",
        textAlign: "left",
        p: 1.25,
        border: "1px solid transparent",
        borderRadius: `${tokens.radius.sm}px`,
        bgcolor: "transparent",
        cursor: "pointer",
        font: "inherit",
        color: "text.primary",
        transition: `background-color ${tokens.motion.fast} ${tokens.motion.ease}`,
        "&:hover": { bgcolor: "action.hover", borderColor: "divider" },
      }}
    >
      <Box
        sx={{
          width: 32,
          height: 32,
          flexShrink: 0,
          display: "grid",
          placeItems: "center",
          borderRadius: `${tokens.radius.xs}px`,
          bgcolor: "action.hover",
          color: "primary.main",
        }}
      >
        {icon}
      </Box>
      <Box sx={{ minWidth: 0 }}>
        <Typography variant="body2" sx={{ fontWeight: 600, lineHeight: 1.3 }}>
          {name}
        </Typography>
        {state ? (
          <Typography
            variant="caption"
            sx={{ color: "text.secondary", display: "block", mt: 0.25 }}
          >
            {state}
          </Typography>
        ) : null}
      </Box>
    </Box>
  );
}
```

> **Đã kiểm sẵn, không phải tra lại:** `ModernButton` **không** bọc `forwardRef`
> (`src/components/ModernButton/index.tsx:91`) ⇒ code trên đã dùng span bọc ngoài làm mốc neo.
> `ModernButtonVariant` chỉ có `"primary" | "secondary" | "ghost" | "son" | "straw"`
> (`index.tsx:7`) — **không có** `"danger"`; task này không cần variant nào ngoài `ghost`.

- [ ] **Step 4: Chạy test, xác nhận XANH**

Run: `npx vitest run src/app/teach/components/CourseActionMenu.test.tsx`
Expected: PASS toàn bộ.

- [ ] **Step 5: Commit**

```bash
npx prettier --write src/app/teach/components/CourseActionMenu.tsx src/app/teach/components/CourseActionMenu.test.tsx
git add src/app/teach/components/CourseActionMenu.tsx src/app/teach/components/CourseActionMenu.test.tsx
git commit -m "feat(course-menu): component CourseActionMenu voi dong trang thai (D-330)"
```

---

### Task 4: Ráp vào `CourseEditor`

**Files:**

- Modify: `src/app/teach/components/CourseEditor.tsx` (import; state + fetch; JSX dòng 664-785)
- Test: `src/app/teach/components/CourseEditor.test.tsx` (bổ sung, file đã tồn tại)

**Interfaces:**

- Consumes: `CourseActionMenu`, `CourseOpsSummary` (Task 3); route Task 1.

**Cảnh báo:** `CourseEditor.test.tsx` **đã có sẵn test save-flow flaky** (ghi trong `CLAUDE.md`
§Testing). Nếu thấy test save-flow đỏ mà bạn không đụng gì tới nó, đó là flake có sẵn — **không**
sửa nó trong plan này, chạy lại để xác nhận.

- [ ] **Step 1: Viết test đỏ**

Thêm vào `src/app/teach/components/CourseEditor.test.tsx` (giữ nguyên khuôn mock/render sẵn có của
file — đọc phần đầu file trước rồi mới viết):

```tsx
describe("thanh quản lí khoá (D-330)", () => {
  it("không còn 8 nút phẳng: chứng chỉ/giám sát/sao lưu nằm trong bảng Quản lí khoá", () => {
    renderEditor(); // dùng helper render sẵn có của file này
    expect(screen.getByRole("button", { name: /Quản lí khoá/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Chứng chỉ hoàn thành/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Giám sát/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Sao lưu/ })).not.toBeInTheDocument();
  });

  it("giữ nguyên 4 lối vào dùng hằng ngày ở ngoài thanh", () => {
    renderEditor();
    expect(screen.getByRole("button", { name: /Cài đặt/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Tệp/ })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Sổ điểm/ })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Xem trước/ })).toBeInTheDocument();
  });

  it("mở được hộp thoại sao lưu từ trong bảng", async () => {
    renderEditor();
    await userEvent.click(screen.getByRole("button", { name: /Quản lí khoá/ }));
    await userEvent.click(await screen.findByText("Sao lưu & Khôi phục"));
    expect(await screen.findByRole("heading", { name: /Sao lưu/ })).toBeInTheDocument();
  });

  it("ops-summary hỏng thì thanh vẫn dùng được", async () => {
    // fetch cho ops-summary trả 500 trong mock của test này
    renderEditor({ opsSummaryFails: true });
    await userEvent.click(screen.getByRole("button", { name: /Quản lí khoá/ }));
    expect(await screen.findByText("Thông báo & trợ giảng")).toBeInTheDocument();
  });
});
```

> **Cần đọc trước:** phần đầu `CourseEditor.test.tsx` để biết helper render tên gì và `fetch` được
> mock ra sao. Chỉnh tên helper/tham số cho khớp file thật — **đừng** dựng khuôn mock thứ hai song
> song với khuôn đã có.

- [ ] **Step 2: Chạy test, xác nhận ĐỎ**

Run: `npx vitest run src/app/teach/components/CourseEditor.test.tsx -t "thanh quản lí khoá"`
Expected: FAIL — chưa có nút "Quản lí khoá".

- [ ] **Step 3: Thêm import**

Trong `src/app/teach/components/CourseEditor.tsx`, cạnh `import AttachmentManager from "./AttachmentManager";`
(dòng 93):

```ts
import CourseActionMenu, { type CourseOpsSummary } from "./CourseActionMenu";
```

Trong khối import icons (dòng 54-82): **bỏ** `MedalIcon`, `EyeIcon`, `RestoreIcon` nếu sau khi sửa
JSX không còn chỗ nào dùng (chúng chuyển vào `CourseActionMenu`); **thêm** `PaperclipIcon`.
Chạy `npm run lint` ở Step 7 sẽ chỉ ra icon nào thừa — gỡ đúng những cái đó.

- [ ] **Step 4: Thêm state + fetch**

Ngay sau `const [filesOpen, setFilesOpen] = useState(false);` (dòng 397):

```ts
// Số liệu cho bảng "Quản lí khoá" (D-330). Tải một lần, KHÔNG chặn render:
// thanh vẽ ngay, dòng trạng thái điền sau. Hỏng thì để null — bảng vẫn bấm
// được, chỉ thiếu mấy con số tham khảo.
const [ops, setOps] = useState<CourseOpsSummary | null>(null);
useEffect(() => {
  let alive = true;
  void (async () => {
    try {
      const res = await fetch(`/api/courses/${course.id}/ops-summary`);
      const json = await res.json();
      if (alive && res.ok && json.success) setOps(json.data as CourseOpsSummary);
    } catch {
      // Im lặng có chủ đích: đây là số liệu trang trí cho một cái menu.
    }
  })();
  return () => {
    alive = false;
  };
}, [course.id]);
```

- [ ] **Step 5: Thay JSX thanh**

Thay **toàn bộ** `<Paper variant="outlined">…</Paper>` ở dòng 664-785 bằng:

```tsx
{
  /* ── Thanh quản lí khoá (D-330) ──
            Trước đây là 8 nút ngang hàng ngăn nhau bằng Divider, tự xuống dòng ở
            ~1230px. Nay còn 5: hai việc chạm khi SOẠN bài ở trái, hai lối rời
            khỏi trình soạn ở phải, bốn việc chỉ làm lúc DỰNG khoá gom vào bảng
            CourseActionMenu (ở đó mỗi ô nói luôn trạng thái).
            Tệp KHÔNG bọc `isOwner ?` — route ghi tệp cấp khoá đã cho co-teacher
            ACCEPTED ghi, nên UI phải khớp quyền server. */
}
<Paper
  variant="outlined"
  sx={{
    borderRadius: `${tokens.radius.md}px`,
    p: 0.75,
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    gap: 0.5,
  }}
>
  <ModernButton
    buttonVariant="ghost"
    size="small"
    startIcon={<GearIcon size={18} />}
    onClick={() => setInfoOpen(true)}
  >
    {t("teach.course.settings")}
    {hasAttemptedLeave && changedCount > 0 ? (
      <Box
        component="span"
        sx={{
          ml: 0.75,
          px: 0.5,
          minWidth: 16,
          display: "inline-block",
          textAlign: "center",
          borderRadius: `${tokens.radius.pill}px`,
          bgcolor: "warning.main",
          color: "warning.contrastText",
          fontSize: 10,
          lineHeight: "16px",
        }}
      >
        {changedCount}
      </Box>
    ) : null}
  </ModernButton>

  <ModernButton
    buttonVariant="ghost"
    size="small"
    startIcon={<PaperclipIcon size={18} />}
    onClick={() => setFilesOpen(true)}
  >
    {t("teach.courseMenu.filesCount")}
    {ops && ops.attachments > 0 ? (
      <Box
        component="span"
        sx={{
          ml: 0.75,
          px: 0.5,
          minWidth: 16,
          display: "inline-block",
          textAlign: "center",
          borderRadius: `${tokens.radius.pill}px`,
          bgcolor: "action.selected",
          color: "text.secondary",
          fontSize: 10,
          lineHeight: "16px",
        }}
      >
        {ops.attachments}
      </Box>
    ) : null}
  </ModernButton>

  <Divider orientation="vertical" flexItem sx={{ mx: 0.5, my: 0.5 }} />

  <CourseActionMenu
    isOwner={isOwner}
    summary={ops}
    onOpenClassroom={() => setClassroomOpen(true)}
    onOpenCert={() => setCertOpen(true)}
    onOpenProctor={() => setProctorOpen(true)}
    onOpenBackup={() => setBackupOpen(true)}
  />

  {/* Đẩy hai lối "rời khỏi trình soạn" sang phải. Trên máy hẹp thanh
              wrap thì phần tử này co về 0 và hai nút xuống dòng bình thường. */}
  <Box sx={{ flex: 1, minWidth: 8 }} />

  <ModernButton
    component={Link}
    href={`/teach/classroom/${course.id}/gradebook`}
    buttonVariant="ghost"
    size="small"
    startIcon={<ChartBarIcon size={18} />}
  >
    {t("teach.gradebook.link")}
  </ModernButton>
  <ModernButton
    component={Link}
    href={`/courses/${course.slug}/learn?preview=1`}
    target="_blank"
    buttonVariant="ghost"
    size="small"
    endIcon={<ExternalLinkIcon size={18} />}
  >
    {t("teach.common.preview")}
  </ModernButton>
</Paper>;
```

**KHÔNG đụng vào** bất kỳ `ModernFormDrawer` / `ModernDialog` nào phía dưới (dòng ~1200-1400): các
state `certOpen`/`proctorOpen`/`backupOpen`/`classroomOpen`/`filesOpen`/`infoOpen` giữ nguyên, chỉ
đổi chỗ bấm để bật chúng.

- [ ] **Step 6: Chạy test, xác nhận XANH**

Run: `npx vitest run src/app/teach/components/CourseEditor.test.tsx`
Expected: PASS phần "thanh quản lí khoá". Test save-flow flaky có sẵn nếu đỏ thì chạy lại lần nữa
để xác nhận là flake, không sửa.

- [ ] **Step 7: Lint + build**

```bash
npm run lint
npm run build
```

Expected: cả hai xanh. Lint sẽ báo icon import thừa (`MedalIcon`/`EyeIcon`/`RestoreIcon`) — gỡ
chúng khỏi khối import ở dòng 54-82. Nếu build kêu type lỗi ở route cũ, xoá `.next` rồi build lại.

- [ ] **Step 8: Commit**

```bash
npx prettier --write src/app/teach/components/CourseEditor.tsx src/app/teach/components/CourseEditor.test.tsx
git add src/app/teach/components/CourseEditor.tsx src/app/teach/components/CourseEditor.test.tsx
git commit -m "feat(course-menu): thanh quan li khoa con 5 dieu khien mot dong (D-330)"
```

---

### Task 5: Decision Log

**Files:**

- Modify: `docs/changelogs.html`

- [ ] **Step 1: Append entry**

**KHÔNG đọc cả file** (~100k token). `Edit` phần đuôi `];`, chèn ngay trước nó:

```js
,{ "id":"D-330", "date":"2026-08-05", "decision":"**Thanh quản lí khoá còn 5 điều khiển, 4 mục ít dùng vào bảng `CourseActionMenu`.** Thanh cũ có 8 nút ghost ngang hàng nhau ngăn bằng Divider và tự xuống dòng ở ~1230px. Nay: `Cài đặt` + `Tệp` bên trái (việc chạm khi soạn bài), `Sổ điểm` + `Xem trước` đẩy sang phải (rời khỏi trình soạn), còn `Thông báo & trợ giảng` / `Chứng chỉ` / `Giám sát` / `Sao lưu` gom vào một Popover — mỗi ô kèm **dòng trạng thái** đọc từ route mới `GET /api/courses/[id]/ops-summary`.",
   "notes":"Đổi chác đã cân nhắc: 4 mục kia tốn thêm một cú bấm, đổi lại thanh còn một dòng và trạng thái (bao nhiêu trợ giảng, chứng chỉ bật chưa) hiện ra mà không phải mở từng hộp thoại. Ba ô chỉ-chủ-khoá được ẨN với co-teacher (khớp cách thanh cũ làm) nhưng có dòng giải thích vì sao vắng. CỐ Ý KHÔNG có 'sao lưu gần nhất': `/api/courses/[id]/backup` không ghi gì vào DB và schema không có bảng lịch sử, nên con số đó không tồn tại — muốn có phải thêm cột `Course.lastBackupAt`. Route ops-summary dùng quyền `update course`, đúng mức GET /announcements đang dùng, nên co-teacher ACCEPTED qua được còn student thì không; lỗi khi đếm thông báo nuốt về 0 thay vì 500 vì một cái menu không đáng làm sập trình soạn khoá.",
   "tags":["UI","Teaching"] }
```

- [ ] **Step 2: Commit**

```bash
git add docs/changelogs.html
git commit -m "docs: D-330 thanh quan li khoa gon lai"
```

---

## Nợ kỹ thuật (cố ý để lại)

| Món                                                                 | Vì sao hoãn                                                                                                                                                                                                            |
| ------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Course.lastBackupAt` để ô Sao lưu nói được "gần nhất N ngày trước" | Cần cột mới + ghi trong route backup. Ghi vào DB trong một handler `GET` là mùi code (prefetch cũng kích hoạt) — muốn làm đúng thì tách một `POST /backup/mark` hoặc đổi backup sang POST. Không đáng gộp vào lần này. |
| Bàn phím điều hướng giữa các ô bằng phím mũi tên                    | MUI `Popover` không tự làm roving tabindex như `Menu`. Tab vẫn đi qua đủ 4 ô nên vẫn dùng được bằng bàn phím; nâng lên `MenuList` nếu owner thấy cần.                                                                  |

## Self-review

- **Spec coverage:** thanh 5 điều khiển (Task 4) · bảng có dòng trạng thái (Task 1+3) · lọc theo vai
  (Task 3) · i18n vi+en (Task 2) · Decision Log (Task 5). Mục "sao lưu gần nhất" trong bản thiết kế
  **cố ý bỏ**, đã ghi lý do ở §Bối cảnh và trong D-330.
- **Không placeholder:** mọi step có code thật hoặc lệnh chạy thật. Ba chỗ yêu cầu đọc file trước
  khi viết (`AuthError`, `ModernButton` forwardRef, helper trong `CourseEditor.test.tsx`) đều nói rõ
  đọc gì và phải làm gì với từng kết quả — không để người thi hành tự đoán.
- **Type nhất quán:** `CourseOpsSummary` khai ở Task 3, dùng đúng tên trường ở Task 1 (payload
  route), Task 3 (props) và Task 4 (state `ops`). Sáu trường: `coTeachers`, `announcements`,
  `certEnabled`, `certIssued`, `proctorEnabled`, `attachments`.
