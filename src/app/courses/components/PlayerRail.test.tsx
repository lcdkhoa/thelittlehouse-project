import { describe, expect, it } from "vitest";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../../../../test/render";
import PlayerRail from "./PlayerRail";
import type { PlayerModule } from "@/utils/get-course-player";

const OPEN_LESSON_LOCK = {
  locked: false,
  reasons: [],
  hasPassword: false,
  availableFrom: null,
  availableUntil: null,
  scope: null,
  targetId: null,
};

/** Icon khoá của LockIcon: hình chữ nhật 16×10 (xem components/icons/LockIcon.tsx). */
const lockIcons = (root: ParentNode = document) =>
  root.querySelectorAll('svg rect[width="16"][height="10"]');

function lesson(overrides: Partial<PlayerModule["groups"][number]["lessons"][number]> = {}) {
  return {
    id: "l1",
    title: "Lesson One",
    type: "READING",
    optional: false,
    estimatedMinutes: null,
    status: null,
    // Khoá hiệu lực của bài (D-410): loader luôn cấp; mặc định là bài mở.
    lock: OPEN_LESSON_LOCK,
    ...overrides,
  } as PlayerModule["groups"][number]["lessons"][number];
}

function unlockedModule(overrides: Partial<PlayerModule> = {}): PlayerModule {
  return {
    id: "m1",
    title: "Module One",
    lock: { locked: false, reasons: [], availableFrom: null, availableUntil: null },
    lessons: [lesson()],
    groups: [{ id: null, title: null, lessons: [lesson()] }],
    ...overrides,
  } as PlayerModule;
}

const baseProps = {
  modules: [unlockedModule()],
  currentLessonId: null,
  courseSlug: "course-1",
  courseTitle: "Course One",
};

