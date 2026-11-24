import { describe, expect, it, vi } from "vitest";
import { waitFor, within } from "@testing-library/react";
import { renderWithProviders, screen, userEvent } from "../../../../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import ResetProgressDialog from "./ResetProgressDialog";

vi.mock("next/navigation", async () => {
  const actual = await vi.importActual<typeof import("next/navigation")>("next/navigation");
  return {
    ...actual,
    useRouter: () => ({ refresh: vi.fn() }),
  };
});

const snackbar = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), info: vi.fn() }));
vi.mock("@/contexts/SnackbarContext", async () => {
  const actual = await vi.importActual<typeof import("@/contexts/SnackbarContext")>(
    "@/contexts/SnackbarContext",
  );
  return { ...actual, useSnackbar: () => snackbar };
});

function renderDialog() {
  return renderWithProviders(
    <SnackbarProvider>
      <ResetProgressDialog open onClose={vi.fn()} classId="cls-m" userId="u1" userName="Ann Lee" />
    </SnackbarProvider>,
    { locale: "en" },
  );
}

/** Fill the type-to-confirm box and press the destructive button. */
async function confirmReset(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText(/Type «Ann Lee»/i), "Ann Lee");
  await user.click(screen.getByRole("button", { name: /^Reset progress$/i }));
}

describe("ResetProgressDialog", () => {
  it("keeps confirm disabled until the learner name is typed exactly", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ success: true, data: {} }),
      }),
    );
    renderWithProviders(
      <SnackbarProvider>
        <ResetProgressDialog
          open
          onClose={vi.fn()}
          classId="cls-m"
          userId="u1"
          userName="Ann Lee"
        />
      </SnackbarProvider>,
      { locale: "en" },
    );
    expect(screen.getByText(/WILL DELETE/i)).toBeInTheDocument();
    expect(
      screen.getByText(
        "Video viewing data (furthest point, rewatch count) and first answers to in-video questions",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText(/WILL KEEP/i)).toBeInTheDocument();
    const confirm = screen.getByRole("button", { name: /^Reset progress$/i });
    expect(confirm).toBeDisabled();
    await user.type(screen.getByLabelText(/Type «Ann Lee»/i), "Ann Lee");
    expect(confirm).toBeEnabled();
    await user.click(confirm);
    expect(fetch).toHaveBeenCalledWith(
      "/api/classes/cls-m/reset-progress",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ userId: "u1" }),
      }),
    );
  });

  it("lists lesson activity in the delete list", () => {
    renderDialog();
    expect(screen.getByText("Time spent in each lesson and visit count")).toBeInTheDocument();
  });

  /**
   * Before Pha 3 every failure collapsed into one toast reading
   * "Request failed." — a co-teacher told "only the owner may reset progress"
   * saw none of it, and had no way to learn why.
   */
  // Real Responses, not `{ ok, json }` literals: `apiFetch` calls `res.clone()`
  // on a 403 to sniff FEATURE_LOCKED, and a plain object throws there — which
  // would silently turn a permission error into a fake network error.
  const respondWith = (body: unknown, status: number) =>
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json(body, { status })),
    );

  it("keeps the server's own 403 prose, in the dialog, not a toast", async () => {
    const user = userEvent.setup();
    respondWith({ success: false, error: "Only the class owner can reset progress." }, 403);
    renderDialog();
    await confirmReset(user);

    expect(await screen.findByText("Only the class owner can reset progress.")).toBeInTheDocument();
    expect(snackbar.error).not.toHaveBeenCalled();
  });

  it("translates a domain code rather than printing it raw", async () => {
    const user = userEvent.setup();
    respondWith({ success: false, error: "CLASS_NOT_ACTIVE" }, 409);
    renderDialog();
    await confirmReset(user);

    expect(await screen.findByText("That didn't work. Try again.")).toBeInTheDocument();
    expect(screen.queryByText("CLASS_NOT_ACTIVE")).not.toBeInTheDocument();
  });

  it("routes a 500 to the system toast, not the dialog banner", async () => {
    const user = userEvent.setup();
    respondWith({ success: false, error: "errors.generic" }, 500);
    renderDialog();
    await confirmReset(user);

    await waitFor(() =>
      expect(snackbar.error).toHaveBeenCalledWith("That didn't work. Try again."),
    );
    expect(within(screen.getByRole("dialog")).queryByRole("alert")).not.toBeInTheDocument();
  });

  it("reports a dropped connection as a network problem", async () => {
    const user = userEvent.setup();
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    renderDialog();
    await confirmReset(user);

    await waitFor(() =>
      expect(snackbar.error).toHaveBeenCalledWith("Network error. Please try again."),
    );
  });

  it("shows a spinner on the confirm button while the reset request is in flight", async () => {
    const user = userEvent.setup();
    let resolveFetch!: (v: Response) => void;
    vi.stubGlobal(
      "fetch",
      vi.fn(
        () =>
          new Promise((resolve) => {
            resolveFetch = resolve;
          }),
      ),
    );
    renderDialog();
    await confirmReset(user);
    expect(screen.getByRole("progressbar")).toBeInTheDocument();
    resolveFetch(Response.json({ success: true, data: {} }));
    await waitFor(() => expect(screen.queryByRole("progressbar")).not.toBeInTheDocument());
  });
});
