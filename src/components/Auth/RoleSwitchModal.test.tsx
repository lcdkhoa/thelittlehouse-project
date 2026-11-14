import { act, render, screen, fireEvent, waitFor } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import RoleSwitchModal from "./RoleSwitchModal";

const mockRefetchSession = vi.fn().mockResolvedValue(undefined);
const mockSuccess = vi.fn();
const mockError = vi.fn();

vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({
    user: { id: "u1", role: "student" },
    refetchSession: mockRefetchSession,
  }),
}));

vi.mock("@/contexts/SnackbarContext", () => ({
  useSnackbar: () => ({
    success: mockSuccess,
    error: mockError,
  }),
}));

vi.mock("@/contexts/LocaleContext", () => ({
  useTranslation: () => ({
    t: (key: string, params?: Record<string, unknown>) => {
      if (params) return `${key} ${JSON.stringify(params)}`;
      return key;
    },
  }),
}));

const mockPush = vi.fn();
const mockRefresh = vi.fn();
vi.mock("nextjs-toploader/app", () => ({
  useRouter: () => ({
    push: mockPush,
    refresh: mockRefresh,
  }),
}));

describe("RoleSwitchModal", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    global.fetch = vi.fn();
  });

  it("renders 1-step confirm when switching student -> teacher", () => {
    render(<RoleSwitchModal open={true} onClose={vi.fn()} targetRole="teacher" />);
    expect(screen.getByText("account.roleSwitch.titleTeacher")).toBeDefined();
    expect(screen.getByText("account.roleSwitch.descTeacher")).toBeDefined();
  });

  it("handles switching to teacher successfully", async () => {
    vi.mocked(global.fetch).mockResolvedValueOnce({
      json: async () => ({ success: true, data: { id: "u1", role: "teacher" } }),
    } as Response);

    const onClose = vi.fn();
    render(<RoleSwitchModal open={true} onClose={onClose} targetRole="teacher" />);

    const confirmBtn = screen.getByText("account.roleSwitch.confirmTeacher");
    fireEvent.click(confirmBtn);

    await waitFor(() => {
      expect(mockRefetchSession).toHaveBeenCalled();
      expect(mockSuccess).toHaveBeenCalledWith("account.roleSwitch.successTeacher");
      expect(onClose).toHaveBeenCalled();
      expect(mockPush).toHaveBeenCalledWith("/teach");
    });
  });

  it("handles switching to student successfully and redirects to /my-learning (D-433)", async () => {
    vi.mocked(global.fetch)
      .mockResolvedValueOnce({
        json: async () => ({ success: true, data: { createdCoursesCount: 0, classesCount: 0 } }),
      } as Response)
      .mockResolvedValueOnce({
        json: async () => ({ success: true, data: { id: "u1", role: "student" } }),
      } as Response);

    const onClose = vi.fn();
    render(<RoleSwitchModal open={true} onClose={onClose} targetRole="student" />);

    await waitFor(() => {
      expect(screen.getByText("account.roleSwitch.confirmStudent")).toBeDefined();
    });

    fireEvent.click(screen.getByText("account.roleSwitch.confirmStudent"));

    await waitFor(() => {
      expect(mockRefetchSession).toHaveBeenCalled();
      expect(mockSuccess).toHaveBeenCalledWith("account.roleSwitch.successStudent");
      expect(onClose).toHaveBeenCalled();
      expect(mockPush).toHaveBeenCalledWith("/my-learning");
    });
  });

  it("shows loading spinner while stats are being fetched", () => {
    // fetch never resolves → loading state stays
    vi.mocked(global.fetch).mockReturnValueOnce(new Promise(() => {}));

    render(<RoleSwitchModal open={true} onClose={vi.fn()} targetRole="student" />);

    // Should show a spinner, NOT the confirm button
    expect(screen.getByRole("progressbar")).toBeDefined();
    expect(screen.queryByText("account.roleSwitch.confirmStudent")).toBeNull();
    expect(screen.queryByText("account.roleSwitch.descStudentNoData")).toBeNull();
  });

  it("fetches role-stats and handles 2-step countdown when teacher -> student has data", async () => {
    vi.mocked(global.fetch).mockResolvedValueOnce({
      json: async () => ({ success: true, data: { createdCoursesCount: 2, classesCount: 1 } }),
    } as Response);

    render(<RoleSwitchModal open={true} onClose={vi.fn()} targetRole="student" />);

    // Wait for stats to load and warning to appear
    await waitFor(() => {
      expect(screen.getByText(/account.roleSwitch.warningHasData/)).toBeDefined();
    });

    // Step 1: warning message with "Tiếp tục xác nhận" button
    const nextBtn = screen.getByText("account.roleSwitch.nextStep");
    fireEvent.click(nextBtn);

    // Step 2: countdown timer with disabled button
    expect(screen.getByText("account.roleSwitch.titleStudentStep2")).toBeDefined();
    expect(screen.getByText("account.roleSwitch.countdownDesc")).toBeDefined();

    // Button should initially be disabled with countdown
    const finalBtn = screen.getByRole("button", { name: /account.roleSwitch.countdownBtn/ });
    expect((finalBtn as HTMLButtonElement).disabled).toBe(true);
  });

  // Fail-CLOSED: không đọc được thống kê thì phải cho là CÓ dữ liệu. Nếu coi như
  // {0,0} thì một giáo viên có 30 khoá học chuyển vai bằng đúng một cú bấm, không
  // cảnh báo, không đếm ngược — mà đó là nhánh dễ xảy ra nhất (route từng 500 vì
  // `Class` không có cột `ownerId`).
  it("requires the 2-step path when role-stats cannot be read (fetch rejects)", async () => {
    vi.mocked(global.fetch).mockRejectedValueOnce(new Error("offline"));

    render(<RoleSwitchModal open={true} onClose={vi.fn()} targetRole="student" />);

    await waitFor(() => {
      expect(screen.getByText("account.roleSwitch.warningUnknown")).toBeDefined();
    });
    // Không được có đường bấm-một-lần…
    expect(screen.queryByText("account.roleSwitch.confirmStudent")).toBeNull();
    // …và không được khoe con số 0 nào cả.
    expect(screen.queryByText(/warningHasData/)).toBeNull();
    // …phải là đường 2 bước.
    expect(screen.getByText("account.roleSwitch.nextStep")).toBeDefined();
  });

  it("requires the 2-step path when role-stats answers success:false", async () => {
    vi.mocked(global.fetch).mockResolvedValueOnce({
      json: async () => ({ success: false, error: "errors.generic" }),
    } as Response);

    render(<RoleSwitchModal open={true} onClose={vi.fn()} targetRole="student" />);

    await waitFor(() => {
      expect(screen.getByText("account.roleSwitch.warningUnknown")).toBeDefined();
    });
    expect(screen.queryByText("account.roleSwitch.confirmStudent")).toBeNull();
    expect(screen.getByText("account.roleSwitch.nextStep")).toBeDefined();
  });

  // Ma sát 10s phải tính lại MỖI lần vào bước 2. Trước đây countdown chỉ reset khi
  // modal đóng, nên bước 2 → Quay lại → bước 2 là bấm được ngay: đúng thao tác một
  // người đang do dự sẽ làm, và nó xoá sạch quãng chờ.
  it("re-arms the 10s countdown every time step 2 is entered", async () => {
    vi.useFakeTimers();
    try {
      vi.mocked(global.fetch).mockResolvedValueOnce({
        json: async () => ({ success: true, data: { createdCoursesCount: 2, classesCount: 1 } }),
      } as Response);

      render(<RoleSwitchModal open={true} onClose={vi.fn()} targetRole="student" />);
      // Xả chuỗi .then của fetch (microtask, không phải timer).
      await act(async () => {
        await vi.advanceTimersByTimeAsync(0);
      });

      fireEvent.click(screen.getByText("account.roleSwitch.nextStep"));
      expect(screen.getByText(/countdownBtn \{"seconds":10\}/)).toBeDefined();

      await act(async () => {
        await vi.advanceTimersByTimeAsync(3000);
      });
      expect(screen.getByText(/countdownBtn \{"seconds":7\}/)).toBeDefined();

      fireEvent.click(screen.getByText("common.back"));
      fireEvent.click(screen.getByText("account.roleSwitch.nextStep"));

      expect(screen.getByText(/countdownBtn \{"seconds":10\}/)).toBeDefined();
    } finally {
      vi.useRealTimers();
    }
  });

  it("shows no-data path (1-step) when teacher has no courses", async () => {
    vi.mocked(global.fetch).mockResolvedValueOnce({
      json: async () => ({ success: true, data: { createdCoursesCount: 0, classesCount: 0 } }),
    } as Response);

    render(<RoleSwitchModal open={true} onClose={vi.fn()} targetRole="student" />);

    // Wait for stats to load
    await waitFor(() => {
      expect(screen.getByText("account.roleSwitch.descStudentNoData")).toBeDefined();
    });

    // Should show direct confirm button (no countdown)
    expect(screen.getByText("account.roleSwitch.confirmStudent")).toBeDefined();
    expect(screen.queryByText("account.roleSwitch.nextStep")).toBeNull();
  });
});
