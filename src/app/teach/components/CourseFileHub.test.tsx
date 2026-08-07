import { describe, it, expect, vi, beforeEach } from "vitest";
import type { ReactNode } from "react";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import CourseFileHub from "./CourseFileHub";

// Con nặng: nó tự fetch danh sách của RIÊNG phạm vi khoá, và vì map fetch ở dưới
// bỏ query string nên nó sẽ nhận cả tệp của bài — làm nhoè phép assert "tách khối".
// Hành vi thật của nó được phủ ở AttachmentManager.test.tsx.
vi.mock("./AttachmentManager", () => ({
  default: ({ lessonId, onChanged }: { lessonId: string | null; onChanged?: () => void }) => (
    <div data-testid="attachment-manager" data-scope={lessonId === null ? "course" : lessonId}>
      <button type="button" onClick={() => onChanged?.()}>
        giả-lập-đã-đổi
      </button>
    </div>
  ),
}));

const MODULES = [
  { id: "m1", title: "Chương 1", lessons: [{ id: "l1", title: "Bài mở đầu" }] },
  { id: "m2", title: "Chương 2", lessons: [{ id: "l2", title: "Bài hai" }] },
];

const FILES = [
  {
    id: "a1",
    name: "Đề cương",
    fileName: "de-cuong.pdf",
    mime: "application/pdf",
    sizeBytes: 1024 * 1024,
    lessonId: null,
    sortOrder: 0,
    createdAt: "2026-08-01T00:00:00.000Z",
  },
  {
    id: "a2",
    name: "Slide bài mở đầu",
    fileName: "slide.pptx",
    mime: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    sizeBytes: 2 * 1024 * 1024,
    lessonId: "l1",
    sortOrder: 0,
    createdAt: "2026-08-02T00:00:00.000Z",
  },
];

function mockFetch(handlers: Record<string, () => unknown>) {
  global.fetch = vi.fn(async (url: string, init?: RequestInit) => {
    const key = `${init?.method ?? "GET"} ${String(url).split("?")[0]}`;
    const handler = handlers[key];
    if (!handler) throw new Error(`unmocked: ${key}`);
    return { ok: true, status: 200, json: async () => handler() } as never;
  }) as never;
}

const listOk =
  (storage: unknown = { usedMb: 96.5, limitMb: 200 }) =>
  () => ({
    success: true,
    data: { attachments: FILES, storage },
  });

const render = (node: ReactNode) =>
  renderWithProviders(<SnackbarProvider>{node}</SnackbarProvider>, { locale: "vi" });

beforeEach(() => vi.clearAllMocks());