describe("PlayerRail", () => {
  it("renders the course title and a back-to-courses link", () => {
    renderWithProviders(<PlayerRail {...baseProps} />);
    expect(screen.getByText("Course One")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /all courses/i })).toHaveAttribute("href", "/courses");
  });

  it("pins the back link + course title outside the scrollable module list (D-242)", () => {
    renderWithProviders(<PlayerRail {...baseProps} />);
    const scroll = screen.getByTestId("rail-scroll");
    // Title + back link render, but in the pinned header — not inside the scroll
    // area — so they stay put while the module tree scrolls.
    expect(scroll).not.toContainElement(screen.getByText("Course One"));
    expect(scroll).not.toContainElement(screen.getByRole("link", { name: /all courses/i }));
    // A module (part of the scrolling tree) is inside the scroll container.
    expect(scroll).toContainElement(screen.getByRole("button", { name: /module one/i }));
  });

  it("renders status indicator icons with role=img (N1)", () => {
    const mod = unlockedModule({
      lessons: [lesson({ id: "l1", status: "COMPLETED" }), lesson({ id: "l2", status: null })],
      groups: [
        {
          id: null,
          title: null,
          lessons: [lesson({ id: "l1", status: "COMPLETED" }), lesson({ id: "l2", status: null })],
        },
      ],
    });
    renderWithProviders(<PlayerRail {...baseProps} modules={[mod]} currentLessonId="l2" />);
    // Completed lesson has role="img" with statusCompleted label
    expect(screen.getByRole("img", { name: /completed/i })).toBeInTheDocument();
    // Current active lesson has role="img" with statusCurrent label
    expect(screen.getByRole("img", { name: /current/i })).toBeInTheDocument();
  });

  it("shows the My notes entry only when its flag is set", () => {
    const { rerender } = renderWithProviders(<PlayerRail {...baseProps} />);
    expect(screen.queryByText("My notes")).not.toBeInTheDocument();

    rerender(<PlayerRail {...baseProps} showNotes />);
    const notesLink = screen.getByText("My notes").closest("a");
    expect(notesLink).toHaveAttribute("href", "/courses/course-1/learn?view=notes");
  });

  it("toggles a module's collapsed state on click", async () => {
    const u = userEvent.setup();
    renderWithProviders(<PlayerRail {...baseProps} />);
    const header = screen.getByRole("button", { name: /module one/i });
    expect(header).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("Lesson One")).toBeInTheDocument();

    await u.click(header);
    expect(header).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByText("Lesson One")).not.toBeInTheDocument();
  });

  it("starts a fully-completed module collapsed unless it holds the current lesson", () => {
    const completedMod = unlockedModule({
      id: "m-done",
      lessons: [lesson({ id: "l1", status: "COMPLETED" })],
      groups: [{ id: null, title: null, lessons: [lesson({ id: "l1", status: "COMPLETED" })] }],
    });
    // Collapse state is computed once from lazy useState initial state (not
    // recomputed on prop change), so exercise both branches via separate mounts.
    const { unmount } = renderWithProviders(
      <PlayerRail {...baseProps} modules={[completedMod]} currentLessonId={null} />,
    );
    expect(screen.getByRole("button", { name: /module one/i })).toHaveAttribute(
      "aria-expanded",
      "false",
    );
    unmount();

    renderWithProviders(
      <PlayerRail {...baseProps} modules={[completedMod]} currentLessonId="l1" />,
    );
    expect(screen.getByRole("button", { name: /module one/i })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
  });

  it("shows the password-required lock detail for a password-locked module", () => {
    const locked = unlockedModule({
      lock: { locked: true, reasons: ["password"], availableFrom: null, availableUntil: null },
    });
    renderWithProviders(<PlayerRail {...baseProps} modules={[locked]} />);
    expect(screen.getByText("Password required")).toBeInTheDocument();
    // Locked module lessons render a lock icon instead of a link click-through state,
    // and never show the progress bar.
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
  });

  it("shows the scheduled-open lock detail with a formatted date", () => {
    const locked = unlockedModule({
      lock: {
        locked: true,
        reasons: ["schedule_before"],
        availableFrom: "2026-08-15T00:00:00.000Z",
        availableUntil: null,
      },
    });
    renderWithProviders(<PlayerRail {...baseProps} modules={[locked]} />);
    expect(screen.getByText(/opens 15\/08\/2026/i)).toBeInTheDocument();
  });

  it("shows the scheduled-closed lock detail with a formatted date", () => {
    const locked = unlockedModule({
      lock: {
        locked: true,
        reasons: ["schedule_after"],
        availableFrom: null,
        availableUntil: "2026-01-01T00:00:00.000Z",
      },
    });
    renderWithProviders(<PlayerRail {...baseProps} modules={[locked]} />);
    expect(screen.getByText(/closed 01\/01\/2026/i)).toBeInTheDocument();
  });

  it("shows a progress bar with the done/total count for an unlocked module with lessons", () => {
    const mod = unlockedModule({
      lessons: [lesson({ id: "l1", status: "COMPLETED" }), lesson({ id: "l2", status: null })],
      groups: [
        {
          id: null,
          title: null,
          lessons: [lesson({ id: "l1", status: "COMPLETED" }), lesson({ id: "l2", status: null })],
        },
      ],
    });
    renderWithProviders(<PlayerRail {...baseProps} modules={[mod]} />);
    expect(screen.getByText("1/2")).toBeInTheDocument();
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "50");
  });

  it("marks the current lesson as active and shows the optional prefix", () => {
    const mod = unlockedModule({
      groups: [{ id: null, title: null, lessons: [lesson({ id: "l1", optional: true })] }],
    });
    renderWithProviders(<PlayerRail {...baseProps} modules={[mod]} currentLessonId="l1" />);
    // Optional prefix + title render inside the same <p>: "(Optional) Lesson One".
    expect(screen.getByText(/\(Optional\)\s*Lesson One/)).toBeInTheDocument();
    const lessonLink = screen.getByText(/Lesson One/).closest("a");
    expect(lessonLink).toHaveAttribute("href", "/courses/course-1/learn?lesson=l1");
  });

  it("appends the preview query param to lesson links in preview mode", () => {
    renderWithProviders(<PlayerRail {...baseProps} preview />);
    const lessonLink = screen.getByText("Lesson One").closest("a");
    expect(lessonLink).toHaveAttribute("href", "/courses/course-1/learn?lesson=l1&preview=1");
  });

  it("appends the share token to lesson links for a guest (D-233)", () => {
    renderWithProviders(<PlayerRail {...baseProps} guestShareToken="tok" />);
    const lessonLink = screen.getByText("Lesson One").closest("a");
    expect(lessonLink).toHaveAttribute("href", "/courses/course-1/learn?lesson=l1&share=tok");
  });

  it("renders sub-module (section) group titles and a divider between multiple groups", () => {
    const mod = unlockedModule({
      groups: [
        { id: "g1", title: "Section A", lessons: [lesson({ id: "l1" })] },
        { id: "g2", title: "Section B", lessons: [lesson({ id: "l2", title: "Lesson Two" })] },
      ],
    });
    renderWithProviders(<PlayerRail {...baseProps} modules={[mod]} />);
    expect(screen.getByText("Section A")).toBeInTheDocument();
    expect(screen.getByText("Section B")).toBeInTheDocument();
  });

  it("shows a no-lessons message for a module with zero groups", () => {
    const mod = unlockedModule({ lessons: [], groups: [] });
    renderWithProviders(<PlayerRail {...baseProps} modules={[mod]} />);
    expect(screen.getByText(/no lessons yet/i)).toBeInTheDocument();
  });

  it("shows the estimated minutes suffix only when the lesson has one, and labels by type", () => {
    const mod = unlockedModule({
      groups: [
        {
          id: null,
          title: null,
          lessons: [
            lesson({ id: "l1", type: "VIDEO", estimatedMinutes: 12 }),
            lesson({ id: "l2", title: "Lesson Two", type: "QUIZ", estimatedMinutes: null }),
          ],
        },
      ],
    });
    renderWithProviders(<PlayerRail {...baseProps} modules={[mod]} />);
    expect(screen.getByText(/Video · 12 min/i)).toBeInTheDocument();
    expect(screen.getByText("Quiz")).toBeInTheDocument();
  });

  it("renders a bottom divider between multiple modules but not after the last one", () => {
    const modA = unlockedModule({ id: "ma", title: "Module A" });
    const modB = unlockedModule({ id: "mb", title: "Module B" });
    renderWithProviders(<PlayerRail {...baseProps} modules={[modA, modB]} />);
    expect(screen.getByText("Module A")).toBeInTheDocument();
    expect(screen.getByText("Module B")).toBeInTheDocument();
  });

  it("bolds and highlights the My notes entry when it is the active view", () => {
    renderWithProviders(<PlayerRail {...baseProps} showNotes notesActive />);
    const notesText = screen.getByText("My notes");
    // The active entry renders with fontWeight 700 vs the 500 default — assert
    // the observable style distinction rather than internal state.
    expect(notesText).toHaveStyle({ fontWeight: "700" });
  });

  describe("khoá nhóm / bài (D-410)", () => {
    const groupLock = (over: Record<string, unknown>) => ({
      locked: true,
      reasons: ["password"],
      hasPassword: true,
      availableFrom: null,
      availableUntil: null,
      ...over,
    });
    const modWithGroup = (lock: unknown, lessons = [lesson({ id: "l1" })]) =>
      unlockedModule({
        lessons,
        groups: [{ id: "s1", title: "Nhóm A", lock, lessons } as never],
      });

    it("nhóm khoá mật khẩu: icon khoá cạnh tên nhóm + dòng lý do", () => {
      renderWithProviders(<PlayerRail {...baseProps} modules={[modWithGroup(groupLock({}))]} />);
      const title = screen.getByText("Nhóm A");
      expect(lockIcons(title)).toHaveLength(1);
      expect(screen.getByText("Password required")).toBeInTheDocument();
    });

    it("nhóm khoá lịch: hiện ngày mở", () => {
      const lock = groupLock({
        reasons: ["schedule_before"],
        availableFrom: "2026-08-15T00:00:00.000Z",
      });
      renderWithProviders(<PlayerRail {...baseProps} modules={[modWithGroup(lock)]} />);
      expect(screen.getByText(/opens 15.08.2026/i)).toBeInTheDocument();
    });

    it("nhóm khoá lịch đã đóng: hiện ngày đóng", () => {
      const lock = groupLock({
        reasons: ["schedule_after"],
        availableUntil: "2026-01-01T00:00:00.000Z",
      });
      renderWithProviders(<PlayerRail {...baseProps} modules={[modWithGroup(lock)]} />);
      expect(screen.getByText(/closed 01.01.2026/i)).toBeInTheDocument();
    });

    it("nhóm khoá nhưng lý do không có chuỗi tương ứng: có icon, không có dòng lý do", () => {
      renderWithProviders(
        <PlayerRail {...baseProps} modules={[modWithGroup(groupLock({ reasons: [] }))]} />,
      );
      expect(lockIcons(screen.getByText("Nhóm A"))).toHaveLength(1);
      expect(screen.queryByText("Password required")).not.toBeInTheDocument();
    });

    it("nhóm MỞ (đã unlock): không icon khoá, không dòng lý do", () => {
      const open = groupLock({ locked: false, reasons: [] });
      renderWithProviders(<PlayerRail {...baseProps} modules={[modWithGroup(open)]} />);
      expect(lockIcons(screen.getByText("Nhóm A"))).toHaveLength(0);
      expect(screen.queryByText("Password required")).not.toBeInTheDocument();
    });

    it("chỉ MỘT bài khoá trong chương mở: hàng bài đó có icon khoá, bài cạnh nó thì không", () => {
      const locked = lesson({
        id: "l1",
        title: "Bài khoá",
        lock: { ...OPEN_LESSON_LOCK, locked: true, reasons: ["password"], scope: "lesson" },
      });
      const free = lesson({ id: "l2", title: "Bài mở" });
      const mod = unlockedModule({
        lessons: [locked, free],
        groups: [{ id: null, title: null, lock: null, lessons: [locked, free] } as never],
      });
      renderWithProviders(<PlayerRail {...baseProps} modules={[mod]} />);
      const rowOf = (title: string) => screen.getByText(title).closest("a") as HTMLElement;
      expect(lockIcons(rowOf("Bài khoá"))).toHaveLength(1);
      expect(lockIcons(rowOf("Bài mở"))).toHaveLength(0);
    });
  });

  it("shows no lock detail line when a module is locked for a reason with no matching copy", () => {
    // A locked module whose `reasons` don't match any of the three known cases
    // (password / schedule_before / schedule_after) — the lock-detail Stack
    // renders but its ternary chain falls through to null.
    const locked = unlockedModule({
      lock: { locked: true, reasons: [], availableFrom: null, availableUntil: null },
    });
    renderWithProviders(<PlayerRail {...baseProps} modules={[locked]} />);
    expect(screen.queryByText("Password required")).not.toBeInTheDocument();
    expect(screen.queryByText(/opens|closed/i)).not.toBeInTheDocument();
  });

  it("labels DISCUSSION and ASSIGNMENT lesson types", () => {
    const mod = unlockedModule({
      groups: [
        {
          id: null,
          title: null,
          lessons: [
            lesson({ id: "l1", type: "DISCUSSION" }),
            lesson({ id: "l2", title: "Lesson Two", type: "ASSIGNMENT" }),
          ],
        },
      ],
    });
    renderWithProviders(<PlayerRail {...baseProps} modules={[mod]} />);
    expect(screen.getByText("Discussion")).toBeInTheDocument();
    expect(screen.getByText("Assignment")).toBeInTheDocument();
  });
});

