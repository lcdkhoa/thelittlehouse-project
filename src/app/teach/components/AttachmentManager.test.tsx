import { describe, it, expect, vi, beforeEach } from "vitest";
import type { ReactNode } from "react";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import AttachmentManager from "./AttachmentManager";

vi.mock("@/contexts/OwnerEntitlementContext", () => ({
  useOwnerLimit: () => 10,
}));

const withSnackbar = (node: ReactNode) => <SnackbarProvider>{node}</SnackbarProvider>;
const render = (node: ReactNode) => renderWithProviders(withSnackbar(node), { locale: "vi" });

const ROW = {
  id: "a1",
  name: "Syllabus",
  fileName: "syllabus.pdf",
  mime: "application/pdf",
  sizeBytes: 2048,
  lessonId: null,
  sortOrder: 0,
  createdAt: "2026-08-05T00:00:00.000Z",
};

function mockFetch(handlers: Record<string, () => unknown>) {
  global.fetch = vi.fn(async (url: string, init?: RequestInit) => {
    const key = `${init?.method ?? "GET"} ${String(url).split("?")[0]}`;
    const handler = handlers[key];
    if (!handler) throw new Error(`unmocked: ${key}`);
    return { ok: true, status: 200, json: async () => handler() } as never;
  }) as never;
}

beforeEach(() => vi.clearAllMocks());

describe("AttachmentManager", () => {
  it("liệt kê tệp đã có", async () => {
    mockFetch({
      "GET /api/courses/c1/attachments": () => ({ success: true, data: { attachments: [ROW] } }),
    });
    render(<AttachmentManager courseId="c1" lessonId={null} />);
    expect(await screen.findByText("Syllabus")).toBeInTheDocument();
  });

  it("hiện trạng thái rỗng khi chưa có tệp", async () => {
    mockFetch({
      "GET /api/courses/c1/attachments": () => ({ success: true, data: { attachments: [] } }),
    });
    render(<AttachmentManager courseId="c1" lessonId={null} />);
    expect(await screen.findByText("Chưa có tệp nào.")).toBeInTheDocument();
  });

  it("không crash khi response thiếu attachments (mock lỏng ở nơi khác trả data:{})", async () => {
    mockFetch({
      "GET /api/courses/c1/attachments": () => ({ success: true, data: {} }),
    });
    render(<AttachmentManager courseId="c1" lessonId={null} />);
    expect(await screen.findByText("Chưa có tệp nào.")).toBeInTheDocument();
  });

  it("hiện hạn mức MB theo tier của CHỦ KHOÁ trong dòng gợi ý", async () => {
    mockFetch({
      "GET /api/courses/c1/attachments": () => ({ success: true, data: { attachments: [] } }),
    });
    render(<AttachmentManager courseId="c1" lessonId={null} />);
    expect(await screen.findByText(/tối đa 10 MB mỗi tệp/)).toBeInTheDocument();
  });

  it("upload chạy đủ 3 bước presign → PUT → register", async () => {
    const calls: string[] = [];
    global.fetch = vi.fn(async (url: string, init?: RequestInit) => {
      const key = `${init?.method ?? "GET"} ${String(url).split("?")[0]}`;
      calls.push(key);
      if (key === "GET /api/courses/c1/attachments") {
        return {
          ok: true,
          json: async () => ({ success: true, data: { attachments: [] } }),
        } as never;
      }
      if (key === "POST /api/courses/c1/attachments/upload-url") {
        return {
          ok: true,
          json: async () => ({
            success: true,
            data: { uploadUrl: "https://r2.example/PUT", key: "courses/c1/attachments/x.pdf" },
          }),
        } as never;
      }
      if (key === "PUT https://r2.example/PUT")
        return { ok: true, json: async () => ({}) } as never;
      if (key === "POST /api/courses/c1/attachments") {
        return {
          ok: true,
          json: async () => ({ success: true, data: { attachment: ROW } }),
        } as never;
      }
      throw new Error(`unmocked: ${key}`);
    }) as never;

    render(<AttachmentManager courseId="c1" lessonId={null} />);
    await screen.findByText("Chưa có tệp nào.");
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File(["x"], "syllabus.pdf", { type: "application/pdf" });
    await userEvent.upload(input, file);

    await waitFor(() => {
      expect(calls).toContain("POST /api/courses/c1/attachments/upload-url");
      expect(calls).toContain("PUT https://r2.example/PUT");
      expect(calls).toContain("POST /api/courses/c1/attachments");
    });
  });

  it("KHÔNG register khi PUT lên R2 thất bại", async () => {
    const calls: string[] = [];
    global.fetch = vi.fn(async (url: string, init?: RequestInit) => {
      const key = `${init?.method ?? "GET"} ${String(url).split("?")[0]}`;
      calls.push(key);
      if (key === "GET /api/courses/c1/attachments") {
        return {
          ok: true,
          json: async () => ({ success: true, data: { attachments: [] } }),
        } as never;
      }
      if (key === "POST /api/courses/c1/attachments/upload-url") {
        return {
          ok: true,
          json: async () => ({
            success: true,
            data: { uploadUrl: "https://r2.example/PUT", key: "courses/c1/attachments/x.pdf" },
          }),
        } as never;
      }
      if (key === "PUT https://r2.example/PUT") return { ok: false, status: 500 } as never;
      throw new Error(`unmocked: ${key}`);
    }) as never;

    render(<AttachmentManager courseId="c1" lessonId={null} />);
    await screen.findByText("Chưa có tệp nào.");
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    await userEvent.upload(input, new File(["x"], "a.pdf", { type: "application/pdf" }));

    await waitFor(() => expect(calls).toContain("PUT https://r2.example/PUT"));
    expect(calls).not.toContain("POST /api/courses/c1/attachments");
  });

  it("hiện lỗi ở TẦNG FIELD khi server trả key lỗi kèm field (không dùng toast)", async () => {
    global.fetch = vi.fn(async (url: string, init?: RequestInit) => {
      const key = `${init?.method ?? "GET"} ${String(url).split("?")[0]}`;
      if (key === "GET /api/courses/c1/attachments") {
        return {
          ok: true,
          json: async () => ({ success: true, data: { attachments: [] } }),
        } as never;
      }
      return {
        ok: false,
        status: 413,
        json: async () => ({
          success: false,
          error: "errors.field.attachmentTooLarge",
          field: "file",
        }),
      } as never;
    }) as never;

    render(<AttachmentManager courseId="c1" lessonId={null} />);
    await screen.findByText("Chưa có tệp nào.");
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    await userEvent.upload(input, new File(["x"], "big.pdf", { type: "application/pdf" }));

    expect(
      await screen.findByText("Tệp này vượt quá dung lượng cho phép của gói bạn đang dùng."),
    ).toBeInTheDocument();
  });
});

