import { render, screen, fireEvent, waitFor } from "@testing-library/react";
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
    t: (key: string, params?: Record<string, any>) => {
      if (params) return `${key} ${JSON.stringify(params)}`;
      return key;
    },
  }),
}));

vi.mock("nextjs-toploader/app", () => ({
  useRouter: () => ({
    push: vi.fn(),
    refresh: vi.fn(),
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
    });
  });

  it("fetches role-stats and handles 2-step countdown when teacher -> student has data", async () => {
    vi.mocked(global.fetch).mockResolvedValueOnce({
      json: async () => ({ success: true, data: { createdCoursesCount: 2, classesCount: 1 } }),
    } as Response);

    render(<RoleSwitchModal open={true} onClose={vi.fn()} targetRole="student" />);

    await waitFor(() => {
      expect(screen.getByText(/account.roleSwitch.warningHasData/)).toBeDefined();
    });

    const nextBtn = screen.getByText("account.roleSwitch.nextStep");
    fireEvent.click(nextBtn);

    expect(screen.getByText("account.roleSwitch.titleStudentStep2")).toBeDefined();
    expect(screen.getByText("account.roleSwitch.countdownWarning")).toBeDefined();

    // Button should initially be disabled with countdown
    const finalBtn = screen.getByRole("button", { name: /account.roleSwitch.countdownBtn/ });
    expect((finalBtn as HTMLButtonElement).disabled).toBe(true);
  });
});
