import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { renderWithProviders } from "../../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import UnlockForm from "./UnlockForm";

/** Password unlock for a gated module (module_access_lock). */

const refresh = vi.hoisted(() => vi.fn());
vi.mock("nextjs-toploader/app", () => ({ useRouter: () => ({ refresh, push: vi.fn() }) }));

const withSnackbar = (node: ReactNode) => <SnackbarProvider>{node}</SnackbarProvider>;

function render() {
  return renderWithProviders(withSnackbar(<UnlockForm moduleId="m1" />), { locale: "en" });
}

beforeEach(() => refresh.mockClear());
afterEach(() => vi.unstubAllGlobals());

describe("UnlockForm", () => {
  it("POSTs the password and refreshes on success", async () => {
    const fetchMock = vi.fn(async () => ({ ok: true, json: async () => ({ success: true }) }));
    vi.stubGlobal("fetch", fetchMock);
    render();
    fireEvent.change(document.querySelector("input[type=\"password\"]") as HTMLInputElement, { target: { value: "secret" } });
    fireEvent.click(screen.getByRole("button", { name: "Unlock" }));

    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/modules/m1/unlock",
        expect.objectContaining({ method: "POST" }),
      ),
    );
    const body = JSON.parse((fetchMock.mock.calls[0][1] as RequestInit).body as string);
    expect(body).toEqual({ password: "secret" });
    await waitFor(() => expect(refresh).toHaveBeenCalled());
  });

  it("surfaces the server error and does not refresh", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ ok: false, json: async () => ({ success: false, error: "Wrong password" }) })),
    );
    render();
    fireEvent.change(document.querySelector("input[type=\"password\"]") as HTMLInputElement, { target: { value: "nope" } });
    fireEvent.click(screen.getByRole("button", { name: "Unlock" }));

    expect(await screen.findByText("Wrong password")).toBeInTheDocument();
    expect(refresh).not.toHaveBeenCalled();
  });
});