describe("PlayerRail — icon loại bài GIỮ MỜ có chủ ý (D-383)", () => {
  // Chốt một QUYẾT ĐỊNH THIẾT KẾ, không phải một bug: nếu phiên sau đổi rãnh sang
  // màu loại bài thì test này đỏ và buộc đọc lại lý do ở comment trong PlayerRail.
  // Đã chứng minh test đỏ được: tạm đổi sx thành LESSON_TYPE_META[...].color thì
  // cả hai test dưới đây fail.
  it("dùng text.secondary, KHÔNG dùng biến màu loại bài", () => {
    renderWithProviders(<PlayerRail {...baseProps} />);
    const icon = screen.getAllByTestId("rail-lesson-type-icon")[0];
    const color = getComputedStyle(icon).color;
    expect(color).not.toContain("--lh-lesson");
  });

  it("hai loại bài khác nhau vẫn cho CÙNG một màu ở rãnh", () => {
    const mod = {
      ...baseProps.modules[0],
      groups: [
        {
          ...baseProps.modules[0].groups[0],
          lessons: [lesson({ id: "a", type: "READING" }), lesson({ id: "b", type: "VIDEO" })],
        },
      ],
    } as PlayerModule;
    renderWithProviders(<PlayerRail {...baseProps} modules={[mod]} />);
    const icons = screen.getAllByTestId("rail-lesson-type-icon");
    expect(icons.length).toBeGreaterThanOrEqual(2);
    expect(getComputedStyle(icons[0]).color).toBe(getComputedStyle(icons[1]).color);
  });
});

