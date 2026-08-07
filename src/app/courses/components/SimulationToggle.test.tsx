import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders as render, screen } from "../../../../test/render";
import SimulationToggle from "./SimulationToggle";

/**
 * SimulationToggle (D-349) — công tắc "Mô phỏng học sinh" trong banner xem thử.
 * Mặc định TẮT: xem thử vẫn là góc nhìn soạn bài lỏng cho tới khi giáo viên chủ
 * động xin các hạn chế của học sinh.
 */

const push = vi.fn();
vi.mock("nextjs-toploader/app", () => ({ useRouter: () => ({ push }) }));

const reset = vi.fn();
vi.mock("@/contexts/SimulationSessionContext", () => ({
  useSimulationSessionContext: () => ({ reset }),
}));

// `render` dùng chung không bọc SnackbarProvider, mà component gọi useSnackbar
// (nó ném khi thiếu provider). Mock ở tầng context, đúng chỗ.
const snackbarSuccess = vi.fn();
vi.mock("@/contexts/SnackbarContext", () => ({
  useSnackbar: () => ({ success: snackbarSuccess, error: vi.fn() }),
}));

beforeEach(() => {
  push.mockClear();
  reset.mockClear();
});

const props = { lessonId: "l1", courseSlug: "s" };
const vi_ = { locale: "vi" as const };

describe("SimulationToggle", () => {
  it("mặc định TẮT và bật lên thì điều hướng kèm simulate=1", async () => {
    render(<SimulationToggle {...props} simulate={false} />, vi_);
    // MUI 9 dựng Switch với role="switch" (KHÔNG phải "checkbox").
    const toggle = screen.getByRole("switch", { name: /Mô phỏng học sinh/i });
    expect(toggle).not.toBeChecked();

    await userEvent.click(toggle);
    expect(push).toHaveBeenCalledWith("/courses/s/learn?lesson=l1&preview=1&simulate=1");
  });

  it("tắt đi thì bỏ cờ VÀ xoá phiên mô phỏng", async () => {
    render(<SimulationToggle {...props} simulate />, vi_);
    await userEvent.click(screen.getByRole("switch", { name: /Mô phỏng học sinh/i }));

    expect(reset).toHaveBeenCalled();
    expect(push).toHaveBeenCalledWith("/courses/s/learn?lesson=l1&preview=1");
  });

  it("không có bài nào đang mở thì vẫn dựng được URL hợp lệ", async () => {
    render(<SimulationToggle simulate={false} lessonId={null} courseSlug="s" />, vi_);
    await userEvent.click(screen.getByRole("switch", { name: /Mô phỏng học sinh/i }));
    expect(push).toHaveBeenCalledWith("/courses/s/learn?preview=1&simulate=1");
  });

  it('chỉ hiện "Bắt đầu lại" khi đang mô phỏng, và nó xoá phiên mà KHÔNG điều hướng', async () => {
    const { rerender } = render(<SimulationToggle {...props} simulate={false} />, vi_);
    expect(screen.queryByRole("button", { name: /Bắt đầu lại/i })).toBeNull();

    rerender(<SimulationToggle {...props} simulate />);
    await userEvent.click(screen.getByRole("button", { name: /Bắt đầu lại/i }));

    expect(reset).toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();
  });

  it("có tooltip giải thích mục đích — người dùng phải biết bật nó để làm gì", async () => {
    render(<SimulationToggle {...props} simulate={false} />, vi_);
    await userEvent.hover(screen.getByRole("button", { name: /Mô phỏng học sinh là gì/i }));
    expect(await screen.findByText(/Không có gì được lưu lại/i)).toBeInTheDocument();
  });
});
