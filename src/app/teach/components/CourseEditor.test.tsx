import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../../../../test/render";
import { openCourseInfo, openSettingsMenu } from "./courseEditorTestUtils";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import type { SafeCourseDetail } from "@/utils/get-course";
import type { LessonReadiness } from "@/utils/get-course-readiness";
import CourseEditor from "./CourseEditor";

// `useRouter` comes from nextjs-toploader/app (not next/navigation, which
// test/setup mocks) — stub it here.
vi.mock("nextjs-toploader/app", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), back: vi.fn() }),
}));

// A transitive import (CertAnchorEditor) pulls pdfjs-dist, whose module top-level
// touches DOMMatrix (absent in jsdom). The cert drawer is closed here, so stub it.
vi.mock("pdfjs-dist", () => ({ getDocument: vi.fn(), GlobalWorkerOptions: {}, version: "test" }));

// The editor tree pulls plan entitlements (VisibilitySelector / ModuleDialog);
// those hooks throw without an EntitlementProvider. Stub the context — it is an
// infrastructure dependency, not the surface under test.
vi.mock("@/contexts/EntitlementContext", () => ({
  useEntitlements: () => ({
    planKey: "free",
    isAdmin: false,
    has: () => true,
    valueOf: () => undefined,
    requiredPlanFor: () => null,
    openUpgrade: vi.fn(),
  }),
  useFeature: () => ({ allowed: true, requiredPlan: null }),
  useLimit: () => 999,
  useFeatureValue: () => "",
  EntitlementProvider: ({ children }: { children: ReactNode }) => <>{children}</>,
}));
// The module access-lock gate (canLock) resolves on the course OWNER's tier
// via useOwnerFeature (D-203/BUG#5) — keep it unlocked here too, matching this
// file's blanket-allowed useFeature stub.
vi.mock("@/contexts/OwnerEntitlementContext", () => ({
  useOwnerFeature: () => true,
}));

const withSnackbar = (node: ReactNode) => <SnackbarProvider>{node}</SnackbarProvider>;

function courseFixture(overrides: Record<string, unknown> = {}): SafeCourseDetail {
  return {
    id: "c1",
    title: "Đại số 10",
    slug: "dai-so-10",
    excerpt: "",
    description: null,
    coverImage: null,
    coverPosition: null,
    categoryId: null,
    level: "BEGINNER",
    tags: [],
    visibility: "DRAFT",
    ownerId: null,
    accentKey: null,
    outcomes: [],
    seriesId: null,
    seriesOrder: 0,
    modules: [],
    ...overrides,
  } as unknown as SafeCourseDetail;
}

function renderEditor(
  course: SafeCourseDetail,
  readiness: LessonReadiness | null = null,
  initialShareToken: string | null = null,
) {
  return renderWithProviders(
    withSnackbar(
      <CourseEditor
        course={course}
        readiness={readiness}
        categories={[]}
        initialShareToken={initialShareToken}
      />,
    ),
    { locale: "en" },
  );
}

describe("CourseEditor masthead (Batch B)", () => {
  it("renders the course title in the author bar without old eyebrow", () => {
    renderEditor(courseFixture());
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Đại số 10");
    expect(screen.queryByText("Course builder")).not.toBeInTheDocument();
  });

  it("enables Publish for a draft course owned by the viewer", () => {
    renderEditor(courseFixture({ visibility: "DRAFT", ownerId: null }));
    expect(screen.getByRole("button", { name: "Publish course" })).toBeInTheDocument();
  });

  it("shows no Publish button for an already-public course", () => {
    renderEditor(courseFixture({ visibility: "PUBLIC", ownerId: null }));
    expect(screen.queryByRole("button", { name: "Publish course" })).not.toBeInTheDocument();
  });

  it("shows no Publish button when the viewer does not own the draft", () => {
    renderEditor(courseFixture({ visibility: "DRAFT", ownerId: "someone-else" }));
    expect(screen.queryByRole("button", { name: "Publish course" })).not.toBeInTheDocument();
  });
});

