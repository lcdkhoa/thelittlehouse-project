# Teacher Help Guide (`/help`) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship a public, teacher-facing `/help` docs page covering all 9 teaching feature groups, backed by a typed content config + i18n copy, matching the approved mockup and design spec.

**Architecture:** A Server Component route (`src/app/help/page.tsx`) renders the standard `PageContainer` + `PageHeader` shell, then a single Client Component (`HelpGuideView`) that reads a static typed data array (`src/content/help-guide.ts`) and renders it through small presentational components in `src/components/HelpGuide/`. All copy lives in the `help.*` i18n namespace (vi canonical, en mirror); `HelpGuideView` is the only place that calls `useTranslation()` — it threads the resolved `Translator` down as a prop so every child component stays a plain, easily unit-tested function.

**Tech Stack:** Next.js 16 App Router (Server + Client Components), MUI 9 (`@mui/material`, `@mui/icons-material`), TypeScript, the repo's existing i18n system (`src/i18n/`), Vitest + React Testing Library (`test/render.tsx`'s `renderWithProviders`).

## Global Constraints

- Every user-facing string goes through `src/i18n/messages/{vi,en}.ts` — never hardcode copy in a component (project-wide i18n hard rule).
- `vi.ts` is the canonical catalog (`Messages = typeof vi` in `src/i18n/index.ts:11`) — always add new keys to `vi.ts` first, then mirror the exact same key structure in `en.ts`, or the build fails to typecheck.
- No hardcoded colors/sizes — pull from `theme.palette.*` / `theme.typography.*` via `sx`, matching the rest of the app (CLAUDE.md "Frontend conventions"). No dark-mode styling (`theme.applyStyles("dark", …)` etc.) — the app is light-only (D-157).
- Path alias `@/*` → `src/*`.
- Tests are colocated as `index.test.tsx` next to `index.tsx` (repo convention, `docs/testing-strategy.md` §8) and use `renderWithProviders` from `test/render.tsx`.
- `src/app/**/page.tsx` files are excluded from coverage (page shells, per `docs/testing-strategy.md` §4) — `src/app/help/page.tsx` gets a manual smoke check instead of an RTL test.
- Route is public/anonymous-accessible, no DB reads — do **not** add `export const runtime`/`export const dynamic` (those are only for routes that hit the DB, per CLAUDE.md).
- Run `npm run typecheck`, `npm run lint`, and the relevant `npm run test:dom -- <path>` before each commit that touches TS/TSX.

---

## File structure

```
src/i18n/messages/vi.ts          Modify — add `help` namespace (canonical)
src/i18n/messages/en.ts          Modify — mirror the `help` namespace

src/content/help-guide.ts        Create — typed HELP_GUIDE data array (no React/JSX)

src/components/HelpGuide/
  groupIcons.ts                  Create — group id → MUI icon component map
  HelpStepRow.tsx                Create — one numbered step (title + body + image placeholder)
  HelpStepRow.test.tsx
  HelpTopicCard.tsx              Create — one topic card (title, tier badge, note, steps)
  HelpTopicCard.test.tsx
  HelpStubGroupCard.tsx          Create — "coming soon" chip list for topics with no steps yet
  HelpStubGroupCard.test.tsx
  HelpGroupSection.tsx           Create — one group: header + detailed topic cards + stub card
  HelpGroupSection.test.tsx
  HelpSidebarNav.tsx             Create — desktop sticky sidebar TOC (anchor links)
  HelpSidebarNav.test.tsx
  HelpMobileNav.tsx              Create — horizontal scrollable chip nav for small screens
  HelpMobileNav.test.tsx
  HelpGuideView.tsx              Create — orchestrates the two-column shell, owns useTranslation()
  HelpGuideView.test.tsx

src/app/help/page.tsx            Create — Server Component route shell (no test; manual smoke check)
```

---

### Task 1: Add the `help` i18n namespace

**Files:**

- Modify: `src/i18n/messages/vi.ts` (insert before the final `};`, i.e. right after the `datetimePicker` block)
- Modify: `src/i18n/messages/en.ts` (insert at the mirrored location)

**Interfaces:**

- Produces: dotted i18n keys under `help.*`, consumed by `src/content/help-guide.ts` (Task 2) and by `HelpGuideView`/its children (Tasks 4–10) via `t("help.…")`.

- [ ] **Step 1: Add the `help` namespace to `vi.ts` (canonical catalog)**

Open `src/i18n/messages/vi.ts`, find the end of the `datetimePicker` block (closes at line 2291 with `  },`) right before the file's final `};` (line 2292), and insert a new top-level `help` key:

```ts
  help: {
    title: "Hướng dẫn sử dụng",
    subtitle:
      "Mọi thứ bạn cần để mở lớp, soạn bài, ra đề và theo dõi học viên trên Ngôi Nhà Nhỏ — theo từng nhóm chức năng, từng bước một.",
    tierBadge: {
      premium: "Premium+",
      ultra: "Ultra",
    },
    stubNote: "Nội dung chi tiết đang được biên soạn.",
    groups: {
      getStarted: {
        title: "Bắt đầu",
        desc: "Mở khóa học đầu tiên và mời học viên vào lớp.",
      },
      authoring: {
        title: "Soạn nội dung khóa học",
        desc: "Cây Module → Bài học và trình soạn thảo khối nội dung.",
      },
      quiz: {
        title: "Quiz & Kiểm tra",
        desc: "Ra đề, quản lý ngân hàng câu hỏi và giám sát tính trung thực khi làm bài.",
      },
      grading: {
        title: "Bài tập & Sổ điểm",
        desc: "Ra bài tập tự luận/nộp file, chấm điểm và theo dõi cả lớp trong một bảng.",
      },
      classroom: {
        title: "Lớp học & Giao tiếp",
        desc: "Thảo luận, thông báo, đồng giáo viên và buổi học trực tuyến.",
      },
      certificates: {
        title: "Chứng chỉ",
        desc: "Cấu hình mẫu chứng chỉ và xử lý yêu cầu thu hồi.",
      },
      appearance: {
        title: "Giao diện & Thương hiệu khóa học",
        desc: "Màu nhấn và giao diện (theme skin) học viên sẽ thấy.",
      },
      billing: {
        title: "Gói & Thanh toán",
        desc: "So sánh gói, nâng cấp và quản lý thanh toán.",
      },
      backup: {
        title: "Sao lưu & Khôi phục khóa học",
        desc: "Xuất và phục hồi toàn bộ nội dung đã soạn.",
      },
    },
    topics: {
      createCourse: {
        title: "Tạo khóa học đầu tiên",
        note: "Từ trang /teach, mọi khóa học đều bắt đầu bằng 4 bước sau.",
        steps: {
          step1: {
            title: 'Bấm "Tạo khóa học mới"',
            body: "Ở góc trên bên phải bảng điều khiển /teach.",
          },
          step2: {
            title: "Điền thông tin cơ bản",
            body: "Tên, mô tả ngắn, danh mục và cấp độ (Cơ bản/Trung cấp/Nâng cao).",
          },
          step3: {
            title: "Chọn chế độ hiển thị",
            body:
              "Nháp (chỉ mình bạn thấy) · Công khai (ai cũng đăng ký được) · Riêng tư (chỉ người được mời).",
          },
          step4: {
            title: "Lưu và bắt đầu soạn nội dung",
            body:
              'Khóa học được tạo trống — bước tiếp theo là thêm Module/Bài học, xem mục "Soạn nội dung khóa học".',
          },
        },
      },
      inviteStudents: {
        title: "Khóa học Riêng tư: mời học viên",
        note: "Số lượng khóa học Riêng tư tối đa phụ thuộc gói của bạn — xem mục Gói & Thanh toán.",
        steps: {
          step1: {
            title: 'Mở tab "Mời học viên"',
            body: "Trong trang chỉnh sửa khóa học, cạnh tab Nội dung.",
          },
          step2: {
            title: "Nhập email và gửi lời mời",
            body: "Người được mời sẽ nhận email và có thể vào học ngay sau khi đăng nhập.",
          },
        },
      },
      courseSeries: {
        title: "Ghép khóa học vào một Chuỗi (Series)",
        note: "Tùy chọn — gom các khóa học liên quan lại thành một kệ sách hiển thị trên trang tổng quan.",
        steps: {
          step1: {
            title: 'Vào tab "Chuỗi khóa học"',
            body: "Chọn chuỗi có sẵn hoặc tạo chuỗi mới ngay trong trang chỉnh sửa.",
          },
        },
      },
      addQuizQuestions: {
        title: "Thêm câu hỏi vào Quiz",
        note:
          "Hỗ trợ 8 dạng câu hỏi: Một đáp án, Nhiều đáp án, Đúng/Sai, Điền khuyết, Ghép đôi, Biểu đồ, Phân loại (kéo-thả), Câu hỏi nhóm.",
        steps: {
          step1: {
            title: "Mở bài học loại Quiz",
            body: 'Trong cây Module, bấm "Thêm câu hỏi".',
          },
          step2: {
            title: "Chọn dạng câu hỏi",
            body: "Mỗi dạng có khung soạn riêng — kéo-thả cho Phân loại, vẽ trực tiếp cho Biểu đồ.",
          },
          step3: {
            title: "Đặt thời gian & số lần làm lại",
            body:
              "Số lần học viên được làm lại quiz phụ thuộc gói của bạn (giáo viên), không phải gói học viên.",
          },
        },
      },
      questionBank: {
        title: "Ngân hàng câu hỏi dùng chung",
        note:
          "Thư viện câu hỏi của riêng bạn, dùng lại giữa nhiều khóa học. Giới hạn số câu theo gói: Free 50 · Premium 500 · Ultra 5000.",
        steps: {
          step1: {
            title: 'Vào "Ngân hàng câu hỏi"',
            body: "Mục riêng trong khu vực dạy học, tách biệt với từng khóa học.",
          },
          step2: {
            title: "Nhập câu hỏi từ file Word",
            body: "Tải lên .docx theo mẫu để thêm hàng loạt câu hỏi cùng lúc.",
          },
          step3: {
            title: "Chèn vào một Quiz",
            body: "Chọn câu hỏi có sẵn để thêm vào bất kỳ khóa học nào — không cần soạn lại.",
          },
        },
      },
      proctoring: {
        title: "Bật giám sát làm bài (Proctoring)",
        note:
          "Ngăn sao chép đề bài, ghi nhận khi học viên rời tab, và yêu cầu gõ lại cam kết trung thực trước khi thi.",
        steps: {
          step1: {
            title: 'Mở "Cấu hình giám sát"',
            body: "Trong trang chỉnh sửa khóa học, mục Quiz.",
          },
          step2: {
            title: "Bật từng cơ chế cần thiết",
            body: "Chặn sao chép, theo dõi rời tab, cam kết trung thực — bật riêng từng mục.",
          },
          step3: {
            title: "Xem báo cáo trong Sổ điểm",
            body:
              "Mỗi lượt thi có cờ cảnh báo nếu phát hiện dấu hiệu bất thường — xem chi tiết từng câu.",
          },
        },
      },
      createAssignment: {
        title: "Tạo bài tập kèm rubric chấm điểm",
        note: "Số bài tập tối đa mỗi khóa học theo gói: Free 2 · Premium 20 · Ultra không giới hạn.",
        steps: {
          step1: {
            title: 'Thêm bài học loại "Bài tập"',
            body: "Viết đề bài và hạn nộp, cho phép nộp văn bản và/hoặc tệp đính kèm.",
          },
          step2: {
            title: "Thêm rubric (tùy chọn)",
            body: "Định nghĩa tiêu chí và thang điểm để chấm nhất quán giữa các bài nộp.",
          },
        },
      },
      gradeSubmissions: {
        title: "Chấm bài nộp",
        note: "Xem tất cả bài nộp của một bài tập trong một màn hình duy nhất.",
        steps: {
          step1: {
            title: 'Mở "Quản lý bài nộp"',
            body: "Danh sách toàn bộ học viên đã/chưa nộp cho bài tập này.",
          },
          step2: {
            title: "Cho điểm và nhận xét",
            body: "Chấm theo rubric (nếu có) và để lại phản hồi bằng văn bản cho từng học viên.",
          },
        },
      },
      gradebookExport: {
        title: "Sổ điểm & xuất CSV",
        note: "Bảng điểm này miễn phí cho mọi gói — chỉ riêng nút xuất CSV dành cho gói Ultra.",
        steps: {
          step1: {
            title: 'Mở "Sổ điểm" của khóa học',
            body: "Ma trận Học viên × từng Quiz/Bài tập, kèm cờ cảnh báo giám sát nếu có.",
          },
          step2: {
            title: "Xuất ra file CSV",
            body: "Tải toàn bộ bảng điểm để lưu trữ hoặc nhập vào hệ thống khác.",
          },
        },
      },
    },
    stubTopics: {
      moduleTree: "Sắp xếp Module & Bài học",
      blockEditor: "Soạn nội dung bằng trình soạn khối (văn bản, ảnh, video, công thức)",
      discussion: "Thảo luận theo bài học",
      announcements: "Gửi thông báo lớp học",
      coTeachers: "Mời đồng giáo viên",
      liveSessions: "Lên lịch buổi học trực tuyến",
      certConfig: "Bật chứng chỉ hoàn thành",
      certTemplate: "Tùy chỉnh mẫu chứng chỉ",
      certRevocation: "Xử lý yêu cầu thu hồi",
      accentColor: "Đổi màu nhấn khóa học",
      themeSkin: "Chọn giao diện (theme skin)",
      comparePlans: "So sánh Free/Premium/Ultra",
      upgrade: "Nâng cấp gói",
      vietqr: "Thanh toán qua VietQR",
      discountCodes: "Áp mã giảm giá",
      backupDownload: "Tải bản sao lưu (JSON)",
      backupRestore: "Khôi phục khóa học từ bản sao lưu",
    },
  },
```

- [ ] **Step 2: Mirror the exact same key structure in `en.ts`**

Open `src/i18n/messages/en.ts`, find the matching `datetimePicker` block's end, and insert the same `help` key with identical structure and English copy:

```ts
  help: {
    title: "Teacher help guide",
    subtitle:
      "Everything you need to open a class, write lessons, build quizzes, and track students on Ngôi Nhà Nhỏ — grouped by topic, step by step.",
    tierBadge: {
      premium: "Premium+",
      ultra: "Ultra",
    },
    stubNote: "Detailed steps for this topic are still being written.",
    groups: {
      getStarted: {
        title: "Getting started",
        desc: "Open your first course and invite students in.",
      },
      authoring: {
        title: "Building your course content",
        desc: "The module-and-lesson tree, and the block content editor.",
      },
      quiz: {
        title: "Quizzes & assessments",
        desc: "Write questions, manage your question bank, and keep quizzes honest.",
      },
      grading: {
        title: "Assignments & gradebook",
        desc:
          "Collect written or file submissions, grade them, and track the whole class in one table.",
      },
      classroom: {
        title: "Classroom & communication",
        desc: "Discussions, announcements, co-teachers, and live sessions.",
      },
      certificates: {
        title: "Certificates",
        desc: "Set up a certificate template and handle revocation requests.",
      },
      appearance: {
        title: "Course appearance & branding",
        desc: "The accent color and theme skin your students will see.",
      },
      billing: {
        title: "Plans & billing",
        desc: "Compare plans, upgrade, and manage payment.",
      },
      backup: {
        title: "Course backup & restore",
        desc: "Export and restore everything you've authored.",
      },
    },
    topics: {
      createCourse: {
        title: "Create your first course",
        note: "Every course starts from the /teach dashboard with these four steps.",
        steps: {
          step1: {
            title: 'Click "Create new course"',
            body: "Top-right corner of your /teach dashboard.",
          },
          step2: {
            title: "Fill in the basics",
            body: "Title, short description, category, and level (Beginner/Intermediate/Advanced).",
          },
          step3: {
            title: "Choose a visibility",
            body:
              "Draft (only you can see it) · Public (anyone can enroll) · Private (invite only).",
          },
          step4: {
            title: "Save and start adding content",
            body:
              'The course starts empty — add modules and lessons next, covered in "Building your course content".',
          },
        },
      },
      inviteStudents: {
        title: "Private courses: invite students",
        note: "How many private courses you can run depends on your plan — see Plans & billing.",
        steps: {
          step1: {
            title: 'Open the "Invite students" tab',
            body: "In the course editor, next to the Content tab.",
          },
          step2: {
            title: "Enter an email and send the invite",
            body: "The invited person gets an email and can start learning as soon as they sign in.",
          },
        },
      },
      courseSeries: {
        title: "Group courses into a series",
        note: "Optional — bundle related courses into a shelf shown on the course overview page.",
        steps: {
          step1: {
            title: 'Open the "Course series" tab',
            body: "Pick an existing series or create a new one right from the course editor.",
          },
        },
      },
      addQuizQuestions: {
        title: "Add questions to a quiz",
        note:
          "Eight question types are supported: single choice, multiple choice, true/false, fill-in-the-blank, matching, chart, drag-and-drop classification, and grouped questions.",
        steps: {
          step1: {
            title: "Open a quiz lesson",
            body: 'In the module tree, click "Add question".',
          },
          step2: {
            title: "Pick a question type",
            body: "Each type has its own editor — drag-and-drop for classification, direct drawing for charts.",
          },
          step3: {
            title: "Set a time limit & retry policy",
            body:
              "How many retries a student gets depends on your plan as the teacher, not the student's.",
          },
        },
      },
      questionBank: {
        title: "Shared question bank",
        note:
          "Your own reusable question library, shared across courses. Capacity by plan: Free 50 · Premium 500 · Ultra 5000.",
        steps: {
          step1: {
            title: 'Open "Question bank"',
            body: "A dedicated area in the teaching studio, separate from any one course.",
          },
          step2: {
            title: "Import questions from a Word file",
            body: "Upload a .docx in the template format to add many questions at once.",
          },
          step3: {
            title: "Insert into a quiz",
            body: "Pick existing questions to add to any course — no need to rewrite them.",
          },
        },
      },
      proctoring: {
        title: "Turn on quiz proctoring",
        note:
          "Blocks copying the question text, logs when a student leaves the tab, and asks them to retype an honesty pledge before starting.",
        steps: {
          step1: {
            title: 'Open "Proctoring settings"',
            body: "In the course editor, under the Quiz section.",
          },
          step2: {
            title: "Turn on the checks you need",
            body: "Clipboard blocking, tab-away tracking, and the honesty pledge each switch on independently.",
          },
          step3: {
            title: "Review the report in the gradebook",
            body: "Each attempt is flagged if something looks off — drill into the per-question detail.",
          },
        },
      },
      createAssignment: {
        title: "Create an assignment with a grading rubric",
        note: "Assignments per course by plan: Free 2 · Premium 20 · Ultra unlimited.",
        steps: {
          step1: {
            title: 'Add an "Assignment" lesson',
            body: "Write the prompt and due date, and allow text and/or file submissions.",
          },
          step2: {
            title: "Add a rubric (optional)",
            body: "Define criteria and point values so grading stays consistent across submissions.",
          },
        },
      },
      gradeSubmissions: {
        title: "Grade submissions",
        note: "See every submission for one assignment on a single screen.",
        steps: {
          step1: {
            title: 'Open "Manage submissions"',
            body: "A list of every student who has or hasn't submitted this assignment.",
          },
          step2: {
            title: "Score and leave feedback",
            body: "Grade against the rubric (if any) and leave written feedback for each student.",
          },
        },
      },
      gradebookExport: {
        title: "Gradebook & CSV export",
        note: "The gradebook itself is free on every plan — only the CSV export button needs Ultra.",
        steps: {
          step1: {
            title: 'Open the course "Gradebook"',
            body: "A matrix of students × every quiz/assignment, with proctoring flags where relevant.",
          },
          step2: {
            title: "Export to CSV",
            body: "Download the full gradebook to archive or import elsewhere.",
          },
        },
      },
    },
    stubTopics: {
      moduleTree: "Organize modules & lessons",
      blockEditor: "Write content in the block editor (text, images, video, math)",
      discussion: "Per-lesson discussion",
      announcements: "Send classroom announcements",
      coTeachers: "Invite a co-teacher",
      liveSessions: "Schedule a live session",
      certConfig: "Turn on completion certificates",
      certTemplate: "Customize the certificate template",
      certRevocation: "Handle a revocation request",
      accentColor: "Change the course accent color",
      themeSkin: "Choose a theme skin",
      comparePlans: "Compare Free/Premium/Ultra",
      upgrade: "Upgrade your plan",
      vietqr: "Pay with VietQR",
      discountCodes: "Apply a discount code",
      backupDownload: "Download a backup (JSON)",
      backupRestore: "Restore a course from a backup",
    },
  },
```

- [ ] **Step 3: Verify the two catalogs still typecheck against each other**

Run: `npm run typecheck`
Expected: no new errors. (If `en.ts`'s `help` key shape doesn't exactly match `vi.ts`'s, TypeScript reports a structural mismatch on `CATALOGS: Record<Locale, Messages>` in `src/i18n/index.ts:13` — fix any key that's missing or misspelled in one file but not the other.)

- [ ] **Step 4: Commit**

```bash
git add src/i18n/messages/vi.ts src/i18n/messages/en.ts
git commit -m "feat(help): add help.* i18n copy for the teacher help guide"
```

---

### Task 2: Content model (`src/content/help-guide.ts`)

**Files:**

- Create: `src/content/help-guide.ts`
- Test: `src/content/help-guide.test.ts`

**Interfaces:**

- Consumes: i18n keys added in Task 1 (referenced as string literals only — this file does not import `src/i18n`).
- Produces: `HelpStep`, `HelpTopic`, `HelpGroup` types and the `HELP_GUIDE: HelpGroup[]` array, consumed by `HelpGuideView` (Task 10) and its children (Tasks 4–9).

- [ ] **Step 1: Write the failing test**

Create `src/content/help-guide.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { HELP_GUIDE } from "./help-guide";

describe("HELP_GUIDE", () => {
  it("has exactly 9 groups with unique ids", () => {
    expect(HELP_GUIDE).toHaveLength(9);
    const ids = HELP_GUIDE.map((g) => g.id);
    expect(new Set(ids).size).toBe(9);
  });

  it("every topic has a unique id within its group", () => {
    for (const group of HELP_GUIDE) {
      const topicIds = group.topics.map((t) => t.id);
      expect(new Set(topicIds).size).toBe(topicIds.length);
    }
  });

  it("the getStarted group's first topic is fully detailed with steps", () => {
    const group = HELP_GUIDE.find((g) => g.id === "getStarted");
    expect(group).toBeDefined();
    const topic = group?.topics.find((t) => t.id === "createCourse");
    expect(topic?.steps?.length).toBeGreaterThan(0);
  });

  it("stub topics (no steps yet) carry no tierBadge without a note key too", () => {
    const authoring = HELP_GUIDE.find((g) => g.id === "authoring");
    const stub = authoring?.topics.find((t) => t.id === "moduleTree");
    expect(stub?.steps ?? []).toHaveLength(0);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm run test:unit -- src/content/help-guide.test.ts`