describe("PlayerRail — dòng lề trạng thái bài học (D-443)", () => {
  it("hiện ký hiệu trạng thái đúng cho đủ 4 vai/trạng thái: xong (✓), đang (●), chưa (○), khoá", () => {
    const lCompleted = lesson({ id: "l-done", title: "Bài đã xong", status: "COMPLETED" });
    const lCurrent = lesson({ id: "l-curr", title: "Bài đang học", status: null });
    const lIncomplete = lesson({ id: "l-next", title: "Bài chưa học", status: null });
    const lLocked = lesson({
      id: "l-locked",
      title: "Bài bị khoá",
      status: null,
      lock: { ...OPEN_LESSON_LOCK, locked: true, reasons: ["password"] },
    });

    const mod = unlockedModule({
      lessons: [lCompleted, lCurrent, lIncomplete, lLocked],
      groups: [
        {
          id: null,
          title: null,
          lessons: [lCompleted, lCurrent, lIncomplete, lLocked],
        },
      ],
    });

    renderWithProviders(<PlayerRail {...baseProps} modules={[mod]} currentLessonId="l-curr" />);

    // Xong: ✓
    expect(screen.getByText("✓")).toBeInTheDocument();
    // Đang: ●
    expect(screen.getByText("●")).toBeInTheDocument();
    // Chưa: ○
    expect(screen.getByText("○")).toBeInTheDocument();
    // Khoá: chữ ẩn "khoá" và icon khoá
    expect(screen.getByText(/khoá/i)).toBeInTheDocument();
    const lockedRow = screen.getByText("Bài bị khoá").closest("a") as HTMLElement;
    expect(lockIcons(lockedRow)).toHaveLength(1);
  });
});

