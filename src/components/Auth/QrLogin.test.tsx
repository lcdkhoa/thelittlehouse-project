import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import { renderWithProviders } from "../../../test/render";
import QrLogin from "./QrLogin";

const push = vi.fn();
const refresh = vi.fn();
vi.mock("nextjs-toploader/app", () => ({
  useRouter: () => ({ push, replace: vi.fn(), refresh, back: vi.fn() }),
}));

const verify = vi.fn();
vi.mock("@/lib/auth-client", () => ({
  authClient: {
    oneTimeToken: {
      verify: (...args: unknown[]) => verify(...args),
    },
  },
}));

function jsonResponse(body: unknown, ok = true) {
  return { ok, json: async () => body } as Response;
}

beforeEach(() => {
  verify.mockResolvedValue({ error: null });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  vi.useRealTimers();
});

describe("QrLogin", () => {
  it("creates a device-link request and renders the QR code", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse({ success: true, data: { requestId: "req-1" } })),
    );
    renderWithProviders(<QrLogin />);

    await waitFor(() => {
      expect(fetch).toHaveBeenCalledWith("/api/device-link", { method: "POST" });
    });
    // QR svg rendered once waiting phase is reached
    await waitFor(() => {
      expect(document.querySelector("svg")).toBeInTheDocument();
    });
  });

  it("shows an error + retry button when creation fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse({ success: false, error: "Cannot create" }, false)),
    );
    renderWithProviders(<QrLogin />);

    expect(await screen.findByText("Cannot create")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /retry/i })).toBeInTheDocument();
  });

  it("retries creation when the retry button is clicked", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ success: false, error: "Boom" }, false))
      .mockResolvedValueOnce(jsonResponse({ success: true, data: { requestId: "req-2" } }));
    vi.stubGlobal("fetch", fetchMock);
    const { default: userEvent } = await import("@testing-library/user-event");
    const u = userEvent.setup();
    renderWithProviders(<QrLogin />);

    expect(await screen.findByText("Boom")).toBeInTheDocument();
    await u.click(screen.getByRole("button", { name: /retry/i }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
  });

  it("polls and signs in when approved with a token", async () => {
    const fetchMock = vi.fn().mockImplementation(async (url: string) => {
      if (url === "/api/device-link") {
        return jsonResponse({ success: true, data: { requestId: "req-1" } });
      }
      return jsonResponse({ success: true, data: { status: "APPROVED", token: "tok-1" } });
    });
    vi.stubGlobal("fetch", fetchMock);
    renderWithProviders(<QrLogin />);

    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith("/api/device-link", { method: "POST" }),
    );

    // The component polls every 2s (real setInterval) — allow enough real time.
    await waitFor(() => expect(verify).toHaveBeenCalledWith({ token: "tok-1" }), {
      timeout: 4000,
    });
    await waitFor(() => expect(push).toHaveBeenCalledWith("/courses"));
    expect(refresh).toHaveBeenCalled();
  }, 10000);

  it("shows expired state with a retry button when polling reports EXPIRED", async () => {
    const fetchMock = vi.fn().mockImplementation(async (url: string) => {
      if (url === "/api/device-link") {
        return jsonResponse({ success: true, data: { requestId: "req-1" } });
      }
      return jsonResponse({ success: true, data: { status: "EXPIRED", token: null } });
    });
    vi.stubGlobal("fetch", fetchMock);
    renderWithProviders(<QrLogin />);

    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith("/api/device-link", { method: "POST" }),
    );

    await waitFor(
      () =>
        expect(
          screen.getByRole("button", { name: /generate a new one/i }),
        ).toBeInTheDocument(),
      { timeout: 4000 },
    );
  }, 10000);
});
