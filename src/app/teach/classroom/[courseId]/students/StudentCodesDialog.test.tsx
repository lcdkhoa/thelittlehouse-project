import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders, screen, userEvent, waitFor } from "../../../../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import type { CodeContext } from "@/lib/student-code";
import StudentCodesDialog from "./StudentCodesDialog";

const mocks = vi.hoisted(() => ({
  replace: vi.fn(),
  push: vi.fn(),
  refresh: vi.fn(),
  prefetch: vi.fn(),
  searchParams: new URLSearchParams(),
  apiFetch: vi.fn(),
}));

vi.mock("next/navigation", async () => {
  const actual = await vi.importActual<typeof import("next/navigation")>("next/navigation");
  return {
    ...actual,
    useRouter: () => ({
      replace: mocks.replace,
      push: mocks.push,
      refresh: mocks.refresh,
      prefetch: mocks.prefetch,
    }),
    useSearchParams: () => mocks.searchParams,
    usePathname: () => "/teach/classroom/c1/students",
  };
});
vi.mock("nextjs-toploader/app", () => ({
  useRouter: () => ({ replace: mocks.replace, refresh: mocks.refresh }),
}));
vi.mock("@/lib/api-fetch", () => ({ apiFetch: mocks.apiFetch }));

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

const ctx: CodeContext = {
  members: [
    {
      userId: "u1",
      name: "Phạm Minh Anh",
      email: "anh.pham@example.com",
      code: "12B2-01",
      firstJoinedAt: "2026-01-01",
    },
    {
      userId: "u2",
      name: "Trần Gia Bảo",
      email: "bao@example.com",
      code: "12B2-02",
      firstJoinedAt: "2026-01-02",
    },
    {
      userId: "u3",
      name: "Lê Ngọc Châu",
      email: "chau@example.com",
      code: "12B2-03",
      firstJoinedAt: "2026-01-03",
    },
    {
      userId: "u4",
      name: "Võ Thành Đạt",
      email: "dat@example.com",
      code: "12B2-04",
      firstJoinedAt: "2026-01-04",
    },
    {
      userId: "u5",
      name: "Nguyễn Thu Hà",
      email: "ha@example.com",
      code: "12B2-05",
      firstJoinedAt: "2026-01-05",
    },
    {
      userId: "u6",
      name: "Đặng Quốc Huy",
      email: "huy@example.com",
      code: "12B2-06",
      firstJoinedAt: "2026-01-06",
    },
    {
      userId: "u7",
      name: "Nguyễn Thị Lan",
      email: "lan@example.com",
      code: "12B2-07",
      firstJoinedAt: "2026-01-07",
    },
    {
      userId: "u8",
      name: "Hoàng Bảo Ngọc",
      email: "ngoc@example.com",
      code: "12B2-08",
      firstJoinedAt: "2026-01-08",
    },
    {
      userId: "u9",
      name: "Bùi Khánh Linh",
      email: "linh.bui@example.com",
      code: null,
      firstJoinedAt: "2026-01-09",
    },
    {
      userId: "u10",
      name: "Trịnh Đức Minh",
      email: "minh.trinh@example.com",
      code: null,
      firstJoinedAt: "2026-01-10",
    },
  ],
  reservedCodes: ["12B2-09"],
};

function renderDialog() {
  return renderWithProviders(
    <SnackbarProvider>
      <StudentCodesDialog classId="k1" classTitle="12B2" />
    </SnackbarProvider>,
    { locale: "vi" },
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.searchParams = new URLSearchParams("class=k1&codes=auto");
  mocks.apiFetch.mockImplementation(async (_url: string, init?: RequestInit) => {
    if (init?.method === "PUT") {
      const body = JSON.parse(String(init.body)) as { assignments: unknown[] };
      return jsonResponse({ success: true, data: { saved: body.assignments.length } });
    }
    return jsonResponse({ success: true, data: ctx });
  });
});