describe("CourseEditor action bar (Batch B)", () => {
  it("renders the structural + external action entry points", () => {
    renderEditor(courseFixture({ ownerId: null }));
    expect(screen.getByRole("button", { name: "Settings" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "View as student" })).toBeInTheDocument();
    openSettingsMenu();
    expect(screen.getByText(/Course files/)).toBeInTheDocument();
  });

  it("has NO gradebook entry — the gradebook lives in the classroom, not the course editor (D-406)", () => {
    renderEditor(courseFixture({ ownerId: null }));
    expect(screen.queryByRole("link", { name: "Gradebook" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Gradebook" })).not.toBeInTheDocument();
  });

  it("opens the course details drawer from the Settings action", async () => {
    renderEditor(courseFixture({ ownerId: null }));
    expect(screen.queryByRole("heading", { name: "Course settings" })).not.toBeInTheDocument();
    openCourseInfo();
    expect(await screen.findByRole("heading", { name: "Course settings" })).toBeInTheDocument();
  });
});

const moduleFixture = (modOverrides: Record<string, unknown> = {}) =>
  courseFixture({
    modules: [
      {
        id: "m1",
        title: "Chương 1",
        sortOrder: 0,
        locked: false,
        lockReasons: [],
        hasPassword: false,
        availableFrom: null,
        availableUntil: null,
        sections: [],
        lessons: [
          {
            id: "l1",
            title: "Bài 1",
            type: "READING",
            sortOrder: 0,
            estimatedMinutes: 0,
            sectionId: null,
            videoUrl: null,
          },
        ],
        ...modOverrides,
      },
    ],
  });

describe("CourseEditor summary + readiness (Batch B)", () => {
  it("renders the module and lesson summary stats", () => {
    renderEditor(moduleFixture(), { l1: true });
    const meta = within(screen.getByTestId("page-header-meta"));
    expect(meta.getByText("Chapters: 1")).toBeInTheDocument();
    expect(meta.getByText("Lessons: 1")).toBeInTheDocument();
  });

  it("renders the readiness meter reflecting ready/total lessons", () => {
    renderEditor(moduleFixture(), { l1: false });
    const meta = within(screen.getByTestId("page-header-meta"));
    expect(meta.getByRole("progressbar")).toBeInTheDocument();
    expect(meta.getByText("0/1 lessons have content")).toBeInTheDocument();
  });

  it("hides module/lesson/readiness counts when course has 0 modules, keeping slug", () => {
    renderEditor(courseFixture({ modules: [] }));
    const meta = within(screen.getByTestId("page-header-meta"));
    expect(meta.getByText("/courses/dai-so-10")).toBeInTheDocument();
    expect(meta.queryByText(/Chapters:/i)).not.toBeInTheDocument();
    expect(meta.queryByText(/Lessons:/i)).not.toBeInTheDocument();
    expect(meta.queryByRole("progressbar")).not.toBeInTheDocument();
  });
});

describe("CourseEditor module tree (Batch C)", () => {
  it("renders the password gating chip on a locked module", () => {
    renderEditor(moduleFixture({ hasPassword: true }), { l1: true });
    expect(screen.getByText("Password")).toBeInTheDocument();
  });

  it("opens the delete confirm dialog from the module trash action", async () => {
    renderEditor(moduleFixture(), { l1: true });
    await userEvent.click(screen.getByRole("button", { name: "Delete module" }));
    expect(await screen.findByText(/and all its lessons/i)).toBeInTheDocument();
  });

  it("marks the lesson readiness dot ready when the lesson has content", () => {
    const { container } = renderEditor(moduleFixture(), { l1: true });
    expect(container.querySelector('[data-ready="true"]')).not.toBeNull();
    expect(container.querySelector('[data-ready="false"]')).toBeNull();
  });

  it("marks the lesson readiness dot not-ready when the lesson is empty", () => {
    const { container } = renderEditor(moduleFixture(), { l1: false });
    expect(container.querySelector('[data-ready="false"]')).not.toBeNull();
  });

  it("opens the module create dialog from an add-module action", async () => {
    renderEditor(moduleFixture(), { l1: true });
    // Both the header and footer add-module controls share the label; either fires it.
    await userEvent.click(screen.getAllByRole("button", { name: "Add module" })[0]);
    expect(await screen.findByRole("heading", { name: "Add module" })).toBeInTheDocument();
  });

  it("opens the module create dialog from the onboarding empty-state CTA", async () => {
    renderEditor(courseFixture({ modules: [] }));
    await userEvent.click(screen.getByRole("button", { name: "Add your first module" }));
    expect(await screen.findByRole("heading", { name: "Add module" })).toBeInTheDocument();
  });

  it("keeps the numbered onboarding steps in the empty state", () => {
    renderEditor(courseFixture({ modules: [] }));
    expect(screen.getByText("Add a module")).toBeInTheDocument();
    expect(screen.getByText("Write content")).toBeInTheDocument();
  });
});

describe("CourseEditor meta save flow", () => {
  beforeEach(() => {
    // `data: []` (not `{}`) — opening "Settings" triggers a GET /api/series
    // fetch through the same shared mock, and the component does
    // `(seriesOptions ?? []).map(...)` on the response, which throws on a
    // plain object.
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ ok: true, json: async () => ({ success: true, data: [] }) })),
    );
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("disables Save details until the title (or another field) changes", async () => {
    renderEditor(courseFixture({ ownerId: null }));
    openCourseInfo();
    const save = await screen.findByRole("button", { name: "Save details" });
    expect(save).toBeDisabled();
  });

  it("PATCHes the course once the title is edited and Save is clicked", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => ({ success: true, data: [] }),
    }));
    vi.stubGlobal("fetch", fetchMock);
    renderEditor(courseFixture({ ownerId: null, title: "Đại số 10" }));
    openCourseInfo();
    const titleInput = screen.getByDisplayValue("Đại số 10");
    await user.clear(titleInput);
    await user.type(titleInput, "Đại số 11");
    const save = screen.getByRole("button", { name: "Save details" });
    expect(save).toBeEnabled();
    await user.click(save);
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/courses/c1",
        expect.objectContaining({ method: "PATCH" }),
      ),
    );
    // calls[0] is the GET /api/series fetch fired when "Settings" opened —
    // find the PATCH call specifically rather than assuming it's first.
    const patchCall = fetchMock.mock.calls.find((c) => c[0] === "/api/courses/c1")!;
    const body = JSON.parse((patchCall[1] as RequestInit).body as string);
    expect(body.title).toBe("Đại số 11");
  });

  // D-347/D5: Publish and Save details only greyed out. One `busy` drives every
  // write in this editor, which is safe HERE because each of these buttons sits
  // in its own drawer/dialog — no two are on screen together. (The co-teacher
  // panel, where two ARE, keys its own flag; covered separately.)
  it("spins Publish while the visibility PATCH is in flight", async () => {
    const user = userEvent.setup();
    let release!: () => void;
    vi.stubGlobal(
      "fetch",
      vi.fn(
        () =>
          new Promise((resolve) => {
            release = () => resolve({ ok: true, json: async () => ({ success: true, data: [] }) });
          }),
      ),
    );
    renderEditor(courseFixture({ ownerId: null, visibility: "DRAFT" }));
    const publish = screen.getByRole("button", { name: /Publish/ });
    await user.click(publish);

    await waitFor(() => expect(publish.querySelector(".MuiCircularProgress-root")).not.toBeNull());
    release();
  });

  it("spins Save details while the PATCH is in flight, but not Close", async () => {
    const user = userEvent.setup();
    let release!: () => void;
    let hold = false;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        if (hold && (init?.method ?? "GET") !== "GET")
          return new Promise((resolve) => {
            release = () => resolve({ ok: true, json: async () => ({ success: true, data: [] }) });
          });
        return { ok: true, json: async () => ({ success: true, data: [] }) };
      }),
    );
    renderEditor(courseFixture({ ownerId: null, title: "Đại số 10" }));
    openCourseInfo();
    const titleInput = screen.getByDisplayValue("Đại số 10");
    await user.clear(titleInput);
    await user.type(titleInput, "Đại số 11");
    hold = true;
    const save = screen.getByRole("button", { name: "Save details" });
    await user.click(save);

    await waitFor(() => expect(save.querySelector(".MuiCircularProgress-root")).not.toBeNull());
    expect(
      screen
        .getAllByRole("button", { name: "Close" })
        .at(-1)!
        .querySelector(".MuiCircularProgress-root"),
    ).toBeNull();
    release();
  });

  it("marks Save dirty when picking a different visibility option", async () => {
    const user = userEvent.setup();
    renderEditor(courseFixture({ ownerId: null, visibility: "DRAFT" }));
    openCourseInfo();
    const priv = screen.getByRole("radio", { name: /private/i });
    await user.click(priv);
    expect(priv).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("button", { name: "Save details" })).toBeEnabled();
  });

  it("adds an outcome field and marks Save dirty", async () => {
    const user = userEvent.setup();
    renderEditor(courseFixture({ ownerId: null }));
    openCourseInfo();
    await user.click(screen.getByRole("button", { name: "Add outcome" }));
    expect(screen.getByRole("button", { name: "Save details" })).toBeEnabled();
  });
});

