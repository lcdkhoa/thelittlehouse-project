import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { renderWithProviders } from "../../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import GradebookView from "./GradebookView";

// Feature gates — mutable flags for per-test toggle. `gradebookExport` is the
// ACTOR's own plan: the view must ignore it (D-219), so tests flip it to prove that.
const flags = vi.hoisted(() => ({
  gradebookExport: true,
  ownerGradebookExport: false,
  role: "teacher" as "teacher" | "admin" | "student",
  openUpgrade: vi.fn(),
}));
vi.mock("@/contexts/EntitlementContext", () => ({
  useEntitlements: () => ({ openUpgrade: flags.openUpgrade }),
  useFeature: (key: string) => ({
    allowed: key === "gradebook_export" ? flags.gradebookExport : true,
    requiredPlan: null,
  }),
}));
vi.mock("@/contexts/OwnerEntitlementContext", () => ({
  useOwnerFeature: (key: string) =>
    key === "gradebook_export" ? flags.ownerGradebookExport : false,
}));
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ user: { id: "u1", role: flags.role } }),
}));

function renderGradebook(
  overrides: Partial<Parameters<typeof GradebookView>[0]> = {},
  locale: "en" | "vi" = "en",
) {
  const defaults = {
    courseId: "c1",
    items: [],
    students: [],
    page: 1,
    pageSize: 20,
    total: 0,
    basePath: "/teach/classroom/c1/gradebook",
    studentLinkBase: "/teach/classroom/c1/students",
    progress: {},
    gradeTarget: null,
  };
  return renderWithProviders(
    <SnackbarProvider>
      <GradebookView {...defaults} {...overrides} />
    </SnackbarProvider>,
    { locale },
  );
}

function openExportDialog() {
  fireEvent.click(screen.getByRole("button", { name: /export excel|xuất báo cáo excel/i }));
}

function submitExportDialog() {
  fireEvent.click(
    within(screen.getByRole("dialog")).getByRole("button", { name: /export excel|xuất excel/i }),
  );
}

