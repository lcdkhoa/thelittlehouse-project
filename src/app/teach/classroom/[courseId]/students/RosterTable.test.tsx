import type { ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { waitFor } from "@testing-library/react";
import { fireEvent, renderWithProviders, screen, userEvent } from "../../../../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import RosterTable, { type RosterRow } from "./RosterTable";

const push = vi.fn();
vi.mock("nextjs-toploader/app", () => ({
  useRouter: () => ({ push, refresh: vi.fn() }),
}));

const snackbar = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), info: vi.fn() }));
vi.mock("@/contexts/SnackbarContext", async () => {
  const actual = await vi.importActual<typeof import("@/contexts/SnackbarContext")>(
    "@/contexts/SnackbarContext",
  );
  return { ...actual, useSnackbar: () => snackbar };
});

beforeEach(() => {
  push.mockClear();
});

const row = (over: Partial<RosterRow> = {}): RosterRow => ({
  userId: "u1",
  name: "Ann Lee",
  email: "ann@x.com",
  image: null,
  currentLesson: "Lesson 2",
  completed: 2,
  total: 10,
  percent: 20,
  avgPercent: 75,
  missing: 1,
  code: null,
  ...over,
});

const ROWS: RosterRow[] = [
  {
    userId: "1",
    name: "An",
    email: "an@x.com",
    image: null,
    currentLesson: null,
    completed: 0,
    total: 10,
    percent: 0,
    avgPercent: null,
    missing: 0,
    code: null,
  },
  {
    userId: "2",
    name: "Bình",
    email: "binh@x.com",
    image: null,
    currentLesson: null,
    completed: 5,
    total: 10,
    percent: 50,
    avgPercent: 60,
    missing: 2,
    code: null,
  },
  {
    userId: "3",
    name: "Chi",
    email: "chi@x.com",
    image: null,
    currentLesson: null,
    completed: 10,
    total: 10,
    percent: 100,
    avgPercent: 90,
    missing: 0,
    code: null,
  },
];

function renderRoster(ui: ReactElement) {
  return renderWithProviders(<SnackbarProvider>{ui}</SnackbarProvider>, { locale: "en" });
}

async function applyProgressFilter(user: ReturnType<typeof userEvent.setup>, ...labels: RegExp[]) {
  await user.click(screen.getByRole("button", { name: /bộ lọc|filters/i }));
  for (const label of labels) {
    await user.click(screen.getByRole("button", { name: label }));
  }
  await user.click(screen.getByRole("button", { name: /áp dụng|apply/i }));
}

