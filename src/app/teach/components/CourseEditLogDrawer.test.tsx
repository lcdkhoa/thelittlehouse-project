import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders, screen, userEvent, waitFor } from "../../../../test/render";
import CourseEditLogDrawer from "./CourseEditLogDrawer";

function okJson(data: unknown) {
  return Promise.resolve({
    ok: true,
    json: () => Promise.resolve({ success: true, data }),
  } as Response);
}

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("CourseEditLogDrawer", () => {
  it("fetches page 1 on open and renders action, target, count range, deleted actor, impersonation, and fields", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(() =>
      okJson({
        items: [
          {
            id: "l1",
            at: "2026-12-08T01:05:00.000Z",
            firstAt: "2026-12-08T01:00:00.000Z",
            count: 3,
            action: "UPDATE",
            targetType: "QUIZ",
            targetLabel: "Bài kiểm tra 1",
            fields: ["title", "weirdField"],
            actor: { id: "u1", name: "Cô Lan" },
            impersonated: true,
            impersonator: null,
          },
          {
            id: "l2",
            at: "2026-12-08T00:30:00.000Z",
            firstAt: "2026-12-08T00:30:00.000Z",
            count: 1,
            action: "DELETE",
            targetType: "LESSON",
            targetLabel: "Bài cũ",
            fields: [],
            actor: null,
            impersonated: false,
            impersonator: null,
          },
        ],
        total: 2,
        page: 1,
        pageSize: 20,
      }),
    );

    renderWithProviders(<CourseEditLogDrawer courseId="c1" open onClose={vi.fn()} />, {
      locale: "vi",
    });

    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith("/api/courses/c1/edit-log?page=1"));

    expect(await screen.findByText("Bài kiểm tra 1")).toBeInTheDocument();
    expect(screen.getByText("Sửa · Bài kiểm tra")).toBeInTheDocument();
    expect(screen.getByText(/3 lần · /)).toBeInTheDocument();
    expect(screen.getByText(/Cô Lan/)).toBeInTheDocument();
    expect(screen.getByText(/\(quản trị viên thao tác thay\)/)).toBeInTheDocument();
    expect(screen.getByText("Tiêu đề, weirdField")).toBeInTheDocument();

    expect(screen.getByText("Bài cũ")).toBeInTheDocument();
    expect(screen.getByText("Tài khoản đã xoá")).toBeInTheDocument();
  });

  it("renders empty state when items is empty", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(() =>
      okJson({ items: [], total: 0, page: 1, pageSize: 20 }),
    );

    renderWithProviders(<CourseEditLogDrawer courseId="c1" open onClose={vi.fn()} />, {
      locale: "vi",
    });

    expect(
      await screen.findByText("Chưa có lịch sử. Nhật ký bắt đầu từ khi tính năng này được bật."),
    ).toBeInTheDocument();
  });

  it("fetches page 2 when pagination button is clicked", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation((url) => {
      const page = String(url).includes("page=2") ? 2 : 1;
      return okJson({
        items: [
          {
            id: `l-${page}`,
            at: "2026-12-08T01:00:00.000Z",
            firstAt: "2026-12-08T01:00:00.000Z",
            count: 1,
            action: "UPDATE",
            targetType: "COURSE",
            targetLabel: `Khoá trang ${page}`,
            fields: ["title"],
            actor: { id: "u1", name: "Lan" },
            impersonated: false,
            impersonator: null,
          },
        ],
        total: 25,
        page,
        pageSize: 20,
      });
    });

    renderWithProviders(<CourseEditLogDrawer courseId="c1" open onClose={vi.fn()} />, {
      locale: "vi",
    });

    expect(await screen.findByText("Khoá trang 1")).toBeInTheDocument();

    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Tới trang 2" }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith("/api/courses/c1/edit-log?page=2"));
    expect(await screen.findByText("Khoá trang 2")).toBeInTheDocument();
  });

  it("shows ModernAlert with server error body when fetch fails", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: false,
      json: () => Promise.resolve({ success: false, error: "Không có quyền xem nhật ký" }),
    } as Response);

    renderWithProviders(<CourseEditLogDrawer courseId="c1" open onClose={vi.fn()} />, {
      locale: "vi",
    });

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Không có quyền xem nhật ký");
  });

  it("has only the header close icon button (no bare-text Close button) and calls onClose", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(() =>
      okJson({ items: [], total: 0, page: 1, pageSize: 20 }),
    );
    const onClose = vi.fn();

    renderWithProviders(<CourseEditLogDrawer courseId="c1" open onClose={onClose} />, {
      locale: "vi",
    });

    await screen.findByText("Chưa có lịch sử. Nhật ký bắt đầu từ khi tính năng này được bật.");

    expect(screen.queryByRole("button", { name: /^(Đóng|Close)$/i })).not.toBeInTheDocument();
    const buttons = screen.getAllByRole("button");
    expect(buttons).toHaveLength(1);

    const user = userEvent.setup();
    await user.click(buttons[0]);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
