import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import ChangePasswordSection from "./ChangePasswordSection";

const withSnackbar = (node: ReactNode) => <SnackbarProvider>{node}</SnackbarProvider>;

/** Stub POST /api/account/password. */
function mockPassword(result: { status?: number; success?: boolean; error?: string } | "reject") {
  const fetchMock = vi.fn(async () => {
    if (result === "reject") throw new Error("offline");
    const { status = 200, success = true, error } = result;
    return { status, json: async () => ({ success, error }) };
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

const field = {
  current: () => screen.getByLabelText(/Current password/),
  next: () => screen.getByLabelText(/^New password/),
  confirm: () => screen.getByLabelText(/Confirm new password/),
};
const submit = () => screen.getByRole("button", { name: "Change password" });

/** Fill the three inputs. */
async function fill(user: ReturnType<typeof userEvent.setup>, cur: string, nw: string, cf: string) {
  await user.type(field.current(), cur);
  await user.type(field.next(), nw);
  await user.type(field.confirm(), cf);
}

const render = () => renderWithProviders(withSnackbar(<ChangePasswordSection />));

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("ChangePasswordSection — autofill", () => {
  // Chrome ignores autocomplete="off" for password-manager fill, and
  // "current-password" actively invites it (the saved password was being filled
  // into this card on load). "new-password" is the token it does respect.
  it("declares new-password on all three fields so nothing is autofilled", () => {
    render();
    for (const get of [field.current, field.next, field.confirm]) {
      expect(get()).toHaveAttribute("autocomplete", "new-password");
    }
  });

  // The card owns a form element so Chrome cannot pair a profile text input
  // (phone) with this password box as a login form.
  it("keeps its inputs inside their own form marked autocomplete=off", () => {
    render();
    const form = field.current().closest("form");
    expect(form).not.toBeNull();
    expect(form).toHaveAttribute("autocomplete", "off");
    expect(form).toContainElement(field.next());
    expect(form).toContainElement(field.confirm());
  });
});

describe("ChangePasswordSection — submit gating", () => {
  it("disables submit until all three fields are filled", async () => {
    const user = userEvent.setup();
    render();
    expect(submit()).toBeDisabled();

    await user.type(field.current(), "old-pass");
    expect(submit()).toBeDisabled();

    await user.type(field.next(), "new-pass");
    expect(submit()).toBeDisabled();

    await user.type(field.confirm(), "new-pass");
    expect(submit()).toBeEnabled();
  });
});

describe("ChangePasswordSection — confirm match", () => {
  it("flags a mismatch inline and never calls the API", async () => {
    const user = userEvent.setup();
    const fetchMock = mockPassword({});
    render();

    await fill(user, "old-pass", "new-pass", "different");
    await user.click(submit());

    expect(await screen.findByText("Passwords do not match.")).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("clears the mismatch once the confirmation is corrected and resubmitted", async () => {
    const user = userEvent.setup();
    mockPassword({});
    render();
    await fill(user, "old-pass", "new-pass", "wrong");
    await user.click(submit());
    await screen.findByText("Passwords do not match.");

    await user.clear(field.confirm());
    await user.type(field.confirm(), "new-pass");
    await user.click(submit());

    await waitFor(() =>
      expect(screen.queryByText("Passwords do not match.")).not.toBeInTheDocument(),
    );
  });
});

describe("ChangePasswordSection — a successful change", () => {
  it("posts only the current and new password — never the confirmation", async () => {
    const user = userEvent.setup();
    const fetchMock = mockPassword({});
    render();

    await fill(user, "old-pass", "new-pass", "new-pass");
    await user.click(submit());

    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    const body = JSON.parse((fetchMock.mock.calls[0][1] as { body: string }).body);
    expect(body).toEqual({ currentPassword: "old-pass", newPassword: "new-pass" });
  });

  it("confirms and clears the form so the passwords don't linger on screen", async () => {
    const user = userEvent.setup();
    mockPassword({});
    render();

    await fill(user, "old-pass", "new-pass", "new-pass");
    await user.click(submit());

    expect(await screen.findByText("Password updated.")).toBeInTheDocument();
    await waitFor(() => expect(field.current()).toHaveValue(""));
    expect(field.next()).toHaveValue("");
    expect(field.confirm()).toHaveValue("");
  });
});

describe("ChangePasswordSection — failures", () => {
  it("maps a 400 about the current password to a specific message", async () => {
    const user = userEvent.setup();
    mockPassword({ status: 400, success: false, error: "Invalid current password" });
    render();

    await fill(user, "wrong-old", "new-pass", "new-pass");
    await user.click(submit());

    expect(await screen.findByText("Current password is incorrect.")).toBeInTheDocument();
  });

  it("surfaces an unrelated server error verbatim rather than blaming the current password", async () => {
    const user = userEvent.setup();
    mockPassword({ status: 400, success: false, error: "Password too short" });
    render();

    await fill(user, "old-pass", "abc", "abc");
    await user.click(submit());

    expect(await screen.findByText("Password too short")).toBeInTheDocument();
  });

  it("falls back to a generic message when the server sends no error text", async () => {
    const user = userEvent.setup();
    mockPassword({ status: 500, success: false });
    render();

    await fill(user, "old-pass", "new-pass", "new-pass");
    await user.click(submit());

    expect(await screen.findByText("Could not update password.")).toBeInTheDocument();
  });

  it("reports a network failure", async () => {
    const user = userEvent.setup();
    mockPassword("reject");
    render();

    await fill(user, "old-pass", "new-pass", "new-pass");
    await user.click(submit());

    expect(await screen.findByText("Could not update password.")).toBeInTheDocument();
  });

  it("keeps the typed values after a failure so the user can retry", async () => {
    const user = userEvent.setup();
    mockPassword({ status: 400, success: false, error: "Invalid current password" });
    render();

    await fill(user, "wrong-old", "new-pass", "new-pass");
    await user.click(submit());
    await screen.findByText("Current password is incorrect.");

    expect(field.next()).toHaveValue("new-pass");
  });
});
