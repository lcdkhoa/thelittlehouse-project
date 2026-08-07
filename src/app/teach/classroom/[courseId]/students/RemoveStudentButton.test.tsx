import { describe, it, expect, vi, beforeEach } from "vitest";
import { ThemeProvider } from "@mui/material/styles";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { appTheme } from "@/styles/theme";
import RemoveStudentButton from "./RemoveStudentButton";

vi.mock("@/contexts/LocaleContext", () => ({
  useTranslation: () => ({ t: (k: string) => k, locale: "en" }),
}));
const snackbar = { success: vi.fn(), error: vi.fn() };
vi.mock("@/contexts/SnackbarContext", () => ({ useSnackbar: () => snackbar }));
const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));

const renderBtn = () =>
  render(
    <ThemeProvider theme={appTheme}>
      <RemoveStudentButton courseId="c1" studentId="s 1" studentName="An" courseTitle="Toán" />
    </ThemeProvider>,
  );

describe("RemoveStudentButton", () => {
  beforeEach(() => {
    snackbar.success.mockClear();
    snackbar.error.mockClear();
    refresh.mockClear();
    global.fetch = vi.fn(() => Promise.resolve({ ok: true })) as unknown as typeof fetch;
  });

  it("opens the confirm dialog from the icon button", () => {
    renderBtn();
    fireEvent.click(screen.getAllByRole("button")[0]); // icon trigger
    expect(screen.getByText("teach.students.removeConfirmTitle")).toBeInTheDocument();
  });

  it("DELETEs the enrollment (url-encoding the student id) and refreshes", async () => {
    const fetchMock = global.fetch as unknown as ReturnType<typeof vi.fn>;
    renderBtn();
    fireEvent.click(screen.getAllByRole("button")[0]); // icon trigger
    // dialog confirm button also reads teach.students.remove — take the last
    const confirm = screen.getAllByRole("button", { name: "teach.students.remove" });
    fireEvent.click(confirm[confirm.length - 1]);
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/courses/c1/enroll?userId=s%201",
        expect.objectContaining({ method: "DELETE" }),
      ),
    );
    await waitFor(() => expect(snackbar.success).toHaveBeenCalled());
    expect(refresh).toHaveBeenCalled();
  });

  // D-347/D5: text-swapped to a "removing" label with no spinner.
  it("spins beside the pending label while the removal is in flight", async () => {
    let release!: () => void;
    global.fetch = vi.fn(
      () =>
        new Promise((resolve) => {
          release = () => resolve({ ok: true });
        }),
    ) as unknown as typeof fetch;
    renderBtn();
    fireEvent.click(screen.getAllByRole("button")[0]); // icon trigger
    const confirm = screen.getAllByRole("button", { name: "teach.students.remove" });
    fireEvent.click(confirm[confirm.length - 1]);

    const btn = await screen.findByRole("button", { name: "teach.students.removePending" });
    expect(btn.querySelector(".MuiCircularProgress-root")).not.toBeNull();
    expect(window.getComputedStyle(btn).color).not.toBe("rgba(0, 0, 0, 0)");
    expect(btn).toBeDisabled();
    release();
  });

  it("shows an error when the server rejects the removal", async () => {
    global.fetch = vi.fn(() => Promise.resolve({ ok: false })) as unknown as typeof fetch;
    renderBtn();
    fireEvent.click(screen.getAllByRole("button")[0]); // icon trigger
    const confirm = screen.getAllByRole("button", { name: "teach.students.remove" });
    fireEvent.click(confirm[confirm.length - 1]);
    await waitFor(() => expect(snackbar.error).toHaveBeenCalledWith("teach.students.removeFailed"));
  });

  it("shows an error when the request throws", async () => {
    global.fetch = vi.fn(() => Promise.reject(new Error("net"))) as unknown as typeof fetch;
    renderBtn();
    fireEvent.click(screen.getAllByRole("button")[0]); // icon trigger
    const confirm = screen.getAllByRole("button", { name: "teach.students.remove" });
    fireEvent.click(confirm[confirm.length - 1]);
    await waitFor(() => expect(snackbar.error).toHaveBeenCalledWith("teach.students.removeFailed"));
  });
});