describe("CourseEditor lesson deletion", () => {
  it("deletes a lesson via the module tree row and calls the DELETE endpoint", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => ({ success: true, data: {} }),
    }));
    vi.stubGlobal("fetch", fetchMock);
    renderEditor(moduleFixture(), { l1: true });
    await user.click(screen.getByRole("button", { name: "Delete lesson" }));
    await user.click(screen.getByRole("button", { name: "Delete" }));
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/lessons/l1",
        expect.objectContaining({ method: "DELETE" }),
      ),
    );
    vi.unstubAllGlobals();
  });
});

describe("course management menu (D-330)", () => {
  beforeEach(() => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url) => {
        const u = String(url);
        if (u.endsWith("/invites") || u.endsWith("/series")) {
          return {
            ok: true,
            json: async () => ({ success: true, data: [] }),
          };
        }
        return {
          ok: true,
          json: async () => ({
            success: true,
            data: {
              coTeachers: 2,
              announcements: 3,
              certEnabled: true,
              certIssued: 8,
              proctorEnabled: false,
              attachments: 14,
            },
          }),
        };
      }),
    );
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("collapses cert/proctor/backup into the Manage course menu, not flat buttons", () => {
    renderEditor(courseFixture({ ownerId: null }));
    expect(screen.getByRole("button", { name: "Settings" })).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Completion certificate/ }),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Quiz proctoring/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Backup & Restore/ })).not.toBeInTheDocument();
  });

  it("keeps Gradebook outside the menu and places Course files inside the menu", () => {
    renderEditor(courseFixture({ ownerId: null }));
    expect(screen.getByRole("button", { name: "Settings" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "View as student" })).toBeInTheDocument();
    openSettingsMenu();
    expect(screen.getByText(/Course files/)).toBeInTheDocument();
  });

  it("opens the backup dialog from inside the menu", async () => {
    renderEditor(courseFixture({ ownerId: null }));
    openSettingsMenu();
    await userEvent.click(await screen.findByText("Backup & Restore"));
    expect(await screen.findByRole("heading", { name: /Backup/ })).toBeInTheDocument();
  });

  it("stays usable when the ops-summary fetch fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ ok: false, json: async () => ({ success: false }) })),
    );
    renderEditor(courseFixture({ ownerId: null }));
    openSettingsMenu();
    expect(await screen.findByText("Announcements & co-teachers")).toBeInTheDocument();
  });

  it("shows share button and handles restricted sharing state", async () => {
    renderEditor(courseFixture({ ownerId: null }), null, null);
    openCourseInfo();
    const shareBtn = screen.getByRole("button", { name: "Share course…" });
    expect(shareBtn).toBeInTheDocument();
    expect(screen.getByText("Restricted sharing")).toBeInTheDocument();
    expect(screen.getByText("Only people on the invite list can access.")).toBeInTheDocument();
    await userEvent.click(shareBtn);
    expect(await screen.findByRole("heading", { name: 'Share "Đại số 10"' })).toBeInTheDocument();
  });

  it("shows share button and handles public sharing state", async () => {
    renderEditor(courseFixture({ ownerId: null }), null, "tok");
    openCourseInfo();
    expect(screen.getByText("Shared publicly")).toBeInTheDocument();
    expect(
      screen.getByText("People with the shared link can sign in, then enroll themselves."),
    ).toBeInTheDocument();
  });
});

