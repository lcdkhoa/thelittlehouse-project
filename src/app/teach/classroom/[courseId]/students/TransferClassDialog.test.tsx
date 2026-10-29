import { beforeEach, describe, expect, it, vi } from "vitest";
import { waitFor } from "@testing-library/react";
import { renderWithProviders, screen, userEvent } from "../../../../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import TransferClassDialog from "./TransferClassDialog";

const refresh = vi.hoisted(() => vi.fn());
vi.mock("nextjs-toploader/app", () => ({ useRouter: () => ({ refresh, push: vi.fn() }) }));

const snackbar = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), info: vi.fn() }));
vi.mock("@/contexts/SnackbarContext", async () => {
  const actual = await vi.importActual<typeof import("@/contexts/SnackbarContext")>(
    "@/contexts/SnackbarContext",
  );
  return { ...actual, useSnackbar: () => snackbar };
});

const ok = (data: unknown) => ({
  ok: true,
  status: 200,
  json: async () => ({ success: true, data }),
});

function renderDialog(onClose = vi.fn()) {
  renderWithProviders(
    <SnackbarProvider>
      <TransferClassDialog
        open
        onClose={onClose}
        userId="u1"
        userName="Ann"
        fromTitle="Morning"
        targets={[
          { id: "clsB", title: "Afternoon" },
          { id: "clsC", title: "Evening" },
        ]}
      />
    </SnackbarProvider>,
    { locale: "en" },
  );
  return onClose;
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("TransferClassDialog", () => {
  it("POSTs the learner to the first target with transfer:true, then closes and refreshes", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(ok({ admitted: ["u1"], skipped: [] })));
    const user = userEvent.setup();
    const onClose = renderDialog();

    expect(screen.getByText(/Move Ann from “Morning”/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /^Move$/ }));

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(fetch).toHaveBeenCalledWith(
      "/api/classes/clsB/members",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ userIds: ["u1"], transfer: true }),
      }),
    );
    expect(snackbar.success).toHaveBeenCalledWith("Learner moved");
    expect(refresh).toHaveBeenCalled();
  });

  it("sends the class the teacher picked", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(ok({ admitted: ["u1"], skipped: [] })));
    const user = userEvent.setup();
    renderDialog();

    await user.click(screen.getByRole("combobox", { name: /Target class/i }));
    await user.click(await screen.findByRole("option", { name: "Evening" }));
    await user.click(screen.getByRole("button", { name: /^Move$/ }));

    await waitFor(() =>
      expect(fetch).toHaveBeenCalledWith("/api/classes/clsC/members", expect.anything()),
    );
  });

  it("seat cap refusal ⇒ banner, dialog stays open", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        status: 403,
        clone() {
          return this;
        },
        json: async () => ({
          success: false,
          error: "You have reached your plan limit",
          code: "FEATURE_LOCKED",
          feature: "max_students_per_course",
          limit: 15,
          current: 15,
        }),
      }),
    );
    const user = userEvent.setup();
    const onClose = renderDialog();

    await user.click(screen.getByRole("button", { name: /^Move$/ }));

    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("server answered but did not move the learner ⇒ banner, dialog stays open", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(ok({ admitted: [], skipped: [] })));
    const user = userEvent.setup();
    const onClose = renderDialog();

    await user.click(screen.getByRole("button", { name: /^Move$/ }));

    expect(await screen.findByRole("alert")).toHaveTextContent("That didn't work. Try again.");
    expect(onClose).not.toHaveBeenCalled();
  });
});