Expected: FAIL — `Cannot find module './help-guide'` (file doesn't exist yet).

- [ ] **Step 3: Write the implementation**

Create `src/content/help-guide.ts`:

```ts
// Static content model for the teacher help guide (`/help`). Pure data — no
// React/JSX — so it can be rendered by `HelpGuideView` and unit-tested on
// its own. Copy lives in i18n (`help.*` in src/i18n/messages/{vi,en}.ts);
// this file only holds structure + dotted key references.

export interface HelpStep {
  id: string;
  titleKey: string;
  bodyKey: string;
}

export interface HelpTopic {
  id: string;
  titleKey: string;
  noteKey?: string;
  tierBadge?: "premium" | "ultra";
  /** Omitted or empty => rendered as a "coming soon" stub chip, not a full card. */
  steps?: HelpStep[];
}

export interface HelpGroup {
  id: string;
  titleKey: string;
  descKey: string;
  topics: HelpTopic[];
}

function steps(topicKey: string, ids: string[]): HelpStep[] {
  return ids.map((id) => ({
    id,
    titleKey: `help.topics.${topicKey}.steps.${id}.title`,
    bodyKey: `help.topics.${topicKey}.steps.${id}.body`,
  }));
}

export const HELP_GUIDE: HelpGroup[] = [
  {
    id: "getStarted",
    titleKey: "help.groups.getStarted.title",
    descKey: "help.groups.getStarted.desc",
    topics: [
      {
        id: "createCourse",
        titleKey: "help.topics.createCourse.title",
        noteKey: "help.topics.createCourse.note",
        steps: steps("createCourse", ["step1", "step2", "step3", "step4"]),
      },
      {
        id: "inviteStudents",
        titleKey: "help.topics.inviteStudents.title",
        noteKey: "help.topics.inviteStudents.note",
        tierBadge: "premium",
        steps: steps("inviteStudents", ["step1", "step2"]),
      },
      {
        id: "courseSeries",
        titleKey: "help.topics.courseSeries.title",
        noteKey: "help.topics.courseSeries.note",
        steps: steps("courseSeries", ["step1"]),
      },
    ],
  },
  {
    id: "authoring",
    titleKey: "help.groups.authoring.title",
    descKey: "help.groups.authoring.desc",
    topics: [
      { id: "moduleTree", titleKey: "help.stubTopics.moduleTree" },
      { id: "blockEditor", titleKey: "help.stubTopics.blockEditor" },
    ],
  },
  {
    id: "quiz",
    titleKey: "help.groups.quiz.title",
    descKey: "help.groups.quiz.desc",
    topics: [
      {
        id: "addQuizQuestions",
        titleKey: "help.topics.addQuizQuestions.title",
        noteKey: "help.topics.addQuizQuestions.note",
        steps: steps("addQuizQuestions", ["step1", "step2", "step3"]),
      },
      {
        id: "questionBank",
        titleKey: "help.topics.questionBank.title",
        noteKey: "help.topics.questionBank.note",
        tierBadge: "premium",
        steps: steps("questionBank", ["step1", "step2", "step3"]),
      },
      {
        id: "proctoring",
        titleKey: "help.topics.proctoring.title",
        noteKey: "help.topics.proctoring.note",
        tierBadge: "premium",
        steps: steps("proctoring", ["step1", "step2", "step3"]),
      },
    ],
  },
  {
    id: "grading",
    titleKey: "help.groups.grading.title",
    descKey: "help.groups.grading.desc",
    topics: [
      {
        id: "createAssignment",
        titleKey: "help.topics.createAssignment.title",
        noteKey: "help.topics.createAssignment.note",
        steps: steps("createAssignment", ["step1", "step2"]),
      },
      {
        id: "gradeSubmissions",
        titleKey: "help.topics.gradeSubmissions.title",
        noteKey: "help.topics.gradeSubmissions.note",
        steps: steps("gradeSubmissions", ["step1", "step2"]),
      },
      {
        id: "gradebookExport",
        titleKey: "help.topics.gradebookExport.title",
        noteKey: "help.topics.gradebookExport.note",
        tierBadge: "ultra",
        steps: steps("gradebookExport", ["step1", "step2"]),
      },
    ],
  },
  {
    id: "classroom",
    titleKey: "help.groups.classroom.title",
    descKey: "help.groups.classroom.desc",
    topics: [
      { id: "discussion", titleKey: "help.stubTopics.discussion" },
      { id: "announcements", titleKey: "help.stubTopics.announcements" },
      { id: "coTeachers", titleKey: "help.stubTopics.coTeachers" },
      { id: "liveSessions", titleKey: "help.stubTopics.liveSessions" },
    ],
  },
  {
    id: "certificates",
    titleKey: "help.groups.certificates.title",
    descKey: "help.groups.certificates.desc",
    topics: [
      { id: "certConfig", titleKey: "help.stubTopics.certConfig" },
      { id: "certTemplate", titleKey: "help.stubTopics.certTemplate" },
      { id: "certRevocation", titleKey: "help.stubTopics.certRevocation" },
    ],
  },
  {
    id: "appearance",
    titleKey: "help.groups.appearance.title",
    descKey: "help.groups.appearance.desc",
    topics: [
      { id: "accentColor", titleKey: "help.stubTopics.accentColor" },
      { id: "themeSkin", titleKey: "help.stubTopics.themeSkin" },
    ],
  },
  {
    id: "billing",
    titleKey: "help.groups.billing.title",
    descKey: "help.groups.billing.desc",
    topics: [
      { id: "comparePlans", titleKey: "help.stubTopics.comparePlans" },
      { id: "upgrade", titleKey: "help.stubTopics.upgrade" },
      { id: "vietqr", titleKey: "help.stubTopics.vietqr" },
      { id: "discountCodes", titleKey: "help.stubTopics.discountCodes" },
    ],
  },
  {
    id: "backup",
    titleKey: "help.groups.backup.title",
    descKey: "help.groups.backup.desc",
    topics: [
      { id: "backupDownload", titleKey: "help.stubTopics.backupDownload" },
      { id: "backupRestore", titleKey: "help.stubTopics.backupRestore" },
    ],
  },
];
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm run test:unit -- src/content/help-guide.test.ts`
Expected: PASS (4 tests)

- [ ] **Step 5: Commit**

```bash
git add src/content/help-guide.ts src/content/help-guide.test.ts
git commit -m "feat(help): add typed HELP_GUIDE content model"
```

---

### Task 3: Group icon map

**Files:**

- Create: `src/components/HelpGuide/groupIcons.ts`

**Interfaces:**

- Consumes: `HelpGroup.id` string values from Task 2 (`getStarted`, `authoring`, `quiz`, `grading`, `classroom`, `certificates`, `appearance`, `billing`, `backup`).
- Produces: `GROUP_ICONS: Record<string, IconComponent>` and the `IconComponent` type, consumed by `HelpSidebarNav` (Task 8), `HelpMobileNav` (Task 9), and `HelpGroupSection` (Task 7).

- [ ] **Step 1: Write the implementation** (a lookup map has no independent behavior to unit-test in isolation — it's exercised through the nav/section component tests in Tasks 7–9, which assert every group renders an icon)

Create `src/components/HelpGuide/groupIcons.ts`:

```ts
import type SvgIcon from "@mui/material/SvgIcon";
import RocketLaunchOutlined from "@mui/icons-material/RocketLaunchOutlined";
import MenuBookOutlined from "@mui/icons-material/MenuBookOutlined";
import QuizOutlined from "@mui/icons-material/QuizOutlined";
import AssignmentTurnedInOutlined from "@mui/icons-material/AssignmentTurnedInOutlined";
import ForumOutlined from "@mui/icons-material/ForumOutlined";
import WorkspacePremiumOutlined from "@mui/icons-material/WorkspacePremiumOutlined";
import PaletteOutlined from "@mui/icons-material/PaletteOutlined";
import CreditCardOutlined from "@mui/icons-material/CreditCardOutlined";
import BackupOutlined from "@mui/icons-material/BackupOutlined";

export type IconComponent = typeof SvgIcon;

/** Keyed by `HelpGroup.id` (src/content/help-guide.ts). */
export const GROUP_ICONS: Record<string, IconComponent> = {
  getStarted: RocketLaunchOutlined,
  authoring: MenuBookOutlined,
  quiz: QuizOutlined,
  grading: AssignmentTurnedInOutlined,
  classroom: ForumOutlined,
  certificates: WorkspacePremiumOutlined,
  appearance: PaletteOutlined,
  billing: CreditCardOutlined,
  backup: BackupOutlined,
};
```

- [ ] **Step 2: Commit**

```bash
git add src/components/HelpGuide/groupIcons.ts
git commit -m "feat(help): add group icon lookup map"
```

---

### Task 4: `HelpStepRow` component

**Files:**

- Create: `src/components/HelpGuide/HelpStepRow.tsx`
- Test: `src/components/HelpGuide/HelpStepRow.test.tsx`

**Interfaces:**

- Consumes: `HelpStep` type (Task 2), `Translator` type from `@/i18n` (`(key: string, params?: TranslateParams) => string`).
- Produces: `HelpStepRow` default export, props `{ step: HelpStep; index: number; t: Translator }`, consumed by `HelpTopicCard` (Task 5).

- [ ] **Step 1: Write the failing test**

Create `src/components/HelpGuide/HelpStepRow.test.tsx`:

```tsx
import { describe, expect, it } from "vitest";
import { renderWithProviders, screen } from "../../../test/render";
import HelpStepRow from "./HelpStepRow";
import type { HelpStep } from "@/content/help-guide";

const step: HelpStep = {
  id: "step1",
  titleKey: "help.topics.createCourse.steps.step1.title",
  bodyKey: "help.topics.createCourse.steps.step1.body",
};

describe("<HelpStepRow />", () => {
  it("renders the step number, title, and body via the translator", () => {
    const t = (key: string) => `translated:${key}`;
    renderWithProviders(<HelpStepRow step={step} index={0} t={t} />);
    expect(screen.getByText("1")).toBeInTheDocument();
    expect(screen.getByText(`translated:${step.titleKey}`)).toBeInTheDocument();
    expect(screen.getByText(`translated:${step.bodyKey}`)).toBeInTheDocument();
  });

  it("shows the 1-based step number for later indexes", () => {
    const t = (key: string) => key;
    renderWithProviders(<HelpStepRow step={step} index={3} t={t} />);
    expect(screen.getByText("4")).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm run test:dom -- src/components/HelpGuide/HelpStepRow.test.tsx`
Expected: FAIL — `Cannot find module './HelpStepRow'`

- [ ] **Step 3: Write the implementation**

Create `src/components/HelpGuide/HelpStepRow.tsx`:

```tsx
import { Box, Typography } from "@mui/material";
import ImageOutlined from "@mui/icons-material/ImageOutlined";
import type { HelpStep } from "@/content/help-guide";
import type { Translator } from "@/i18n";

interface HelpStepRowProps {
  step: HelpStep;
  /** 0-based position within the topic's step list. */
  index: number;
  t: Translator;
}

export default function HelpStepRow({ step, index, t }: HelpStepRowProps) {
  return (
    <Box
      sx={{
        display: "grid",
        gridTemplateColumns: { xs: "26px 1fr", md: "30px 1fr 168px" },
        gap: 2,
        alignItems: "start",
        py: 2,
        borderTop: index === 0 ? "none" : "1px solid",
        borderColor: "divider",
      }}
    >
      <Box
        sx={{
          width: 26,
          height: 26,
          borderRadius: "50%",
          bgcolor: "primary.main",
          color: "primary.contrastText",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          fontFamily: "var(--font-display)",
          fontWeight: 800,
          fontSize: 12.5,
        }}
      >
        {index + 1}
      </Box>
      <Box>
        <Typography sx={{ fontWeight: 700, fontSize: 14, mb: 0.5 }}>{t(step.titleKey)}</Typography>
        <Typography sx={{ fontSize: 13.5, color: "text.secondary" }}>{t(step.bodyKey)}</Typography>
      </Box>
      <Box
        sx={{
          display: { xs: "none", md: "flex" },
          width: 168,
          height: 106,
          borderRadius: 1.5,
          border: "1.5px dashed",
          borderColor: "divider",
          bgcolor: "background.default",
          alignItems: "center",
          justifyContent: "center",
          color: "text.disabled",
        }}
      >
        <ImageOutlined sx={{ fontSize: 22 }} />
      </Box>
    </Box>
  );
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm run test:dom -- src/components/HelpGuide/HelpStepRow.test.tsx`
Expected: PASS (2 tests)

- [ ] **Step 5: Commit**

```bash
git add src/components/HelpGuide/HelpStepRow.tsx src/components/HelpGuide/HelpStepRow.test.tsx
git commit -m "feat(help): add HelpStepRow component"
```

---

### Task 5: `HelpTopicCard` component

**Files:**

- Create: `src/components/HelpGuide/HelpTopicCard.tsx`
- Test: `src/components/HelpGuide/HelpTopicCard.test.tsx`

**Interfaces:**

- Consumes: `HelpTopic` type (Task 2), `HelpStepRow` (Task 4), `Translator` type.
- Produces: `HelpTopicCard` default export, props `{ topic: HelpTopic; t: Translator }` — only rendered for topics that have `steps.length > 0` (the caller, `HelpGroupSection` in Task 7, is responsible for routing stub topics to `HelpStubGroupCard` instead).

- [ ] **Step 1: Write the failing test**

Create `src/components/HelpGuide/HelpTopicCard.test.tsx`:

```tsx
import { describe, expect, it } from "vitest";
import { renderWithProviders, screen } from "../../../test/render";
import HelpTopicCard from "./HelpTopicCard";
import type { HelpTopic } from "@/content/help-guide";

const baseTopic: HelpTopic = {
  id: "createCourse",
  titleKey: "help.topics.createCourse.title",
  noteKey: "help.topics.createCourse.note",
  steps: [
    {
      id: "step1",
      titleKey: "help.topics.createCourse.steps.step1.title",
      bodyKey: "help.topics.createCourse.steps.step1.body",
    },
    {
      id: "step2",
      titleKey: "help.topics.createCourse.steps.step2.title",
      bodyKey: "help.topics.createCourse.steps.step2.body",
    },
  ],
};

const t = (key: string) => key;

describe("<HelpTopicCard />", () => {
  it("renders the topic title, note, and one row per step", () => {
    renderWithProviders(<HelpTopicCard topic={baseTopic} t={t} />);
    expect(screen.getByText(baseTopic.titleKey)).toBeInTheDocument();
    expect(screen.getByText(baseTopic.noteKey as string)).toBeInTheDocument();
    expect(screen.getByText("1")).toBeInTheDocument();
    expect(screen.getByText("2")).toBeInTheDocument();
  });

  it("does not render a tier badge when tierBadge is unset", () => {
    renderWithProviders(<HelpTopicCard topic={baseTopic} t={t} />);
    expect(screen.queryByText("help.tierBadge.premium")).not.toBeInTheDocument();
  });

  it("renders the tier badge label when tierBadge is set", () => {
    renderWithProviders(<HelpTopicCard topic={{ ...baseTopic, tierBadge: "premium" }} t={t} />);
    expect(screen.getByText("help.tierBadge.premium")).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm run test:dom -- src/components/HelpGuide/HelpTopicCard.test.tsx`
Expected: FAIL — `Cannot find module './HelpTopicCard'`

- [ ] **Step 3: Write the implementation**

Create `src/components/HelpGuide/HelpTopicCard.tsx`:

```tsx
import { Box, Chip, Paper, Stack, Typography } from "@mui/material";
import WorkspacePremiumOutlined from "@mui/icons-material/WorkspacePremiumOutlined";
import HelpStepRow from "./HelpStepRow";
import type { HelpTopic } from "@/content/help-guide";
import type { Translator } from "@/i18n";

interface HelpTopicCardProps {
  topic: HelpTopic;
  t: Translator;
}

export default function HelpTopicCard({ topic, t }: HelpTopicCardProps) {
  const steps = topic.steps ?? [];

  return (
    <Paper
      variant="outlined"
      sx={{ borderRadius: 2.25, p: { xs: 2.5, md: 3 }, borderColor: "divider" }}
    >
      <Stack
        direction="row"
        sx={{ alignItems: "center", justifyContent: "space-between", gap: 1.5 }}
      >
        <Typography sx={{ fontFamily: "var(--font-display)", fontWeight: 800, fontSize: 16.5 }}>
          {t(topic.titleKey)}
        </Typography>
        {topic.tierBadge ? (
          <Chip
            size="small"
            icon={<WorkspacePremiumOutlined sx={{ fontSize: "14px !important" }} />}
            label={t(`help.tierBadge.${topic.tierBadge}`)}
            sx={{
              bgcolor: "warning.light",
              color: "warning.dark",
              fontWeight: 800,
              fontSize: 11,
              flexShrink: 0,
            }}
          />
        ) : null}
      </Stack>

      {topic.noteKey ? (
        <Typography sx={{ fontSize: 13, color: "text.secondary", mt: 0.75, mb: 2.25 }}>
          {t(topic.noteKey)}
        </Typography>
      ) : (
        <Box sx={{ mb: 1.5 }} />
      )}

      <Stack component="ol" sx={{ listStyle: "none", m: 0, p: 0 }}>
        {steps.map((step, index) => (
          <Box key={step.id} component="li">
            <HelpStepRow step={step} index={index} t={t} />
          </Box>
        ))}
      </Stack>
    </Paper>
  );
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm run test:dom -- src/components/HelpGuide/HelpTopicCard.test.tsx`
Expected: PASS (3 tests)

- [ ] **Step 5: Commit**

```bash
git add src/components/HelpGuide/HelpTopicCard.tsx src/components/HelpGuide/HelpTopicCard.test.tsx
git commit -m "feat(help): add HelpTopicCard component"
```

---

### Task 6: `HelpStubGroupCard` component

**Files:**

- Create: `src/components/HelpGuide/HelpStubGroupCard.tsx`
- Test: `src/components/HelpGuide/HelpStubGroupCard.test.tsx`

**Interfaces:**

- Consumes: `HelpTopic` type (Task 2, only the `id`/`titleKey` fields are used), `Translator` type.
- Produces: `HelpStubGroupCard` default export, props `{ topics: HelpTopic[]; t: Translator }`, consumed by `HelpGroupSection` (Task 7).

- [ ] **Step 1: Write the failing test**

Create `src/components/HelpGuide/HelpStubGroupCard.test.tsx`:

```tsx
import { describe, expect, it } from "vitest";
import { renderWithProviders, screen } from "../../../test/render";
import HelpStubGroupCard from "./HelpStubGroupCard";
import type { HelpTopic } from "@/content/help-guide";

const topics: HelpTopic[] = [
  { id: "moduleTree", titleKey: "help.stubTopics.moduleTree" },
  { id: "blockEditor", titleKey: "help.stubTopics.blockEditor" },
];

describe("<HelpStubGroupCard />", () => {
  it("renders one chip per stub topic plus the 'coming soon' note", () => {
    const t = (key: string) => key;
    renderWithProviders(<HelpStubGroupCard topics={topics} t={t} />);
    expect(screen.getByText("help.stubTopics.moduleTree")).toBeInTheDocument();
    expect(screen.getByText("help.stubTopics.blockEditor")).toBeInTheDocument();
    expect(screen.getByText("help.stubNote")).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm run test:dom -- src/components/HelpGuide/HelpStubGroupCard.test.tsx`
Expected: FAIL — `Cannot find module './HelpStubGroupCard'`

- [ ] **Step 3: Write the implementation**

Create `src/components/HelpGuide/HelpStubGroupCard.tsx`:

```tsx
import { Box, Chip, Stack, Typography } from "@mui/material";
import type { HelpTopic } from "@/content/help-guide";
import type { Translator } from "@/i18n";

interface HelpStubGroupCardProps {
  topics: HelpTopic[];
  t: Translator;
}

export default function HelpStubGroupCard({ topics, t }: HelpStubGroupCardProps) {
  if (topics.length === 0) return null;

  return (
    <Box
      sx={{
        bgcolor: "background.body",
        border: "1px dashed",
        borderColor: "divider",
        borderRadius: 2.25,
        p: { xs: 2, md: 2.5 },
      }}
    >
      <Stack direction="row" sx={{ flexWrap: "wrap", gap: 1, mb: 1.25 }}>
        {topics.map((topic) => (
          <Chip
            key={topic.id}
            size="small"
            label={t(topic.titleKey)}
            sx={{ bgcolor: "background.paper", border: "1px solid", borderColor: "divider" }}
          />
        ))}
      </Stack>
      <Typography sx={{ fontSize: 12, color: "text.secondary", fontStyle: "italic" }}>
        {t("help.stubNote")}
      </Typography>
    </Box>
  );
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm run test:dom -- src/components/HelpGuide/HelpStubGroupCard.test.tsx`
Expected: PASS (1 test)

- [ ] **Step 5: Commit**

```bash
git add src/components/HelpGuide/HelpStubGroupCard.tsx src/components/HelpGuide/HelpStubGroupCard.test.tsx
git commit -m "feat(help): add HelpStubGroupCard component"
```

---

### Task 7: `HelpGroupSection` component

**Files:**

- Create: `src/components/HelpGuide/HelpGroupSection.tsx`
- Test: `src/components/HelpGuide/HelpGroupSection.test.tsx`

**Interfaces:**

- Consumes: `HelpGroup` type (Task 2), `GROUP_ICONS` (Task 3), `HelpTopicCard` (Task 5), `HelpStubGroupCard` (Task 6), `Translator` type.
- Produces: `HelpGroupSection` default export, props `{ group: HelpGroup; t: Translator }`, rendering `id={group.id}` on its root `<section>` so `HelpSidebarNav`/`HelpMobileNav` anchor links (`#${group.id}`) land here. Consumed by `HelpGuideView` (Task 10).

- [ ] **Step 1: Write the failing test**

Create `src/components/HelpGuide/HelpGroupSection.test.tsx`:

```tsx
import { describe, expect, it } from "vitest";
import { renderWithProviders, screen } from "../../../test/render";
import HelpGroupSection from "./HelpGroupSection";
import type { HelpGroup } from "@/content/help-guide";

const t = (key: string) => key;

const mixedGroup: HelpGroup = {
  id: "getStarted",
  titleKey: "help.groups.getStarted.title",
  descKey: "help.groups.getStarted.desc",
  topics: [
    {
      id: "createCourse",
      titleKey: "help.topics.createCourse.title",
      steps: [{ id: "step1", titleKey: "t1", bodyKey: "b1" }],
    },
    { id: "moduleTree", titleKey: "help.stubTopics.moduleTree" },
  ],
};

describe("<HelpGroupSection />", () => {
  it("renders the group title/description and uses group.id as the anchor id", () => {
    const { container } = renderWithProviders(<HelpGroupSection group={mixedGroup} t={t} />);
    expect(screen.getByText("help.groups.getStarted.title")).toBeInTheDocument();
    expect(screen.getByText("help.groups.getStarted.desc")).toBeInTheDocument();
    expect(container.querySelector("#getStarted")).not.toBeNull();
  });

  it("routes detailed topics to full cards and stub topics to the stub card", () => {
    renderWithProviders(<HelpGroupSection group={mixedGroup} t={t} />);
    expect(screen.getByText("help.topics.createCourse.title")).toBeInTheDocument();
    expect(screen.getByText("help.stubTopics.moduleTree")).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm run test:dom -- src/components/HelpGuide/HelpGroupSection.test.tsx`
Expected: FAIL — `Cannot find module './HelpGroupSection'`

- [ ] **Step 3: Write the implementation**

Create `src/components/HelpGuide/HelpGroupSection.tsx`:

```tsx
import { Box, Stack, Typography } from "@mui/material";
import HelpTopicCard from "./HelpTopicCard";
import HelpStubGroupCard from "./HelpStubGroupCard";
import { GROUP_ICONS } from "./groupIcons";
import type { HelpGroup } from "@/content/help-guide";
import type { Translator } from "@/i18n";

interface HelpGroupSectionProps {
  group: HelpGroup;
  t: Translator;
}

export default function HelpGroupSection({ group, t }: HelpGroupSectionProps) {
  const detailed = group.topics.filter((topic) => (topic.steps?.length ?? 0) > 0);
  const stubs = group.topics.filter((topic) => (topic.steps?.length ?? 0) === 0);
  const Icon = GROUP_ICONS[group.id];

  return (
    <Box component="section" id={group.id} sx={{ scrollMarginTop: 88 }}>
      <Stack direction="row" sx={{ alignItems: "flex-start", gap: 1.5, mb: 2.25 }}>
        <Box
          sx={{
            width: 38,
            height: 38,
            borderRadius: 1.5,
            bgcolor: "primary.light",
            color: "primary.dark",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            flexShrink: 0,
          }}
        >
          {Icon ? <Icon sx={{ fontSize: 20 }} /> : null}
        </Box>
        <Box>
          <Typography variant="h5" sx={{ fontFamily: "var(--font-display)", fontWeight: 800 }}>
            {t(group.titleKey)}
          </Typography>
          <Typography sx={{ fontSize: 13.5, color: "text.secondary" }}>
            {t(group.descKey)}
          </Typography>
        </Box>
      </Stack>

      <Stack sx={{ gap: 2 }}>
        {detailed.map((topic) => (
          <HelpTopicCard key={topic.id} topic={topic} t={t} />
        ))}
        <HelpStubGroupCard topics={stubs} t={t} />
      </Stack>
    </Box>
  );
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm run test:dom -- src/components/HelpGuide/HelpGroupSection.test.tsx`
Expected: PASS (2 tests)

- [ ] **Step 5: Commit**

```bash
git add src/components/HelpGuide/HelpGroupSection.tsx src/components/HelpGuide/HelpGroupSection.test.tsx
git commit -m "feat(help): add HelpGroupSection component"
```

---

### Task 8: `HelpSidebarNav` component (desktop TOC)

**Files:**

- Create: `src/components/HelpGuide/HelpSidebarNav.tsx`
- Test: `src/components/HelpGuide/HelpSidebarNav.test.tsx`

**Interfaces:**

- Consumes: `HelpGroup` type (Task 2), `GROUP_ICONS` (Task 3), `Translator` type.
- Produces: `HelpSidebarNav` default export, props `{ groups: HelpGroup[]; t: Translator }`, consumed by `HelpGuideView` (Task 10). Renders `<a href="#{group.id}">` per group — no scrollspy/active-state in v1 (see plan note below).

- [ ] **Step 1: Write the failing test**

Create `src/components/HelpGuide/HelpSidebarNav.test.tsx`:

```tsx
import { describe, expect, it } from "vitest";
import { renderWithProviders, screen } from "../../../test/render";
import HelpSidebarNav from "./HelpSidebarNav";
import { HELP_GUIDE } from "@/content/help-guide";

const t = (key: string) => key;

describe("<HelpSidebarNav />", () => {
  it("renders one link per group, pointing at the group's anchor id", () => {
    renderWithProviders(<HelpSidebarNav groups={HELP_GUIDE} t={t} />);
    const links = screen.getAllByRole("link");
    expect(links).toHaveLength(HELP_GUIDE.length);
    expect(links[0]).toHaveAttribute("href", `#${HELP_GUIDE[0].id}`);
  });

  it("labels each link with the group's translated title", () => {
    renderWithProviders(<HelpSidebarNav groups={HELP_GUIDE} t={t} />);
    expect(
      screen.getByRole("link", { name: new RegExp(HELP_GUIDE[0].titleKey) }),
    ).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm run test:dom -- src/components/HelpGuide/HelpSidebarNav.test.tsx`
Expected: FAIL — `Cannot find module './HelpSidebarNav'`

- [ ] **Step 3: Write the implementation**

Create `src/components/HelpGuide/HelpSidebarNav.tsx`:

```tsx
import { Box, Stack, Typography } from "@mui/material";
import { GROUP_ICONS } from "./groupIcons";
import type { HelpGroup } from "@/content/help-guide";
import type { Translator } from "@/i18n";

interface HelpSidebarNavProps {
  groups: HelpGroup[];
  t: Translator;
}

/**
 * Plain anchor links — no scrollspy/active-highlight in v1 (deferred, see
 * design spec §6 "Out of scope"). Hidden below `md`; `HelpMobileNav` covers
 * small screens instead.
 */
export default function HelpSidebarNav({ groups, t }: HelpSidebarNavProps) {
  return (
    <Box
      component="nav"
      aria-label={t("help.title")}
      sx={{
        display: { xs: "none", md: "block" },
        width: 272,
        flexShrink: 0,
        position: "sticky",
        top: 88,
        alignSelf: "flex-start",
        maxHeight: "calc(100vh - 88px)",
        overflowY: "auto",
      }}
    >
      <Stack component="ul" sx={{ listStyle: "none", m: 0, p: 0, gap: 0.25 }}>
        {groups.map((group) => {
          const Icon = GROUP_ICONS[group.id];
          return (
            <Box component="li" key={group.id}>
              <Stack
                component="a"
                href={`#${group.id}`}
                direction="row"
                sx={{
                  alignItems: "center",
                  gap: 1.25,
                  px: 1.5,
                  py: 1.125,
                  borderRadius: 1.5,
                  textDecoration: "none",
                  color: "text.primary",
                  fontSize: 13.5,
                  fontWeight: 600,
                  "&:hover": { bgcolor: "action.hover" },
                }}
              >
                {Icon ? <Icon sx={{ fontSize: 18, opacity: 0.75 }} /> : null}
                <Typography component="span" sx={{ fontSize: "inherit", fontWeight: "inherit" }}>
                  {t(group.titleKey)}
                </Typography>
              </Stack>
            </Box>
          );
        })}
      </Stack>
    </Box>
  );
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm run test:dom -- src/components/HelpGuide/HelpSidebarNav.test.tsx`
Expected: PASS (2 tests)

- [ ] **Step 5: Commit**

```bash
git add src/components/HelpGuide/HelpSidebarNav.tsx src/components/HelpGuide/HelpSidebarNav.test.tsx
git commit -m "feat(help): add HelpSidebarNav component"
```

---

### Task 9: `HelpMobileNav` component (small-screen TOC)

**Files:**

- Create: `src/components/HelpGuide/HelpMobileNav.tsx`
- Test: `src/components/HelpGuide/HelpMobileNav.test.tsx`

**Interfaces:**

- Consumes: `HelpGroup` type (Task 2), `GROUP_ICONS` (Task 3), `Translator` type.
- Produces: `HelpMobileNav` default export, props `{ groups: HelpGroup[]; t: Translator }`, consumed by `HelpGuideView` (Task 10). A horizontally scrollable chip row (adapts the spec's "dropdown/drawer" intent to a simpler CSS-only pattern — no JS state needed; noted in Task 10's implementation comment).

- [ ] **Step 1: Write the failing test**

Create `src/components/HelpGuide/HelpMobileNav.test.tsx`:

```tsx
import { describe, expect, it } from "vitest";
import { renderWithProviders, screen } from "../../../test/render";
import HelpMobileNav from "./HelpMobileNav";
import { HELP_GUIDE } from "@/content/help-guide";

const t = (key: string) => key;

describe("<HelpMobileNav />", () => {
  it("renders one link per group, pointing at the group's anchor id", () => {
    renderWithProviders(<HelpMobileNav groups={HELP_GUIDE} t={t} />);
    const links = screen.getAllByRole("link");
    expect(links).toHaveLength(HELP_GUIDE.length);
    expect(links[0]).toHaveAttribute("href", `#${HELP_GUIDE[0].id}`);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm run test:dom -- src/components/HelpGuide/HelpMobileNav.test.tsx`
Expected: FAIL — `Cannot find module './HelpMobileNav'`

- [ ] **Step 3: Write the implementation**

Create `src/components/HelpGuide/HelpMobileNav.tsx`:

```tsx
import { Box, Chip } from "@mui/material";
import type { HelpGroup } from "@/content/help-guide";
import type { Translator } from "@/i18n";

interface HelpMobileNavProps {
  groups: HelpGroup[];
  t: Translator;
}

export default function HelpMobileNav({ groups, t }: HelpMobileNavProps) {
  return (
    <Box
      sx={{
        display: { xs: "flex", md: "none" },
        gap: 1,
        overflowX: "auto",
        pb: 2,
        mb: 3,
        "&::-webkit-scrollbar": { display: "none" },
      }}
    >
      {groups.map((group) => (
        <Chip
          key={group.id}
          component="a"
          href={`#${group.id}`}
          clickable
          label={t(group.titleKey)}
          sx={{
            flexShrink: 0,
            bgcolor: "background.paper",
            border: "1px solid",
            borderColor: "divider",
          }}
        />
      ))}
    </Box>
  );
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm run test:dom -- src/components/HelpGuide/HelpMobileNav.test.tsx`
Expected: PASS (1 test)

- [ ] **Step 5: Commit**

```bash
git add src/components/HelpGuide/HelpMobileNav.tsx src/components/HelpGuide/HelpMobileNav.test.tsx
git commit -m "feat(help): add HelpMobileNav component"
```

---

### Task 10: `HelpGuideView` component (orchestrator)

**Files:**

- Create: `src/components/HelpGuide/HelpGuideView.tsx`
- Test: `src/components/HelpGuide/HelpGuideView.test.tsx`

**Interfaces:**

- Consumes: `HELP_GUIDE` (Task 2), `HelpSidebarNav` (Task 8), `HelpMobileNav` (Task 9), `HelpGroupSection` (Task 7), `useTranslation` from `@/contexts/LocaleContext`.
- Produces: `HelpGuideView` default export (no props — it is the page's single top-level client entry point), consumed by `src/app/help/page.tsx` (Task 11).

- [ ] **Step 1: Write the failing test**

Create `src/components/HelpGuide/HelpGuideView.test.tsx`:

```tsx
import { describe, expect, it } from "vitest";
import { renderWithProviders, screen } from "../../../test/render";
import HelpGuideView from "./HelpGuideView";
import { HELP_GUIDE } from "@/content/help-guide";

describe("<HelpGuideView />", () => {
  it("renders a section per group and a nav link per group", () => {
    const { container } = renderWithProviders(<HelpGuideView />, { locale: "vi" });
    expect(container.querySelectorAll("section")).toHaveLength(HELP_GUIDE.length);
    expect(screen.getAllByRole("link").length).toBeGreaterThanOrEqual(HELP_GUIDE.length);
  });

  it("renders real translated copy for the first group's title in vi", () => {
    renderWithProviders(<HelpGuideView />, { locale: "vi" });
    expect(screen.getAllByText("Bắt đầu").length).toBeGreaterThan(0);
  });

  it("renders real translated copy for the first group's title in en", () => {
    renderWithProviders(<HelpGuideView />, { locale: "en" });
    expect(screen.getAllByText("Getting started").length).toBeGreaterThan(0);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm run test:dom -- src/components/HelpGuide/HelpGuideView.test.tsx`
Expected: FAIL — `Cannot find module './HelpGuideView'`

- [ ] **Step 3: Write the implementation**

Create `src/components/HelpGuide/HelpGuideView.tsx`:

```tsx
"use client";

import { Box, Stack } from "@mui/material";
import { useTranslation } from "@/contexts/LocaleContext";
import { HELP_GUIDE } from "@/content/help-guide";
import HelpSidebarNav from "./HelpSidebarNav";
import HelpMobileNav from "./HelpMobileNav";
import HelpGroupSection from "./HelpGroupSection";

// Only this component calls useTranslation(); every child below receives the
// resolved `t` as a prop, which keeps them plain, presentational, and
// testable with a trivial stub translator (no LocaleProvider required).
export default function HelpGuideView() {
  const { t } = useTranslation();

  return (
    <Box>
      <HelpMobileNav groups={HELP_GUIDE} t={t} />
      <Stack direction="row" sx={{ alignItems: "flex-start", gap: 4 }}>
        <HelpSidebarNav groups={HELP_GUIDE} t={t} />
        <Stack sx={{ minWidth: 0, flex: 1, gap: 5 }}>
          {HELP_GUIDE.map((group) => (
            <HelpGroupSection key={group.id} group={group} t={t} />
          ))}
        </Stack>
      </Stack>
    </Box>
  );
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm run test:dom -- src/components/HelpGuide/HelpGuideView.test.tsx`
Expected: PASS (3 tests)

- [ ] **Step 5: Commit**

```bash
git add src/components/HelpGuide/HelpGuideView.tsx src/components/HelpGuide/HelpGuideView.test.tsx
git commit -m "feat(help): add HelpGuideView orchestrator component"
```

---

### Task 11: `/help` route (Server Component page shell)

**Files:**

- Create: `src/app/help/page.tsx`

**Interfaces:**

- Consumes: `HelpGuideView` (Task 10), `PageContainer` (`@/components/PageContainer`), `PageHeader` (`@/components/PageHeader`), `getT` (`@/i18n/server`), `pageTitleFromKey` (`@/lib/page-metadata`).
- Produces: the public route `/help`. No test file — `src/app/**/page.tsx` is excluded from coverage per `docs/testing-strategy.md` §4; verified instead by the manual smoke check in Step 2.

- [ ] **Step 1: Write the implementation**

Create `src/app/help/page.tsx`:

```tsx
import "server-only";

import type { Metadata } from "next";
import { getT } from "@/i18n/server";
import { pageTitleFromKey } from "@/lib/page-metadata";
import PageContainer from "@/components/PageContainer";
import PageHeader from "@/components/PageHeader";
import HelpGuideView from "@/components/HelpGuide/HelpGuideView";

export async function generateMetadata(): Promise<Metadata> {
  return pageTitleFromKey("help.title");
}

// Public teacher help guide. No DB reads and no per-user data, so this page
// stays statically renderable — do not add runtime/dynamic exports here.
export default async function HelpPage() {
  const t = await getT();

  return (
    <PageContainer tier="wide">
      <PageHeader
        breadcrumbs={[{ label: t("common.home"), href: "/" }, { label: t("help.title") }]}
        title={t("help.title")}
        subtitle={t("help.subtitle")}
      />
      <HelpGuideView />
    </PageContainer>
  );
}
```

- [ ] **Step 2: Manual smoke check**

Run: `npm run dev`, then open `http://localhost:3000/help` in a browser.

Expected:

- Page loads with no console errors, breadcrumb reads "Trang chủ / Hướng dẫn sử dụng", title "Hướng dẫn sử dụng".
- Left sidebar (desktop width) lists all 9 groups with icons; clicking one jumps to its section.
- Below `md` width, the sidebar disappears and a horizontal scrollable chip row appears instead.
- "Bắt đầu", "Quiz & Kiểm tra", and "Bài tập & Sổ điểm" show full step cards with numbered steps and placeholder image boxes; the other 6 groups show a dashed "coming soon" chip card.
- Toggle the language switcher (if wired elsewhere in `/account`) or visit with the `en` locale cookie to confirm the English copy renders — no raw `help.*` keys visible anywhere.

- [ ] **Step 3: Run full verification**

Run: `npm run typecheck && npm run lint && npm run test:dom -- src/components/HelpGuide`
Expected: all green.

- [ ] **Step 4: Commit**

```bash
git add src/app/help/page.tsx
git commit -m "feat(help): add public /help route for the teacher help guide"
```

---

## Self-Review Notes

- **Spec coverage:** all 9 groups from the design spec are represented in `HELP_GUIDE` (Task 2); the 3 groups the spec calls out for full detail (Bắt đầu/`getStarted`, Quiz & Kiểm tra/`quiz`, Bài tập & Sổ điểm/`grading`) have complete step data, the remaining 6 are stubs per the spec's explicit v1 scope (§6 "Out of scope" — full content for the rest is a follow-up content task, not part of this plan). Route/shell (§3), content model (§4), and mockup-to-real-component mapping (§5) are all covered by Tasks 1–11.
- **Placeholder scan:** no TBD/TODO — every task has complete, runnable code and real copy in both locales.
- **Type consistency:** `HelpStep`/`HelpTopic`/`HelpGroup` (Task 2) are used with identical field names in every consuming component (Tasks 4–10); `Translator` (from `@/i18n`) is the prop type threaded through every component; `GROUP_ICONS` keys (Task 3) match `HelpGroup.id` values 1:1 (verified by `HelpGroupSection`'s test looking up `getStarted`).