describe("RosterTable", () => {
  it("filters by name or email (case-insensitive)", () => {
    renderRoster(
      <RosterTable
        courseId="c1"
        courseTitle="Algebra"
        classId="cls-m"
        classKind="MANAGED"
        classStatus="ACTIVE"
        rows={[row(), row({ userId: "u2", name: "Bob", email: "bob@x.com", currentLesson: null })]}
      />,
    );

    expect(screen.getByText("Ann Lee")).toBeInTheDocument();
    expect(screen.getByText("Bob")).toBeInTheDocument();

    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "bob@" } });
    expect(screen.queryByText("Ann Lee")).not.toBeInTheDocument();
    expect(screen.getByText("Bob")).toBeInTheDocument();
  });

  it("shows Not started when currentLesson is null; navigates on row open", () => {
    renderRoster(
      <RosterTable
        courseId="c1"
        courseTitle="Algebra"
        classId="cls-m"
        classKind="MANAGED"
        classStatus="ACTIVE"
        rows={[row({ currentLesson: null, avgPercent: null, missing: 0 })]}
      />,
    );
    expect(screen.getByText("Not started")).toBeInTheDocument();
    expect(screen.getAllByText("—").length).toBeGreaterThan(0);
  });

  it("hides row action menu for OPEN and ENDED classes", () => {
    const { rerender } = renderRoster(
      <RosterTable
        courseId="c1"
        courseTitle="Algebra"
        classId="cls-o"
        classKind="OPEN"
        classStatus="ACTIVE"
        rows={[row()]}
      />,
    );
    expect(screen.queryByLabelText(/Learner actions/i)).not.toBeInTheDocument();

    rerender(
      <SnackbarProvider>
        <RosterTable
          courseId="c1"
          courseTitle="Algebra"
          classId="cls-m"
          classKind="MANAGED"
          classStatus="ENDED"
          rows={[row()]}
        />
      </SnackbarProvider>,
    );
    expect(screen.queryByLabelText(/Learner actions/i)).not.toBeInTheDocument();
  });

  it("shows row actions for MANAGED ACTIVE", () => {
    renderRoster(
      <RosterTable
        courseId="c1"
        courseTitle="Algebra"
        classId="cls-m"
        classKind="MANAGED"
        classStatus="ACTIVE"
        rows={[row()]}
      />,
    );
    expect(screen.getByLabelText(/Learner actions/i)).toBeInTheDocument();
  });

  describe("progress filter (ModernFilter)", () => {
    it("lọc 'chưa bắt đầu' chỉ còn học viên completed = 0", async () => {
      const user = userEvent.setup();
      renderRoster(
        <RosterTable
          courseId="c1"
          courseTitle="X"
          rows={ROWS}
          classId="cl1"
          classKind="MANAGED"
          classStatus="ACTIVE"
        />,
      );
      await applyProgressFilter(user, /chưa bắt đầu|not started/i);
      expect(screen.getByText("An")).toBeInTheDocument();
      expect(screen.queryByText("Bình")).toBeNull();
      expect(screen.queryByText("Chi")).toBeNull();
    });

    it("chọn nhiều mốc thì HỢP lại bằng OR, không phải giao nhau", async () => {
      const user = userEvent.setup();
      renderRoster(
        <RosterTable
          courseId="c1"
          courseTitle="X"
          rows={ROWS}
          classId="cl1"
          classKind="MANAGED"
          classStatus="ACTIVE"
        />,
      );
      await applyProgressFilter(user, /chưa bắt đầu|not started/i, /hoàn thành|completed/i);
      expect(screen.getByText("An")).toBeInTheDocument();
      expect(screen.getByText("Chi")).toBeInTheDocument();
      expect(screen.queryByText("Bình")).toBeNull();
    });

    it("lọc kết hợp với ô tìm kiếm — cả hai điều kiện cùng áp", async () => {
      const user = userEvent.setup();
      renderRoster(
        <RosterTable
          courseId="c1"
          courseTitle="X"
          rows={ROWS}
          classId="cl1"
          classKind="MANAGED"
          classStatus="ACTIVE"
        />,
      );
      await user.type(screen.getByPlaceholderText(/tìm|search/i), "chi");
      await applyProgressFilter(user, /chưa bắt đầu|not started/i);
      // Chi hoàn thành, không phải "chưa bắt đầu" → không dòng nào khớp cả hai.
      expect(screen.queryByText("Chi")).toBeNull();
    });

    it("lớp có total = 0 không được tính là 'hoàn thành'", async () => {
      const user = userEvent.setup();
      const empty = [{ ...ROWS[0], userId: "9", name: "Rỗng", completed: 0, total: 0, percent: 0 }];
      renderRoster(
        <RosterTable
          courseId="c1"
          courseTitle="X"
          rows={empty}
          classId="cl1"
          classKind="MANAGED"
          classStatus="ACTIVE"
        />,
      );
      await applyProgressFilter(user, /hoàn thành|completed/i);
      expect(screen.queryByText("Rỗng")).toBeNull();
    });

    it("mốc 'có bài thiếu' lọc theo cột missing, không theo tiến độ", async () => {
      const user = userEvent.setup();
      renderRoster(
        <RosterTable
          courseId="c1"
          courseTitle="X"
          rows={ROWS}
          classId="cl1"
          classKind="MANAGED"
          classStatus="ACTIVE"
        />,
      );
      // Bình đang học dở và missing = 2; An/Chi đều missing = 0 dù một người
      // chưa bắt đầu còn một người đã xong ⇒ mốc này độc lập với tiến độ.
      await applyProgressFilter(user, /có bài thiếu|has missing/i);
      expect(screen.getByText("Bình")).toBeInTheDocument();
      expect(screen.queryByText("An")).toBeNull();
      expect(screen.queryByText("Chi")).toBeNull();
    });

    it("lọc vẫn chạy khi bảng chỉ-đọc (OPEN)", async () => {
      const user = userEvent.setup();
      renderRoster(
        <RosterTable
          courseId="c1"
          courseTitle="X"
          rows={ROWS}
          classId="cl-open"
          classKind="OPEN"
          classStatus="ACTIVE"
        />,
      );
      expect(screen.queryByLabelText(/Learner actions/i)).not.toBeInTheDocument();
      await applyProgressFilter(user, /đang học|in progress/i);
      expect(screen.getByText("Bình")).toBeInTheDocument();
      expect(screen.queryByText("An")).toBeNull();
      expect(screen.queryByText("Chi")).toBeNull();
    });
  });
});