beforeEach(() => {
  flags.gradebookExport = true;
  flags.ownerGradebookExport = false;
  flags.role = "teacher";
  flags.openUpgrade.mockReset();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("GradebookView export button (owner-tier gate, D-219/D-407)", () => {
  const withClass = { paginationParams: { class: "cls-101", page: "3" } };

  it("owner is Ultra ⇒ an enabled Export Excel button", () => {
    flags.ownerGradebookExport = true;
    vi.stubGlobal("fetch", vi.fn().mockReturnValue(new Promise(() => {})));
    renderGradebook(withClass);
    const btn = screen.getByRole("button", { name: /export excel/i });
    expect(btn).toHaveAttribute("data-variant", "secondary");
    fireEvent.click(btn);
    expect(flags.openUpgrade).not.toHaveBeenCalled();
  });

  it("co-teacher on Ultra, owner on Free ⇒ LOCKED (the actor's plan does not count)", () => {
    flags.gradebookExport = true; // actor's own plan allows it
    flags.ownerGradebookExport = false; // the server gates on the owner ⇒ 403
    vi.stubGlobal("fetch", vi.fn());
    renderGradebook(withClass);
    fireEvent.click(screen.getByRole("button", { name: /export excel/i }));
    expect(flags.openUpgrade).toHaveBeenCalledWith("gradebook_export");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("co-teacher on Free, owner on Ultra ⇒ enabled", () => {
    flags.gradebookExport = false;
    flags.ownerGradebookExport = true;
    vi.stubGlobal("fetch", vi.fn().mockReturnValue(new Promise(() => {})));
    renderGradebook(withClass);
    openExportDialog();
    expect(flags.openUpgrade).not.toHaveBeenCalled();
    submitExportDialog();
    expect(fetch).toHaveBeenCalled();
  });

  it("admin ⇒ enabled even when the owner is on Free", () => {
    flags.role = "admin";
    flags.gradebookExport = false;
    flags.ownerGradebookExport = false;
    vi.stubGlobal("fetch", vi.fn().mockReturnValue(new Promise(() => {})));
    renderGradebook(withClass);
    openExportDialog();
    expect(flags.openUpgrade).not.toHaveBeenCalled();
    submitExportDialog();
    expect(fetch).toHaveBeenCalled();
  });

  it("no class selected ⇒ no export button (export is per class, §13.8)", () => {
    flags.ownerGradebookExport = true;
    renderGradebook();
    expect(screen.queryByRole("button", { name: /export excel/i })).not.toBeInTheDocument();
  });
});

describe("GradebookView export download (D-407)", () => {
  const withClass = { paginationParams: { class: "cls 101", page: "3" } };
  let clicked: { download: string }[];

  beforeEach(() => {
    flags.ownerGradebookExport = true;
    clicked = [];
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      clicked.push({ download: this.download });
    });
    URL.createObjectURL = vi.fn(() => "blob:x");
    URL.revokeObjectURL = vi.fn();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("requests only format=xlsx + the class (no page param) and saves the server's file name", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(new Blob(["xlsx"]), {
        headers: {
          "Content-Disposition":
            "attachment; filename=\"so-diem.xlsx\"; filename*=UTF-8''s%E1%BB%95-%C4%91i%E1%BB%83m.xlsx",
        },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);
    renderGradebook(withClass);
    openExportDialog();
    submitExportDialog();

    await waitFor(() => expect(clicked).toHaveLength(1));
    expect(fetchMock.mock.calls[0][0]).toBe(
      "/api/courses/c1/gradebook/export?format=xlsx&class=cls%20101&sheets=gradebook%2Cprogress%2Cattempts%2Cvideo%2Cdiscussion",
    );
    expect(clicked[0].download).toBe("sổ-điểm.xlsx");
  });

  it("falls back to the ASCII filename when filename* is missing", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(new Blob(["xlsx"]), {
          headers: { "Content-Disposition": 'attachment; filename="so-diem.xlsx"' },
        }),
      ),
    );
    renderGradebook(withClass);
    openExportDialog();
    submitExportDialog();
    await waitFor(() => expect(clicked).toHaveLength(1));
    expect(clicked[0].download).toBe("so-diem.xlsx");
  });

  it("server error ⇒ translated toast, NOT a page of raw JSON", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(
          Response.json(
            { success: false, error: "errors.gradebookExport.openClass" },
            { status: 400 },
          ),
        ),
    );
    renderGradebook(withClass);
    openExportDialog();
    submitExportDialog();

    expect(
      await screen.findByText("Only managed (MANAGED) classes have a gradebook to export."),
    ).toBeInTheDocument();
    expect(clicked).toHaveLength(0);
  });

  it("unknown error key ⇒ the export-specific fallback, never the raw key", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(
          Response.json({ success: false, error: "errors.nope.missing" }, { status: 500 }),
        ),
    );
    renderGradebook(withClass);
    openExportDialog();
    submitExportDialog();

    expect(
      await screen.findByText("Could not export the Excel report. Please try again."),
    ).toBeInTheDocument();
    expect(screen.queryByText("errors.nope.missing")).not.toBeInTheDocument();
  });

  it("FEATURE_LOCKED ⇒ no error toast (apiFetch opens the upgrade modal)", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        Response.json(
          {
            success: false,
            error: "locked",
            code: "FEATURE_LOCKED",
            feature: "gradebook_export",
          },
          { status: 403 },
        ),
      ),
    );
    const locked = vi.fn();
    window.addEventListener("feature-locked", locked);
    renderGradebook(withClass);
    openExportDialog();
    submitExportDialog();

    await waitFor(() => expect(locked).toHaveBeenCalled());
    // Let the handler finish; still no toast with the server's text.
    await waitFor(() =>
      expect(
        within(screen.getByRole("dialog")).getByRole("button", { name: /export excel/i }),
      ).not.toBeDisabled(),
    );
    expect(screen.queryByText("locked")).not.toBeInTheDocument();
    window.removeEventListener("feature-locked", locked);
  });

  it("network failure ⇒ network toast", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("offline")));
    renderGradebook(withClass);
    openExportDialog();
    submitExportDialog();
    expect(await screen.findByText("Network error. Please try again.")).toBeInTheDocument();
  });

  it("xuất xong thì đóng hộp thoại", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(new Blob(["xlsx"]), {
          headers: { "Content-Disposition": 'attachment; filename="gradebook.xlsx"' },
        }),
      ),
    );
    renderGradebook(withClass);
    openExportDialog();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    submitExportDialog();
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });
});