describe("StudentCodesDialog", () => {
  it("renders nothing when the codes param is absent", () => {
    mocks.searchParams = new URLSearchParams("class=k1");
    renderDialog();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(mocks.apiFetch).not.toHaveBeenCalled();
  });

  it("opens on Generate and previews the next free codes", async () => {
    renderDialog();
    expect(await screen.findByText("12B2-10")).toBeInTheDocument();
    expect(screen.getByText("12B2-11")).toBeInTheDocument();
    expect(screen.getByText(/12B2-09/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Tạo 2 mã" })).toBeInTheDocument();
  });

  it("shows patternNoHash and focuses the pattern field without calling PUT", async () => {
    const user = userEvent.setup();
    renderDialog();
    const pattern = await screen.findByRole("textbox", { name: /Mẫu mã/ });
    await user.clear(pattern);
    await user.type(pattern, "12B2");
    expect(
      await screen.findByText("Mẫu cần ít nhất một dấu # để điền số thứ tự."),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Tạo 0 mã" }));
    expect(mocks.apiFetch).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(pattern);
  });

  it("warns when renumbering the whole class changes codes", async () => {
    const user = userEvent.setup();
    renderDialog();
    await screen.findByText("12B2-10");
    const pattern = screen.getByRole("textbox", { name: /Mẫu mã/ });
    await user.clear(pattern);
    await user.type(pattern, "HS-##");
    await user.click(screen.getByLabelText(/Đánh số lại cả lớp/));
    expect(
      await screen.findByText(
        "Mã của 8 em sẽ đổi. Các file Sổ điểm đã xuất trước đây sẽ không còn khớp mã.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Mã của 10 em sẽ đổi/)).not.toBeInTheDocument();
  });

  it("sends expected code for existing students and null for uncoded when renumbering the whole class", async () => {
    const user = userEvent.setup();
    renderDialog();
    await screen.findByText("12B2-10");
    await user.click(screen.getByLabelText(/Đánh số lại cả lớp/));
    await user.click(screen.getByRole("button", { name: "Tạo 10 mã" }));
    await waitFor(() => expect(mocks.apiFetch).toHaveBeenCalledTimes(2));

    const putCall = mocks.apiFetch.mock.calls.find(
      ([, init]) => (init as RequestInit | undefined)?.method === "PUT",
    );
    expect(putCall).toBeDefined();
    const body = JSON.parse(String((putCall![1] as RequestInit).body)) as {
      assignments: { userId: string; code: string; expected: string | null }[];
    };

    const anhItem = body.assignments.find((item) => item.userId === "u1");
    const linhItem = body.assignments.find((item) => item.userId === "u9");

    expect(anhItem).toBeDefined();
    expect(anhItem?.expected).toBe("12B2-01");
    expect(linhItem).toBeDefined();
    expect(linhItem?.expected).toBeNull();
  });

  it("assigns only the valid paste rows", async () => {
    mocks.searchParams = new URLSearchParams("class=k1&codes=paste");
    const user = userEvent.setup();
    renderDialog();
    const paste = await screen.findByLabelText("Danh sách email và mã");
    await user.type(
      paste,
      "linh.bui@example.com, 12B2-10{enter}outsider@example.com, X-1{enter}just-an-email",
    );
    expect(
      await screen.findByRole("button", { name: "Gán 1 mã · bỏ qua 2 dòng" }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Gán 1 mã · bỏ qua 2 dòng" }));
    await waitFor(() => expect(mocks.apiFetch).toHaveBeenCalledTimes(2));
    expect(mocks.apiFetch).toHaveBeenNthCalledWith(
      2,
      "/api/classes/k1/student-codes",
      expect.objectContaining({
        method: "PUT",
        body: JSON.stringify({
          assignments: [{ userId: "u9", code: "12B2-10", expected: null }],
        }),
      }),
    );
  });

  it("sends only new and changed paste rows", async () => {
    mocks.searchParams = new URLSearchParams("class=k1&codes=paste");
    const user = userEvent.setup();
    renderDialog();
    const paste = await screen.findByLabelText("Danh sách email và mã");
    await user.type(
      paste,
      "linh.bui@example.com, 12B2-10{enter}anh.pham@example.com, 12B2-01{enter}bao@example.com, 12B2-03",
    );
    await user.click(await screen.findByRole("button", { name: /Gán 1 mã/ }));
    await waitFor(() => expect(mocks.apiFetch).toHaveBeenCalledTimes(2));
    expect(mocks.apiFetch).toHaveBeenNthCalledWith(
      2,
      "/api/classes/k1/student-codes",
      expect.objectContaining({
        method: "PUT",
        body: JSON.stringify({
          assignments: [{ userId: "u9", code: "12B2-10", expected: null }],
        }),
      }),
    );
  });

  it("pastes a code change and sends expected equal to the student's current code", async () => {
    mocks.searchParams = new URLSearchParams("class=k1&codes=paste");
    const user = userEvent.setup();
    renderDialog();
    const paste = await screen.findByLabelText("Danh sách email và mã");
    await user.type(paste, "anh.pham@example.com, 12B2-20");
    await user.click(await screen.findByRole("button", { name: /Gán 1 mã/ }));
    await waitFor(() => expect(mocks.apiFetch).toHaveBeenCalledTimes(2));
    expect(mocks.apiFetch).toHaveBeenNthCalledWith(
      2,
      "/api/classes/k1/student-codes",
      expect.objectContaining({
        method: "PUT",
        body: JSON.stringify({
          assignments: [{ userId: "u1", code: "12B2-20", expected: "12B2-01" }],
        }),
      }),
    );
  });

  it("shows a success toast after generating codes", async () => {
    const user = userEvent.setup();
    renderDialog();
    await screen.findByText("12B2-10");
    await user.click(screen.getByRole("button", { name: "Tạo 2 mã" }));
    expect(await screen.findByText("Đã tạo 2 mã học sinh")).toBeInTheDocument();
    expect(mocks.apiFetch).toHaveBeenCalledWith(
      "/api/classes/k1/student-codes",
      expect.objectContaining({
        method: "PUT",
        body: JSON.stringify({
          assignments: [
            { userId: "u9", code: "12B2-10", expected: null },
            { userId: "u10", code: "12B2-11", expected: null },
          ],
        }),
      }),
    );
  });

  it("falls back to HS-## when class title produces an invalid pattern", async () => {
    renderWithProviders(
      <SnackbarProvider>
        <StudentCodesDialog classId="k1" classTitle="Lớp 12B2 (2025-2026)" />
      </SnackbarProvider>,
      { locale: "vi" },
    );
    const patternInput = await screen.findByRole("textbox", { name: /Mẫu mã/ });
    expect(patternInput).toHaveValue("HS-##");
    expect(patternInput).not.toHaveAttribute("aria-invalid", "true");
  });

  it("shows a success toast after assigning paste rows", async () => {
    mocks.searchParams = new URLSearchParams("class=k1&codes=paste");
    const user = userEvent.setup();
    renderDialog();
    const paste = await screen.findByLabelText("Danh sách email và mã");
    await user.type(paste, "linh.bui@example.com, 12B2-10");
    await user.click(await screen.findByRole("button", { name: /Gán 1 mã/ }));
    expect(await screen.findByText("Đã gán 1 mã học sinh")).toBeInTheDocument();
  });

  it("falls back to saveFailed when the error key is unknown", async () => {
    const user = userEvent.setup();
    mocks.apiFetch.mockImplementation(async (_url: string, init?: RequestInit) => {
      if (init?.method === "PUT") {
        return jsonResponse({ success: false, error: "some.unknown.key" }, 500);
      }
      return jsonResponse({ success: true, data: ctx });
    });
    renderDialog();
    await screen.findByText("12B2-10");
    await user.click(screen.getByRole("button", { name: "Tạo 2 mã" }));
    expect(await screen.findByText("Không lưu được mã. Thử lại sau.")).toBeInTheDocument();
  });

  it("summarizes paste rows and shows the matched student name", async () => {
    mocks.searchParams = new URLSearchParams("class=k1&codes=paste");
    const user = userEvent.setup();
    renderDialog();
    const paste = await screen.findByLabelText("Danh sách email và mã");
    await user.type(
      paste,
      "linh.bui@example.com, 12B2-10{enter}outsider@example.com, X-1{enter}just-an-email",
    );
    expect(await screen.findByText("1 gán mới")).toBeInTheDocument();
    expect(screen.getByText("1 chưa ở trong lớp")).toBeInTheDocument();
    expect(screen.getByText("1 dòng lỗi")).toBeInTheDocument();
    expect(screen.getByText("Bùi Khánh Linh")).toBeInTheDocument();
  });

  it("reloads the context and keeps the dialog open on a 409", async () => {
    const user = userEvent.setup();
    mocks.apiFetch.mockImplementation(async (_url: string, init?: RequestInit) => {
      if (init?.method === "PUT") {
        return jsonResponse(
          {
            success: false,
            error: "errors.studentCodes.conflict",
            details: { conflicts: [] },
          },
          409,
        );
      }
      return jsonResponse({ success: true, data: ctx });
    });
    renderDialog();
    await screen.findByText("12B2-10");
    await user.click(screen.getByRole("button", { name: "Tạo 2 mã" }));
    expect(
      await screen.findByText("Dữ liệu lớp vừa thay đổi. Đã tải lại, hãy xem lại trước khi lưu."),
    ).toBeInTheDocument();
    expect(mocks.apiFetch).toHaveBeenCalledTimes(3);
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("closes and refreshes after a successful save", async () => {
    const user = userEvent.setup();
    renderDialog();
    await screen.findByText("12B2-10");
    await user.click(screen.getByRole("button", { name: "Tạo 2 mã" }));
    await waitFor(() =>
      expect(mocks.replace).toHaveBeenCalledWith("/teach/classroom/c1/students?class=k1"),
    );
    expect(mocks.refresh).toHaveBeenCalled();
  });
});