/**
 * Đ-7 — 12 `FieldLabel` trong file này, chỉ 9 trong đó đứng trên một ô nhập; 3
 * cái còn lại đứng trên NHÓM (accent picker / background picker / visibility
 * selector) nên đi qua `ModernField`. Ba ô là `select`, và `select` chỉ nối được
 * bằng `slotProps.select.labelId` (MUI dựng combobox là một div).
 *
 * File này CÓ rẽ theo vai: series + background chỉ render khi `isOwner`, và
 * VisibilitySelector nhận `disabled={!isOwner}`. Nhãn phải có ở CẢ HAI nhánh —
 * `ownerId: null` là chủ khoá, `ownerId: "someone-else"` là co-teacher.
 */
describe("CourseEditor — tên khả truy cập của các ô trong drawer (Đ-7)", () => {
  const openDrawer = async (course = courseFixture({ ownerId: null })) => {
    renderEditor(course);
    openCourseInfo();
    await screen.findByRole("heading", { name: "Course settings" });
  };

  it("bốn ô chữ cơ bản tìm được bằng nhãn", async () => {
    await openDrawer();
    expect(screen.getByLabelText(/^Title/)).toBeInstanceOf(HTMLInputElement);
    expect(screen.getByLabelText(/^URL slug/)).toBeInstanceOf(HTMLInputElement);
    expect(screen.getByLabelText(/^Short description/)).toBeInstanceOf(HTMLTextAreaElement);
    expect(screen.getByLabelText("Detailed description")).toBeInstanceOf(HTMLTextAreaElement);
  });

  it("ba select (môn / cấp / chuyên đề) có tên — chúng là div role=combobox", async () => {
    await openDrawer();
    expect(screen.getByRole("combobox", { name: "Subject" })).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Level" })).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Belongs to series" })).toBeInTheDocument();
  });

  it("ô từ khoá tìm được bằng nhãn", async () => {
    await openDrawer();
    expect(screen.getByLabelText("Tags (comma-separated)")).toBeInstanceOf(HTMLInputElement);
  });

  it("ba nhóm chọn là group CÓ TÊN", async () => {
    await openDrawer();
    expect(screen.getByRole("group", { name: "Course accent color" })).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Content background" })).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Who can access this course?" })).toBeInTheDocument();
  });

  it("nhóm mục tiêu có tên, và MỖI HÀNG có tên riêng theo chỉ số", async () => {
    await openDrawer(courseFixture({ ownerId: null, outcomes: ["Alpha", "Beta"] }));
    expect(screen.getByRole("group", { name: "Learning outcomes" })).toBeInTheDocument();
    expect(screen.getByLabelText("Learning outcome 1")).toHaveValue("Alpha");
    expect(screen.getByLabelText("Learning outcome 2")).toHaveValue("Beta");
  });

  it("tooltip gợi ý KHÔNG chiếm tên của ô — đúng một element trả lời tên trường", async () => {
    await openDrawer();
    expect(screen.getAllByLabelText(/^Title/)).toHaveLength(1);
    expect(
      screen.getByRole("button", { name: "More information about Title" }),
    ).toBeInTheDocument();
  });

  it("VAI co-teacher: series + background không render, nhưng các nhãn CÒN LẠI vẫn đủ", async () => {
    await openDrawer(courseFixture({ ownerId: "someone-else" }));
    expect(screen.queryByRole("combobox", { name: "Belongs to series" })).not.toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Content background" })).not.toBeInTheDocument();
    // Những thứ co-teacher vẫn thấy phải có tên đầy đủ.
    expect(screen.getByLabelText(/^Title/)).toBeInstanceOf(HTMLInputElement);
    expect(screen.getByRole("combobox", { name: "Subject" })).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Course accent color" })).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Who can access this course?" })).toBeInTheDocument();
  });
});