describe("GradebookView table (Task 2)", () => {
  it("formats a score on the locale scale and keeps /max out of the cell", () => {
    renderGradebook(
      {
        items: [{ lessonId: "l1", assignmentId: null, title: "Bài tập 1", type: "QUIZ", max: 10 }],
        students: [
          {
            user: { id: "u1", name: "Alice", email: "a@b.com", image: null },
            cells: { l1: { score: 8.5, status: "GRADED" } },
          },
        ],
        total: 1,
      },
      "vi",
    );

    expect(screen.getByText("Bài tập 1 (/10)")).toBeInTheDocument();
    const scores = screen.getAllByText("8,5");
    expect(scores.length).toBeGreaterThan(0);
    expect(scores[0]).not.toHaveTextContent("/10");
  });

  it("renders SUBMITTED as a link to the student's submission", () => {
    renderGradebook({
      items: [{ lessonId: "l1", assignmentId: "a1", title: "Essay", type: "ASSIGNMENT", max: 10 }],
      students: [
        {
          user: { id: "u1", name: "Alice", email: "a@b.com", image: null },
          cells: { l1: { score: null, status: "SUBMITTED" } },
        },
      ],
      cellLinkBase: "/teach/grading",
      total: 1,
    });

    const link = screen.getByRole("link", { name: "Waiting to be graded" });
    expect(link).toHaveAttribute("href", "/teach/grading/l1?student=u1");
  });

  it("renders RETURNED as a link to the student's submission", () => {
    renderGradebook({
      items: [{ lessonId: "l1", assignmentId: "a1", title: "Essay", type: "ASSIGNMENT", max: 10 }],
      students: [
        {
          user: { id: "u1", name: "Alice", email: "a@b.com", image: null },
          cells: { l1: { score: null, status: "RETURNED" } },
        },
      ],
      cellLinkBase: "/teach/grading",
      total: 1,
    });

    const link = screen.getByRole("link", { name: "Returned" });
    expect(link).toHaveAttribute("href", "/teach/grading/l1?student=u1");
  });

  it("shows missing work as text, not a link", () => {
    renderGradebook({
      items: [{ lessonId: "l1", assignmentId: "a1", title: "Essay", type: "ASSIGNMENT", max: 10 }],
      students: [
        {
          user: { id: "u1", name: "Alice", email: "a@b.com", image: null },
          cells: { l1: { score: null, missing: true } },
        },
      ],
      cellLinkBase: "/teach/grading",
      total: 1,
    });

    const missing = screen.getByText("Missing");
    expect(missing).toBeInTheDocument();
    expect(missing.closest("a")).toBeNull();
  });

  it("computes the average on ten", () => {
    renderGradebook(
      {
        items: [
          { lessonId: "l1", assignmentId: null, title: "Quiz 1", type: "QUIZ", max: 10 },
          { lessonId: "l2", assignmentId: null, title: "Quiz 2", type: "QUIZ", max: 50 },
        ],
        students: [
          {
            user: { id: "u1", name: "Alice", email: "a@b.com", image: null },
            cells: { l1: { score: 8 }, l2: { score: 45 } },
          },
        ],
        total: 1,
      },
      "vi",
    );

    expect(screen.getByText("8,5")).toBeInTheDocument();
  });

  it("explains what the average counts when the table has students", () => {
    renderGradebook({
      items: [],
      students: [
        {
          user: { id: "u1", name: "Alice", email: "a@b.com", image: null },
          cells: {},
        },
      ],
      total: 1,
    });

    expect(
      screen.getByText("The average counts graded work only. Missing work is not counted."),
    ).toBeInTheDocument();
  });

  it("hides the average note when there are no students", () => {
    renderGradebook({ items: [], students: [], total: 0 });

    expect(
      screen.queryByText("The average counts graded work only. Missing work is not counted."),
    ).not.toBeInTheDocument();
  });

  it("shows a dash in the average column when nothing is scored", () => {
    renderGradebook({
      items: [],
      students: [
        {
          user: { id: "u2", name: "Bob", email: "b@b.com", image: null },
          cells: {},
        },
      ],
      total: 1,
    });

    const bobRow = screen.getByText("Bob").closest("tr");
    expect(bobRow).not.toBeNull();
    expect(within(bobRow as HTMLElement).getByText("—")).toBeInTheDocument();
  });

  it("shows completion progress with an accessible progressbar", () => {
    renderGradebook({
      items: [],
      students: [
        {
          user: { id: "u1", name: "Alice", email: "a@b.com", image: null },
          cells: {},
        },
      ],
      progress: { u1: 62 },
      total: 1,
    });

    expect(screen.getByText("62%")).toBeInTheDocument();
    expect(screen.getByRole("progressbar", { name: "Progress 62%" })).toBeInTheDocument();
  });

  it("links the student name to the class roster", () => {
    renderGradebook({
      items: [],
      students: [
        {
          user: { id: "u1", name: "Alice", email: "a@b.com", image: null },
          cells: {},
        },
      ],
      paginationParams: { class: "k1" },
      total: 1,
    });

    expect(screen.getByRole("link", { name: "Alice" })).toHaveAttribute(
      "href",
      "/teach/classroom/c1/students/u1?class=k1",
    );
  });

  it("falls back to the email when the name is only whitespace", () => {
    renderGradebook({
      items: [],
      students: [
        {
          user: { id: "u1", name: "   ", email: "x@y.z", image: null },
          cells: {},
        },
      ],
      total: 1,
    });

    expect(screen.getByRole("link", { name: "x@y.z" })).toBeInTheDocument();
  });

  it("shows the grade-target button when a class and target are present", () => {
    renderGradebook({
      items: [],
      students: [],
      paginationParams: { class: "k1" },
      gradeTarget: { count: 3, href: "/teach/grading/l9" },
    });

    const link = screen
      .getAllByRole("link")
      .find((el) => el.getAttribute("href") === "/teach/grading/l9?class=k1");
    expect(link).toBeDefined();
    expect(link).toHaveTextContent("3");
  });

  it("no grade target and no cell links ⇒ nothing points into the grading page", () => {
    renderGradebook({
      items: [],
      students: [],
      paginationParams: { class: "k1" },
      gradeTarget: null,
    });

    const gradingLinks = screen
      .queryAllByRole("link")
      .filter((el) => el.getAttribute("href")?.startsWith("/teach/grading/"));
    expect(gradingLinks).toHaveLength(0);
  });

  it("hides both the export button and the grade link without a class", () => {
    renderGradebook({
      items: [],
      students: [],
      gradeTarget: { count: 3, href: "/teach/grading/l9" },
    });

    expect(screen.queryByRole("button", { name: /export excel/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /3/ })).not.toBeInTheDocument();
  });

  it("renders a scored cell, computes the average, and opens the integrity dialog on chip click", () => {
    renderGradebook({
      items: [{ lessonId: "l1", assignmentId: null, title: "Quiz 1", type: "QUIZ", max: 10 }],
      students: [
        {
          user: { id: "u1", name: "Alice", email: "a@b.com", image: null },
          cells: {
            l1: {
              score: 8,
              status: "GRADED",
              integrity: {
                risk: "high",
                awayCount: 2,
                copyCount: 1,
                pasteCount: 0,
                awayEvents: [],
              },
            },
          },
        },
      ],
      total: 1,
    });

    expect(screen.getByText("8")).toBeInTheDocument();
    expect(screen.getByText("8.0")).toBeInTheDocument();
    const chip = document.querySelector('[data-tone="error"]') as HTMLElement;
    expect(chip).toBeTruthy();
    fireEvent.click(chip);
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("shows a dash for an ungraded cell and a dash average when nothing is scored", () => {
    renderGradebook({
      items: [{ lessonId: "l1", assignmentId: null, title: "Quiz 1", type: "QUIZ", max: 10 }],
      students: [
        {
          user: { id: "u1", name: "Bob", email: "b@b.com", image: null },
          cells: {},
        },
      ],
      total: 1,
    });
    expect(screen.getAllByText("—").length).toBeGreaterThanOrEqual(2);
  });
});

describe("GradebookView missing student codes (Task 8)", () => {
  const withClass = { paginationParams: { class: "cls-101" } };

  it("warns and links to create codes when the viewer may create them", () => {
    flags.ownerGradebookExport = true;
    renderGradebook({ ...withClass, missingCodeCount: 3, createCodesHref: "/x?codes=auto" }, "vi");

    expect(screen.getByText(/3 em chưa có mã học sinh/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Tạo mã trước" })).toHaveAttribute(
      "href",
      "/x?codes=auto",
    );
  });

  it("warns without the create link for a co-teacher", () => {
    flags.ownerGradebookExport = true;
    renderGradebook({ ...withClass, missingCodeCount: 3, createCodesHref: null }, "vi");

    expect(screen.getByText(/3 em chưa có mã học sinh/)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Tạo mã trước" })).not.toBeInTheDocument();
  });

  it("does not warn when export is locked", () => {
    flags.ownerGradebookExport = false;
    renderGradebook({ ...withClass, missingCodeCount: 3, createCodesHref: "/x?codes=auto" }, "vi");

    expect(screen.queryByText(/em chưa có mã học sinh/)).not.toBeInTheDocument();
  });

  it("does not warn when every student already has a code", () => {
    flags.ownerGradebookExport = true;
    renderGradebook({ ...withClass, missingCodeCount: 0, createCodesHref: "/x?codes=auto" }, "vi");

    expect(screen.queryByText(/em chưa có mã học sinh/)).not.toBeInTheDocument();
  });

  it("keeps the export button working while the warning is shown", async () => {
    flags.ownerGradebookExport = true;
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(new Blob(["xlsx"]), {
        headers: { "Content-Disposition": 'attachment; filename="gradebook.xlsx"' },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    URL.createObjectURL = vi.fn(() => "blob:x");
    URL.revokeObjectURL = vi.fn();

    renderGradebook({ ...withClass, missingCodeCount: 3, createCodesHref: "/x?codes=auto" }, "vi");
    openExportDialog();
    submitExportDialog();

    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    vi.restoreAllMocks();
  });

  it("gửi query finalModule khi chọn module kiểm tra tổng kết (D-473)", async () => {
    flags.ownerGradebookExport = true;
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(new Blob(["xlsx"]), {
        headers: { "Content-Disposition": 'attachment; filename="gradebook.xlsx"' },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    URL.createObjectURL = vi.fn(() => "blob:x");
    URL.revokeObjectURL = vi.fn();

    renderGradebook(
      {
        ...withClass,
        modules: [{ id: "mod-123", title: "Module Test" }],
      },
      "vi",
    );
    openExportDialog();
    const combobox = screen.getByRole("combobox");
    expect(combobox).toBeInTheDocument();
    fireEvent.mouseDown(combobox);
    fireEvent.click(screen.getByRole("option", { name: /Module Test/ }));
    submitExportDialog();

    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    const calledUrl = fetchMock.mock.calls[0][0] as string;
    expect(calledUrl).toContain("finalModule=mod-123");
    vi.restoreAllMocks();
  });
});