const LESSON_ROW = { ...ROW, id: "a2", name: "Slide bài 1", lessonId: "l1" };

describe("panel tệp nâng cấp (D-331)", () => {
  it("bài học: có 2 thẻ phạm vi", async () => {
    mockFetch({
      "GET /api/courses/c1/attachments": () => ({
        success: true,
        data: { attachments: [LESSON_ROW] },
      }),
    });
    render(<AttachmentManager courseId="c1" lessonId="l1" />);
    // ModernTabs renders a MUI ToggleButtonGroup — accessible role is "button",
    // not "tab" (no `role="tab"` in that shared component).
    expect(await screen.findByRole("button", { name: /Tệp của bài này/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Tệp của khoá học/ })).toBeInTheDocument();
  });

  it("cấp khoá: KHÔNG có thẻ phạm vi (đang ở chính phạm vi đó rồi)", async () => {
    mockFetch({
      "GET /api/courses/c1/attachments": () => ({ success: true, data: { attachments: [ROW] } }),
    });
    render(<AttachmentManager courseId="c1" lessonId={null} />);
    await screen.findByText("Syllabus");
    expect(screen.queryByRole("group", { name: "Tệp của bài học" })).not.toBeInTheDocument();
  });

  it("thẻ Tệp của khoá học chỉ đọc — không có nút xoá", async () => {
    mockFetch({
      "GET /api/courses/c1/attachments": () => ({
        success: true,
        data: { attachments: [LESSON_ROW] },
      }),
    });
    render(<AttachmentManager courseId="c1" lessonId="l1" />);
    await userEvent.click(await screen.findByRole("button", { name: /Tệp của khoá học/ }));
    await screen.findByText(/hiện ở mọi bài/i);
    expect(screen.queryByRole("button", { name: "Xoá" })).not.toBeInTheDocument();
  });

  it("ẩn dropzone khi đang xem thẻ readonly 'Tệp của khoá học' (M9)", async () => {
    mockFetch({
      "GET /api/courses/c1/attachments": () => ({
        success: true,
        data: { attachments: [LESSON_ROW] },
      }),
    });
    render(<AttachmentManager courseId="c1" lessonId="l1" />);
    await screen.findByRole("button", { name: /Tệp của bài này/ });
    expect(document.querySelector('input[type="file"]')).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: /Tệp của khoá học/ }));
    expect(document.querySelector('input[type="file"]')).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: /Tệp của bài này/ }));
    expect(document.querySelector('input[type="file"]')).toBeInTheDocument();
  });

  it("hiện nhãn loại tệp và dung lượng", async () => {
    mockFetch({
      "GET /api/courses/c1/attachments": () => ({ success: true, data: { attachments: [ROW] } }),
    });
    render(<AttachmentManager courseId="c1" lessonId={null} />);
    expect(await screen.findByText("PDF")).toBeInTheDocument();
    expect(screen.getByText(/2 KB/)).toBeInTheDocument();
  });

  it("có đường tải về trỏ qua route download, KHÔNG trỏ thẳng R2", async () => {
    mockFetch({
      "GET /api/courses/c1/attachments": () => ({ success: true, data: { attachments: [ROW] } }),
    });
    render(<AttachmentManager courseId="c1" lessonId={null} />);
    const link = await screen.findByRole("link", { name: /Tải về/ });
    expect(link).toHaveAttribute("href", "/api/attachments/a1/download");
  });

  it("đổi tên tại chỗ rồi lưu qua PATCH", async () => {
    const patch = vi.fn(() => ({
      success: true,
      data: { attachment: { id: "a1", name: "Đề cương", lessonId: null, sortOrder: 0 } },
    }));
    mockFetch({
      "GET /api/courses/c1/attachments": () => ({ success: true, data: { attachments: [ROW] } }),
      "PATCH /api/attachments/a1": patch,
    });
    render(<AttachmentManager courseId="c1" lessonId={null} />);
    await userEvent.click(await screen.findByRole("button", { name: /Đổi tên/ }));
    const input = screen.getByRole("textbox", { name: /Đổi tên/ });
    await userEvent.clear(input);
    await userEvent.type(input, "Đề cương");
    await userEvent.click(screen.getByRole("button", { name: "Lưu" }));
    await waitFor(() => expect(patch).toHaveBeenCalled());
    expect(await screen.findByText("Đề cương")).toBeInTheDocument();
  });

  it("huỷ đổi tên thì giữ tên cũ và không gọi API", async () => {
    const patch = vi.fn();
    mockFetch({
      "GET /api/courses/c1/attachments": () => ({ success: true, data: { attachments: [ROW] } }),
      "PATCH /api/attachments/a1": patch,
    });
    render(<AttachmentManager courseId="c1" lessonId={null} />);
    await userEvent.click(await screen.findByRole("button", { name: /Đổi tên/ }));
    await userEvent.click(screen.getByRole("button", { name: "Huỷ" }));
    expect(patch).not.toHaveBeenCalled();
    expect(screen.getByText("Syllabus")).toBeInTheDocument();
  });

  it("tên rỗng không lưu được", async () => {
    const patch = vi.fn();
    mockFetch({
      "GET /api/courses/c1/attachments": () => ({ success: true, data: { attachments: [ROW] } }),
      "PATCH /api/attachments/a1": patch,
    });
    render(<AttachmentManager courseId="c1" lessonId={null} />);
    await userEvent.click(await screen.findByRole("button", { name: /Đổi tên/ }));
    await userEvent.clear(screen.getByRole("textbox", { name: /Đổi tên/ }));
    await userEvent.click(screen.getByRole("button", { name: "Lưu" }));
    expect(patch).not.toHaveBeenCalled();
  });

  it("xoá hỏi ngay tại dòng, KHÔNG dùng window.confirm", async () => {
    const confirmSpy = vi.spyOn(window, "confirm");
    // `remove()` không đọc body của response DELETE (giống hành vi D-329 gốc),
    // nên `mockFetch`'s lazy `json()` không phải cách quan sát được gọi hay
    // chưa — khẳng định hành vi NGƯỜI DÙNG THẤY (dòng biến mất) thay vì chi
    // tiết triển khai (mock có bị gọi hay không).
    mockFetch({
      "GET /api/courses/c1/attachments": () => ({ success: true, data: { attachments: [ROW] } }),
      "DELETE /api/attachments/a1": () => ({ success: true, data: { deleted: true } }),
    });
    render(<AttachmentManager courseId="c1" lessonId={null} />);
    await userEvent.click(await screen.findByRole("button", { name: "Xoá" }));
    expect(confirmSpy).not.toHaveBeenCalled();
    expect(await screen.findByText("Xoá tệp này?")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Xoá" }));
    await waitFor(() => expect(screen.queryByText("Syllabus")).not.toBeInTheDocument());
  });

  it("hiện spinner trên nút Xoá trong lúc DELETE đang chạy", async () => {
    let resolveDelete!: (v: unknown) => void;
    global.fetch = vi.fn(async (url: string, init?: RequestInit) => {
      const key = `${init?.method ?? "GET"} ${String(url).split("?")[0]}`;
      if (key === "GET /api/courses/c1/attachments") {
        return {
          ok: true,
          json: async () => ({ success: true, data: { attachments: [ROW] } }),
        } as never;
      }
      if (key === "DELETE /api/attachments/a1") {
        return new Promise((resolve) => {
          resolveDelete = () =>
            resolve({ ok: true, json: async () => ({ success: true }) } as never);
        }) as never;
      }
      throw new Error(`unmocked: ${key}`);
    }) as never;

    render(<AttachmentManager courseId="c1" lessonId={null} />);
    await userEvent.click(await screen.findByRole("button", { name: "Xoá" }));
    await userEvent.click(screen.getByRole("button", { name: "Xoá" }));

    expect(await screen.findByRole("progressbar")).toBeInTheDocument();
    resolveDelete();
    await waitFor(() => expect(screen.queryByText("Syllabus")).not.toBeInTheDocument());
  });

  it("bấm Giữ lại thì không xoá", async () => {
    const del = vi.fn();
    mockFetch({
      "GET /api/courses/c1/attachments": () => ({ success: true, data: { attachments: [ROW] } }),
      "DELETE /api/attachments/a1": del,
    });
    render(<AttachmentManager courseId="c1" lessonId={null} />);
    await userEvent.click(await screen.findByRole("button", { name: "Xoá" }));
    await userEvent.click(await screen.findByRole("button", { name: "Giữ lại" }));
    expect(del).not.toHaveBeenCalled();
    expect(screen.getByText("Syllabus")).toBeInTheDocument();
  });
});