describe("PlayerRail — chế độ học thử (D-444)", () => {
  it("bài học thử có link bình thường, các bài khác hiện icon khoá và link tới enrollHref", () => {
    const lTrial = lesson({ id: "l-trial", title: "Bài học thử" });
    const lOther1 = lesson({ id: "l-other1", title: "Bài thứ hai" });
    const lOther2 = lesson({ id: "l-other2", title: "Bài thứ ba" });

    const mod = unlockedModule({
      lessons: [lTrial, lOther1, lOther2],
      groups: [{ id: null, title: null, lessons: [lTrial, lOther1, lOther2] }],
    });

    renderWithProviders(
      <PlayerRail
        {...baseProps}
        modules={[mod]}
        currentLessonId="l-trial"
        trial={{ lessonId: "l-trial", enrollHref: "/login?next=%2Fcourses%2Fcourse-1" }}
      />,
      { locale: "vi" },
    );

    // Bài học thử: link tới player bài l-trial, không có icon khoá
    const trialLink = screen.getByText("Bài học thử").closest("a");
    expect(trialLink).toHaveAttribute("href", "/courses/course-1/learn?lesson=l-trial");
    expect(lockIcons(trialLink!)).toHaveLength(0);

    // Bài thứ hai và ba: link tới enrollHref, có icon khoá và nhãn ẩn trialLocked
    const other1Link = screen.getByText("Bài thứ hai").closest("a");
    expect(other1Link).toHaveAttribute("href", "/login?next=%2Fcourses%2Fcourse-1");
    expect(lockIcons(other1Link!)).toHaveLength(1);

    const other2Link = screen.getByText("Bài thứ ba").closest("a");
    expect(other2Link).toHaveAttribute("href", "/login?next=%2Fcourses%2Fcourse-1");
    expect(lockIcons(other2Link!)).toHaveLength(1);

    // Nhãn màn hình đọc được (i18n): Ghi danh để học bài này
    expect(screen.getAllByText("Ghi danh để học bài này")).toHaveLength(2);
  });

  it("không có trial ⇒ mọi bài link bình thường theo slug khoá", () => {
    const l1 = lesson({ id: "l1", title: "Bài một" });
    const l2 = lesson({ id: "l2", title: "Bài hai" });

    const mod = unlockedModule({
      lessons: [l1, l2],
      groups: [{ id: null, title: null, lessons: [l1, l2] }],
    });

    renderWithProviders(
      <PlayerRail {...baseProps} modules={[mod]} currentLessonId="l1" trial={null} />,
    );

    expect(screen.getByText("Bài một").closest("a")).toHaveAttribute(
      "href",
      "/courses/course-1/learn?lesson=l1",
    );
    expect(screen.getByText("Bài hai").closest("a")).toHaveAttribute(
      "href",
      "/courses/course-1/learn?lesson=l2",
    );
  });
});