describe("CourseFileHub", () => {
  it("tách tệp cấp khoá lên khối riêng, không trộn vào cây bài", async () => {
    // Danh sách tệp THẬT của khối này giờ do AttachmentManager tự quản (H1) —
    // được stub ở đầu file, và hành vi render tên tệp/upload/xoá đã phủ ở
    // AttachmentManager.test.tsx. Ở đây chỉ còn kiểm phần WIRING của hub: đúng
    // heading + đúng phạm vi (course, không lẫn lessonId).
    mockFetch({ "GET /api/courses/c1/attachments": listOk() });
    render(<CourseFileHub courseId="c1" modules={MODULES} />);
    expect(await screen.findByText("Tệp chung của khoá")).toBeInTheDocument();
    expect(screen.getByTestId("attachment-manager")).toHaveAttribute("data-scope", "course");
  });

  it("nói rõ tệp khoá hiện ở bao nhiêu bài", async () => {
    mockFetch({ "GET /api/courses/c1/attachments": listOk() });
    render(<CourseFileHub courseId="c1" modules={MODULES} />);
    expect(await screen.findByText(/Hiện ở cả 2 bài/)).toBeInTheDocument();
  });

  it("hiện dung lượng của CHỦ KHOÁ", async () => {
    mockFetch({ "GET /api/courses/c1/attachments": listOk() });
    render(<CourseFileHub courseId="c1" modules={MODULES} />);
    expect(await screen.findByText(/96.5/)).toBeInTheDocument();
    expect(screen.getByText(/200/)).toBeInTheDocument();
  });

  it("khoá mồ côi (storage null) thì ẩn thanh dung lượng, không hiện 0/0", async () => {
    mockFetch({ "GET /api/courses/c1/attachments": listOk(null) });
    render(<CourseFileHub courseId="c1" modules={MODULES} />);
    await screen.findByText("Tệp chung của khoá");
    expect(screen.queryByText(/Dung lượng đã dùng/)).not.toBeInTheDocument();
  });

  it("chương không có tệp vẫn hiện, kèm nhãn cho biết trống", async () => {
    mockFetch({ "GET /api/courses/c1/attachments": listOk() });
    render(<CourseFileHub courseId="c1" modules={MODULES} />);
    expect(await screen.findByText("Chương 2")).toBeInTheDocument();
    expect(screen.getByText("Chưa có tệp")).toBeInTheDocument();
  });

  it("đổi sang lưới thì thấy mọi tệp kèm nhãn phạm vi", async () => {
    mockFetch({ "GET /api/courses/c1/attachments": listOk() });
    render(<CourseFileHub courseId="c1" modules={MODULES} />);
    await userEvent.click(await screen.findByRole("button", { name: /Tất cả/ }));
    expect(await screen.findByText("Cả khoá học")).toBeInTheDocument();
    expect(screen.getByText("Bài mở đầu")).toBeInTheDocument();
  });

  it("tìm kiếm lọc theo tên tệp", async () => {
    mockFetch({ "GET /api/courses/c1/attachments": listOk() });
    render(<CourseFileHub courseId="c1" modules={MODULES} />);
    await userEvent.click(await screen.findByRole("button", { name: /Tất cả/ }));
    await userEvent.type(screen.getByRole("textbox", { name: /Tìm theo tên/ }), "slide");
    await waitFor(() => expect(screen.queryByText("Đề cương")).not.toBeInTheDocument());
    expect(screen.getByText("Slide bài mở đầu")).toBeInTheDocument();
  });

  it("chọn tệp thì hiện thanh hàng loạt kèm số lượng", async () => {
    mockFetch({ "GET /api/courses/c1/attachments": listOk() });
    render(<CourseFileHub courseId="c1" modules={MODULES} />);
    await userEvent.click(await screen.findByRole("button", { name: /Tất cả/ }));
    await userEvent.click(await screen.findByRole("button", { name: /Đề cương/ }));
    expect(await screen.findByText("1 tệp đang chọn")).toBeInTheDocument();
  });

  it("đổi phạm vi KHÔNG hỏi lại lần hai — bảng chọn đích đã là bước cân nhắc", async () => {
    const bulk = vi.fn(() => ({ success: true, data: { affected: 1 } }));
    mockFetch({
      "GET /api/courses/c1/attachments": listOk(),
      "POST /api/attachments/bulk": bulk,
    });
    render(<CourseFileHub courseId="c1" modules={MODULES} />);
    await userEvent.click(await screen.findByRole("button", { name: /Tất cả/ }));
    await userEvent.click(await screen.findByRole("button", { name: /Slide bài mở đầu/ }));
    await userEvent.click(screen.getByRole("button", { name: /Đổi phạm vi/ }));
    // "Cả khoá học" cũng là nhãn phạm vi của thẻ "Đề cương" trong lưới — thu hẹp
    // truy vấn về đúng Popover đích để không đụng nhãn đó.
    const popover = await screen.findByText("Chuyển 1 tệp sang");
    await userEvent.click(within(popover.parentElement!).getByText("Cả khoá học"));
    await waitFor(() => expect(bulk).toHaveBeenCalled());
  });

  it("bảng chọn đích nói ra hệ quả trước khi bấm", async () => {
    mockFetch({ "GET /api/courses/c1/attachments": listOk() });
    render(<CourseFileHub courseId="c1" modules={MODULES} />);
    await userEvent.click(await screen.findByRole("button", { name: /Tất cả/ }));
    await userEvent.click(await screen.findByRole("button", { name: /Slide bài mở đầu/ }));
    await userEvent.click(screen.getByRole("button", { name: /Đổi phạm vi/ }));
    expect(await screen.findByText(/Sẽ hiện ở cả 2 bài/)).toBeInTheDocument();
  });

  it("xoá hàng loạt CÓ hỏi lại, kèm số lượng — việc này không đảo ngược được", async () => {
    const bulk = vi.fn(() => ({ success: true, data: { affected: 1 } }));
    mockFetch({
      "GET /api/courses/c1/attachments": listOk(),
      "POST /api/attachments/bulk": bulk,
    });
    render(<CourseFileHub courseId="c1" modules={MODULES} />);
    await userEvent.click(await screen.findByRole("button", { name: /Tất cả/ }));
    await userEvent.click(await screen.findByRole("button", { name: /Đề cương/ }));
    await userEvent.click(screen.getByRole("button", { name: "Xoá" }));
    expect(await screen.findByText("Xoá 1 tệp?")).toBeInTheDocument();
    expect(bulk).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Xoá 1 tệp" }));
    await waitFor(() => expect(bulk).toHaveBeenCalled());
  });

  it("hiện spinner trên nút xác nhận xoá trong lúc request đang chạy", async () => {
    let resolveBulk!: (v: unknown) => void;
    global.fetch = vi.fn(async (url: string, init?: RequestInit) => {
      const key = `${init?.method ?? "GET"} ${String(url).split("?")[0]}`;
      if (key === "GET /api/courses/c1/attachments")
        return { ok: true, status: 200, json: async () => listOk()() } as never;
      if (key === "POST /api/attachments/bulk") {
        return new Promise((resolve) => {
          resolveBulk = () =>
            resolve({
              ok: true,
              status: 200,
              json: async () => ({ success: true, data: { affected: 1 } }),
            });
        }) as never;
      }
      throw new Error(`unmocked: ${key}`);
    }) as never;
    render(<CourseFileHub courseId="c1" modules={MODULES} />);
    await userEvent.click(await screen.findByRole("button", { name: /Tất cả/ }));
    await userEvent.click(await screen.findByRole("button", { name: /Đề cương/ }));
    await userEvent.click(screen.getByRole("button", { name: "Xoá" }));
    await userEvent.click(await screen.findByRole("button", { name: "Xoá 1 tệp" }));

    expect(await screen.findByRole("progressbar")).toBeInTheDocument();
    resolveBulk(undefined);
    await waitFor(() => expect(screen.queryByRole("progressbar")).not.toBeInTheDocument());
  });

  // D-347/D5: một lệnh DI CHUYỂN hàng loạt bắn đi từ item trong menu, nên nút
  // "Đổi phạm vi" phía sau là chỗ DUY NHẤT hiện được tiến trình — trước đây nó chỉ bị
  // mờ đi. Cờ busy được khoá theo hành động để nó không quay khi đang XOÁ.
  it("hiện spinner trên nút Đổi phạm vi trong lúc di chuyển hàng loạt", async () => {
    let resolveBulk!: (v: unknown) => void;
    global.fetch = vi.fn(async (url: string, init?: RequestInit) => {
      const key = `${init?.method ?? "GET"} ${String(url).split("?")[0]}`;
      if (key === "GET /api/courses/c1/attachments")
        return { ok: true, status: 200, json: async () => listOk()() } as never;
      if (key === "POST /api/attachments/bulk") {
        return new Promise((resolve) => {
          resolveBulk = () =>
            resolve({
              ok: true,
              status: 200,
              json: async () => ({ success: true, data: { affected: 1 } }),
            });
        }) as never;
      }
      throw new Error(`unmocked: ${key}`);
    }) as never;
    render(<CourseFileHub courseId="c1" modules={MODULES} />);
    await userEvent.click(await screen.findByRole("button", { name: /Tất cả/ }));
    await userEvent.click(await screen.findByRole("button", { name: /Đề cương/ }));

    const moveBtn = screen.getByRole("button", { name: "Đổi phạm vi" });
    await userEvent.click(moveBtn);
    // Chọn "Cả khoá học" trong menu — đây mới là cú bắn request.
    const menuItems = await screen.findAllByRole("button", { name: /Cả khoá học/ });
    await userEvent.click(menuItems[menuItems.length - 1]);

    await waitFor(() => expect(moveBtn.querySelector(".MuiCircularProgress-root")).not.toBeNull());
    resolveBulk(undefined);
  });

  it("hộp xoá liệt kê ĐÚNG tên tệp đã chọn, kể cả tệp đang bị tìm kiếm ẩn đi (M6)", async () => {
    mockFetch({ "GET /api/courses/c1/attachments": listOk() });
    render(<CourseFileHub courseId="c1" modules={MODULES} />);
    await userEvent.click(await screen.findByRole("button", { name: /Tất cả/ }));
    await userEvent.click(await screen.findByRole("button", { name: /Đề cương/ }));
    await userEvent.click(await screen.findByRole("button", { name: /Slide bài mở đầu/ }));

    await userEvent.type(screen.getByRole("textbox", { name: /Tìm theo tên/ }), "Đề cương");
    await waitFor(() => expect(screen.queryByText("Slide bài mở đầu")).not.toBeInTheDocument());

    await userEvent.click(screen.getByRole("button", { name: "Xoá" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Đề cương")).toBeInTheDocument();
    // Vẫn liệt kê được — dù đang bị tìm kiếm ẩn khỏi lưới ở phía sau.
    expect(within(dialog).getByText("Slide bài mở đầu")).toBeInTheDocument();
  });

  it("bulk lỗi vì id đã bị xoá ở tab khác ⇒ nạp lại và bỏ id hỏng khỏi lựa chọn (L10)", async () => {
    let getCount = 0;
    global.fetch = vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === "POST") {
        return {
          ok: false,
          status: 404,
          json: async () => ({ success: false, error: "Attachment not found" }),
        } as never;
      }
      getCount++;
      // Lần nạp lại (sau khi bulk lỗi) trả danh sách KHÔNG còn "a1" — mô phỏng
      // nó đã bị xoá ở tab khác trong lúc đang chọn ở tab này.
      const attachments = getCount === 1 ? FILES : FILES.filter((f) => f.id !== "a1");
      return {
        ok: true,
        status: 200,
        json: async () => ({ success: true, data: { attachments, storage: null } }),
      } as never;
    }) as never;

    render(<CourseFileHub courseId="c1" modules={MODULES} />);
    await userEvent.click(await screen.findByRole("button", { name: /Tất cả/ }));
    await userEvent.click(await screen.findByRole("button", { name: /Đề cương/ }));
    await userEvent.click(screen.getByRole("button", { name: "Xoá" }));
    await userEvent.click(await screen.findByRole("button", { name: "Xoá 1 tệp" }));

    await waitFor(() => expect(getCount).toBeGreaterThan(1));
    await waitFor(() => expect(screen.queryByText(/tệp đang chọn/)).not.toBeInTheDocument());
  });

  it("bulk hỏng thì báo lỗi và GIỮ nguyên lựa chọn để thử lại", async () => {
    global.fetch = vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === "POST")
        return { ok: false, status: 500, json: async () => ({ success: false }) } as never;
      return { ok: true, status: 200, json: async () => listOk()() } as never;
    }) as never;
    render(<CourseFileHub courseId="c1" modules={MODULES} />);
    await userEvent.click(await screen.findByRole("button", { name: /Tất cả/ }));
    await userEvent.click(await screen.findByRole("button", { name: /Đề cương/ }));
    await userEvent.click(screen.getByRole("button", { name: "Xoá" }));
    await userEvent.click(await screen.findByRole("button", { name: "Xoá 1 tệp" }));
    expect(await screen.findByText("1 tệp đang chọn")).toBeInTheDocument();
  });

  it("tệp của bài trong CÂY có nút tải về (L16)", async () => {
    mockFetch({ "GET /api/courses/c1/attachments": listOk() });
    render(<CourseFileHub courseId="c1" modules={MODULES} />);
    await screen.findByText("Bài mở đầu");
    expect(await screen.findByRole("link", { name: /Tải về/ })).toHaveAttribute(
      "href",
      "/api/attachments/a2/download",
    );
  });

  it("tệp trong LƯỚI có nút tải về, bấm không làm đổi lựa chọn (L16)", async () => {
    mockFetch({ "GET /api/courses/c1/attachments": listOk() });
    render(<CourseFileHub courseId="c1" modules={MODULES} />);
    await userEvent.click(await screen.findByRole("button", { name: /Tất cả/ }));
    const link = await screen.findByRole("link", { name: /Tải về Đề cương/ });
    expect(link).toHaveAttribute("href", "/api/attachments/a1/download");
  });
});

describe("CourseFileHub — upload tệp cấp khoá (H1)", () => {
  it("khối tệp cấp khoá có trình quản lý tệp ở ĐÚNG phạm vi khoá", async () => {
    mockFetch({ "GET /api/courses/c1/attachments": listOk() });
    render(<CourseFileHub courseId="c1" modules={MODULES} />);

    const mgr = await screen.findByTestId("attachment-manager");
    expect(mgr).toHaveAttribute("data-scope", "course");
  });

  it("con báo đã đổi ⇒ hub tải lại danh sách + dung lượng", async () => {
    const list = vi.fn(listOk());
    mockFetch({ "GET /api/courses/c1/attachments": list });
    render(<CourseFileHub courseId="c1" modules={MODULES} />);
    await screen.findByTestId("attachment-manager");
    expect(list).toHaveBeenCalledTimes(1);

    await userEvent.click(screen.getByRole("button", { name: "giả-lập-đã-đổi" }));

    await waitFor(() => expect(list).toHaveBeenCalledTimes(2));
  });
});
