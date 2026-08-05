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