// ── Khoá nhóm / bài trong editor (D-410) ────────────────────────────────────
describe("CourseEditor — khoá nhóm và bài (D-410)", () => {
  const UNTIL = "2999-12-01T00:00:00.000Z";
  const groupedFixture = () =>
    moduleFixture({
      sections: [
        {
          id: "s1",
          title: "Nhóm A",
          sortOrder: 0,
          hasPassword: true,
          availableFrom: null,
          availableUntil: UNTIL,
        },
      ],
      lessons: [
        {
          id: "l1",
          title: "Bài 1",
          type: "READING",
          sortOrder: 0,
          estimatedMinutes: 0,
          sectionId: "s1",
          videoUrl: null,
          hasPassword: true,
          availableFrom: null,
          availableUntil: null,
        },
      ],
    });

  const stubFetch = () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => ({ success: true, data: {} }),
    }));
    vi.stubGlobal("fetch", fetchMock);
    return fetchMock;
  };
  const patchBody = (fetchMock: ReturnType<typeof stubFetch>) => {
    const call = fetchMock.mock.calls.find(
      (c) => (c as unknown as [string, RequestInit])[0] === "/api/sections/s1",
    ) as unknown as [string, RequestInit];
    return JSON.parse(call[1].body as string);
  };

  afterEach(() => vi.unstubAllGlobals());

  it("chip khoá hiện ở hàng nhóm (mật khẩu + lịch) và hàng bài (mật khẩu)", () => {
    renderEditor(groupedFixture(), { l1: true });
    // nhóm: Password + Schedule; bài: Password
    expect(screen.getAllByText("Password")).toHaveLength(2);
    expect(screen.getAllByText("Schedule")).toHaveLength(1);
  });

  it("không khoá ⇒ không có chip ở nhóm và bài", () => {
    renderEditor(
      moduleFixture({
        sections: [
          {
            id: "s1",
            title: "Nhóm A",
            sortOrder: 0,
            hasPassword: false,
            availableFrom: null,
            availableUntil: null,
          },
        ],
      }),
      { l1: true },
    );
    expect(screen.queryByText("Password")).not.toBeInTheDocument();
    expect(screen.queryByText("Schedule")).not.toBeInTheDocument();
  });

  it("sửa nhóm: đổi tên KHÔNG gửi password (giữ nguyên hash), vẫn gửi lịch hiện có", async () => {
    const user = userEvent.setup();
    const fetchMock = stubFetch();
    renderEditor(groupedFixture(), { l1: true });
    await user.click(screen.getByRole("button", { name: "Edit sub-module" }));
    const title = await screen.findByLabelText(/Sub-module title/);
    await user.clear(title);
    await user.type(title, "Nhóm B");
    await user.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/sections/s1",
        expect.objectContaining({ method: "PATCH" }),
      ),
    );
    const body = patchBody(fetchMock);
    expect(body.title).toBe("Nhóm B");
    expect(body).not.toHaveProperty("password");
    expect(body.availableUntil).toBe(UNTIL);
    expect(body.availableFrom).toBeNull();
  });

  it("sửa nhóm: gõ mật khẩu mới ⇒ body có password", async () => {
    const user = userEvent.setup();
    const fetchMock = stubFetch();
    renderEditor(groupedFixture(), { l1: true });
    await user.click(screen.getByRole("button", { name: "Edit sub-module" }));
    await user.type(await screen.findByLabelText(/Set new password/), "mat-khau-moi");
    await user.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(patchBody(fetchMock).password).toBe("mat-khau-moi");
  });

  it("sửa nhóm: bật Gỡ mật khẩu ⇒ body có password:null", async () => {
    const user = userEvent.setup();
    const fetchMock = stubFetch();
    renderEditor(groupedFixture(), { l1: true });
    await user.click(screen.getByRole("button", { name: "Edit sub-module" }));
    await user.click(await screen.findByRole("switch", { name: "Remove password" }));
    await user.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(patchBody(fetchMock).password).toBeNull();
  });

  it("module dialog vẫn dùng khối khoá chung: có ô mật khẩu + lịch như trước", async () => {
    renderEditor(moduleFixture({ hasPassword: true }), { l1: true });
    await userEvent.click(screen.getByRole("button", { name: "Edit module" }));
    expect(await screen.findByLabelText(/Set new password/)).toBeInTheDocument();
    expect(screen.getByLabelText(/Available from/)).toBeInTheDocument();
  });
});