describe("AttachmentManager — onChanged (H1)", () => {
  it("gọi onChanged sau khi upload xong một tệp ở phạm vi KHOÁ", async () => {
    const onChanged = vi.fn();
    global.fetch = vi.fn(async (url: string, init?: RequestInit) => {
      const u = String(url);
      if (u.includes("/upload-url")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            success: true,
            data: { uploadUrl: "https://r2.example/put", key: "courses/c1/attachments/x.pdf" },
          }),
        } as never;
      }
      if (u === "https://r2.example/put") return { ok: true, status: 200 } as never;
      if (init?.method === "POST") {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            success: true,
            data: {
              attachment: {
                id: "a9",
                name: "moi.pdf",
                fileName: "moi.pdf",
                mime: "application/pdf",
                sizeBytes: 10,
                lessonId: null,
              },
            },
          }),
        } as never;
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({ success: true, data: { attachments: [] } }),
      } as never;
    }) as never;

    render(<AttachmentManager courseId="c1" lessonId={null} onChanged={onChanged} />);

    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    await userEvent.upload(input, new File(["x"], "moi.pdf", { type: "application/pdf" }));

    await waitFor(() => expect(onChanged).toHaveBeenCalled());
  });

  it("gọi onChanged sau khi xoá xong", async () => {
    const onChanged = vi.fn();
    global.fetch = vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === "DELETE") return { ok: true, status: 200 } as never;
      return {
        ok: true,
        status: 200,
        json: async () => ({
          success: true,
          data: {
            attachments: [
              {
                id: "a1",
                name: "Đề cương",
                fileName: "de-cuong.pdf",
                mime: "application/pdf",
                sizeBytes: 1024,
                lessonId: null,
              },
            ],
          },
        }),
      } as never;
    }) as never;

    render(<AttachmentManager courseId="c1" lessonId={null} onChanged={onChanged} />);
    await screen.findByText("Đề cương");

    await userEvent.click(screen.getByLabelText("Xoá"));
    await userEvent.click(screen.getByRole("button", { name: "Xoá" }));

    await waitFor(() => expect(onChanged).toHaveBeenCalled());
  });

  it("KHÔNG gọi onChanged khi thao tác thất bại (xoá lỗi)", async () => {
    const onChanged = vi.fn();
    global.fetch = vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === "DELETE") return { ok: false, status: 500 } as never;
      return {
        ok: true,
        status: 200,
        json: async () => ({
          success: true,
          data: {
            attachments: [
              {
                id: "a1",
                name: "Đề cương",
                fileName: "de-cuong.pdf",
                mime: "application/pdf",
                sizeBytes: 1024,
                lessonId: null,
              },
            ],
          },
        }),
      } as never;
    }) as never;

    render(<AttachmentManager courseId="c1" lessonId={null} onChanged={onChanged} />);
    await screen.findByText("Đề cương");
    await userEvent.click(screen.getByLabelText("Xoá"));
    await userEvent.click(screen.getByRole("button", { name: "Xoá" }));

    await waitFor(() => expect(screen.getByText("Đề cương")).toBeInTheDocument());
    expect(onChanged).not.toHaveBeenCalled();
  });
});