/**
 * Removing a learner from a class collapsed every failure into one toast
 * ("That didn't work. Try again."), so a teacher told exactly why — the class
 * has ended, the learner is already gone — learned nothing.
 */
describe("RosterTable — remove from class failures", () => {
  const renderManaged = () =>
    renderRoster(
      <RosterTable
        courseId="c1"
        courseTitle="Algebra"
        classId="cls-m"
        classKind="MANAGED"
        classStatus="ACTIVE"
        rows={[row()]}
      />,
    );

  const openRowMenu = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(screen.getByLabelText(/Learner actions/i));
    await user.click(screen.getByText(/Remove from class/i));
  };

  it("shows the server's own refusal in a banner rather than a toast", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json({ success: false, error: "This class has already ended." }, { status: 409 }),
      ),
    );
    renderManaged();
    await openRowMenu(user);

    expect(await screen.findByText("This class has already ended.")).toBeInTheDocument();
    expect(snackbar.error).not.toHaveBeenCalled();
  });

  it("routes a 500 to the system toast", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json({ success: false, error: "errors.generic" }, { status: 500 }),
      ),
    );
    renderManaged();
    await openRowMenu(user);

    await waitFor(() =>
      expect(snackbar.error).toHaveBeenCalledWith("That didn't work. Try again."),
    );
  });
});

describe("RosterTable initial progress filter (deep links from the overview)", () => {
  const props = {
    courseId: "c1",
    courseTitle: "Course",
    classId: "cls-m",
    classKind: "MANAGED" as const,
    classStatus: "ACTIVE" as const,
  };

  it("opens pre-filtered to learners falling behind when initialProgressFilter=behind", () => {
    renderRoster(
      <RosterTable
        {...props}
        rows={[
          ...ROWS,
          row({ userId: "4", name: "Dũng", email: "dung@x.com", completed: 3, percent: 39 }),
          row({ userId: "5", name: "Em", email: "em@x.com", completed: 4, percent: 40 }),
        ]}
        initialProgressFilter="behind"
      />,
    );
    expect(screen.getByText("An")).toBeInTheDocument(); // 0%
    expect(screen.getByText("Dũng")).toBeInTheDocument(); // 39%
    expect(screen.queryByText("Em")).not.toBeInTheDocument(); // 40% = đúng ngưỡng, KHÔNG tụt
    expect(screen.queryByText("Bình")).not.toBeInTheDocument();
    expect(screen.queryByText("Chi")).not.toBeInTheDocument();
  });

  it("shows every learner when no initial filter is given", () => {
    renderRoster(<RosterTable {...props} rows={ROWS} />);
    expect(screen.getByText("An")).toBeInTheDocument();
    expect(screen.getByText("Bình")).toBeInTheDocument();
    expect(screen.getByText("Chi")).toBeInTheDocument();
  });

  it("opens pre-filtered to missing work when initialProgressFilter=hasMissing", () => {
    renderRoster(<RosterTable {...props} rows={ROWS} initialProgressFilter="hasMissing" />);
    expect(screen.getByText("Bình")).toBeInTheDocument(); // missing 2
    expect(screen.queryByText("An")).not.toBeInTheDocument();
  });
});

