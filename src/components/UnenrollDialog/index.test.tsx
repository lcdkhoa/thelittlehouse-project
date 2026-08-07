import { afterEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { renderWithProviders, screen, userEvent, waitFor } from "../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import UnenrollDialog from "./index";

/**
 * UnenrollDialog (D-150) — confirm + DELETE /api/courses/[id]/enroll. Each server
 * outcome maps to a distinct observable result: success toast + onClose +
 * onUnenrolled; a 409 → "already completed" message; any other failure → generic
 * error; and the buttons disable while the request is in flight.
 */
const withSnackbar = (node: ReactNode) => <SnackbarProvider>{node}</SnackbarProvider>;

afterEach(() => {
  vi.restoreAllMocks();
});

function setup(fetchImpl: typeof fetch) {
  vi.stubGlobal("fetch", fetchImpl);
  const onClose = vi.fn();
  const onUnenrolled = vi.fn();
  renderWithProviders(
    withSnackbar(
      <UnenrollDialog
        courseId="c1"
        courseTitle="Algebra 101"
        open
        onClose={onClose}
        onUnenrolled={onUnenrolled}
      />,
    ),
  );
  return { onClose, onUnenrolled };
}

const confirmBtn = () => screen.getByRole("button", { name: "Unenroll" });

describe("<UnenrollDialog />", () => {
  it("shows the confirm copy with the course title", () => {
    setup(vi.fn().mockResolvedValue({ ok: true, status: 200 }) as unknown as typeof fetch);
    expect(screen.getByText(/Algebra 101/)).toBeInTheDocument();
  });

  it("on success: hits the enroll DELETE, closes, and notifies the parent", async () => {
    const user = userEvent.setup();
    const fetchImpl = vi
      .fn()
      .mockResolvedValue({ ok: true, status: 200 }) as unknown as typeof fetch;
    const { onClose, onUnenrolled } = setup(fetchImpl);

    await user.click(confirmBtn());

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(fetchImpl).toHaveBeenCalledWith("/api/courses/c1/enroll", { method: "DELETE" });
    expect(onUnenrolled).toHaveBeenCalled();
    expect(
      await screen.findByText("You have been unenrolled from the course."),
    ).toBeInTheDocument();
  });

  it("on 409: shows the 'already completed' block and does NOT close", async () => {
    const user = userEvent.setup();
    const { onClose, onUnenrolled } = setup(
      vi.fn().mockResolvedValue({ ok: false, status: 409 }) as unknown as typeof fetch,
    );
    await user.click(confirmBtn());

    expect(
      await screen.findByText(/completed this course, so it can no longer be unenrolled/),
    ).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    expect(onUnenrolled).not.toHaveBeenCalled();
  });

  it("on a non-409 failure: shows the generic error", async () => {
    const user = userEvent.setup();
    setup(vi.fn().mockResolvedValue({ ok: false, status: 500 }) as unknown as typeof fetch);
    await user.click(confirmBtn());
    expect(await screen.findByText("Could not unenroll. Please try again.")).toBeInTheDocument();
  });

  it("on a thrown network error: shows the generic error", async () => {
    const user = userEvent.setup();
    setup(vi.fn().mockRejectedValue(new Error("offline")) as unknown as typeof fetch);
    await user.click(confirmBtn());
    expect(await screen.findByText("Could not unenroll. Please try again.")).toBeInTheDocument();
  });

  it("disables the buttons and shows the pending label while unenrolling", async () => {
    const user = userEvent.setup();
    // A fetch that never resolves keeps the request 'in flight'.
    setup(vi.fn().mockReturnValue(new Promise(() => {})) as unknown as typeof fetch);
    await user.click(confirmBtn());

    expect(await screen.findByText("Unenrolling…")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cancel" })).toBeDisabled();

    // D-347/D5: the verb alone was the only feedback. Spinner beside it now —
    // and NOT on Cancel, which starts nothing.
    const confirm = screen.getByRole("button", { name: /Unenrolling/ });
    expect(confirm.querySelector(".MuiCircularProgress-root")).not.toBeNull();
    expect(window.getComputedStyle(confirm).color).not.toBe("rgba(0, 0, 0, 0)");
    expect(
      screen.getByRole("button", { name: "Cancel" }).querySelector(".MuiCircularProgress-root"),
    ).toBeNull();
  });
});