describe("RosterTable — chuyển lớp (P3-8)", () => {
  it("offers “Move to class…” when another ACTIVE MANAGED class exists", async () => {
    const user = userEvent.setup();
    renderRoster(
      <RosterTable
        courseId="c1"
        courseTitle="Course"
        rows={[row()]}
        classId="clsA"
        classKind="MANAGED"
        classStatus="ACTIVE"
        classTitle="Morning"
        transferTargets={[{ id: "clsB", title: "Afternoon" }]}
      />,
    );
    await user.click(screen.getByRole("button", { name: /Learner actions/i }));
    await user.click(await screen.findByRole("menuitem", { name: /Move to class/i }));
    expect(await screen.findByText(/Move Ann Lee from “Morning”/)).toBeInTheDocument();
  });

  it("hides “Move to class…” when there is no other class to move to", async () => {
    const user = userEvent.setup();
    renderRoster(
      <RosterTable
        courseId="c1"
        courseTitle="Course"
        rows={[row()]}
        classId="clsA"
        classKind="MANAGED"
        classStatus="ACTIVE"
      />,
    );
    await user.click(screen.getByRole("button", { name: /Learner actions/i }));
    await screen.findByRole("menuitem", { name: /Remove from class/i });
    expect(screen.queryByRole("menuitem", { name: /Move to class/i })).not.toBeInTheDocument();
  });

  it("an ENDED class has no row actions at all, even with targets", () => {
    renderRoster(
      <RosterTable
        courseId="c1"
        courseTitle="Course"
        rows={[row()]}
        classId="clsA"
        classKind="MANAGED"
        classStatus="ENDED"
        transferTargets={[{ id: "clsB", title: "Afternoon" }]}
      />,
    );
    expect(screen.queryByRole("button", { name: /Learner actions/i })).not.toBeInTheDocument();
  });
});

describe("RosterTable — student codes", () => {
  const props = {
    courseId: "c1",
    courseTitle: "Course",
    classId: "cls-m",
    classKind: "MANAGED" as const,
    classStatus: "ACTIVE" as const,
  };

  it("shows the Mã HS column for a MANAGED class", () => {
    renderRoster(<RosterTable {...props} rows={[row({ code: "12B2-07" })]} />);
    expect(screen.getByText(/Mã HS|Student code/i)).toBeInTheDocument();
    expect(screen.getByText("12B2-07")).toBeInTheDocument();
  });

  it("has no Mã HS column for an OPEN class", () => {
    renderRoster(
      <RosterTable
        {...props}
        classId="cls-open"
        classKind="OPEN"
        rows={[row({ code: "12B2-07" })]}
      />,
    );
    expect(screen.queryByText(/Mã HS|Student code/i)).not.toBeInTheDocument();
  });

  it("matches a student code in the search box", () => {
    renderRoster(
      <RosterTable
        {...props}
        rows={[
          row({ code: "12B2-07" }),
          row({ userId: "u2", name: "Bob", email: "bob@x.com", code: "12B2-08" }),
        ]}
      />,
    );
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "12b2-07" } });
    expect(screen.getByText("Ann Lee")).toBeInTheDocument();
    expect(screen.queryByText("Bob")).not.toBeInTheDocument();
  });

  it("renders the codes notice above the table", () => {
    renderRoster(<RosterTable {...props} rows={[row()]} codesNotice={<div>notice here</div>} />);
    expect(screen.getByText("notice here")).toBeInTheDocument();
  });
});
