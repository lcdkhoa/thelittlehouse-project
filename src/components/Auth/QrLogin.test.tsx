import { describe, expect, it, vi, afterEach } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import { renderWithProviders } from "../../../test/render";
import QrLogin from "./QrLogin";
const mockAuthClient = {};
vi.mock("@/lib/auth-client", () => ({
  authClient: mockAuthClient,
}));

const push = vi.fn();
const refresh = vi.fn();
vi.mock("nextjs-toploader/app", () => ({
  useRouter: () => ({ push, replace: vi.fn(), refresh, back: vi.fn() }),
}));

function jsonResponse(body: unknown, ok = true) {
  return { ok, json: async () => body } as Response;
}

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

  it("APPROVED ⇒ calls /api/auth/device-link/claim with the requestId and navigates home", async () => {
    const fetchMock = vi.fn().mockImplementation(async (url: string) => {
      if (url === "/api/device-link") {
        return jsonResponse({ success: true, data: { requestId: "req-1" } });
      }
      if (url === "/api/device-link/req-1") {
        return jsonResponse({ success: true, data: { status: "APPROVED" } });
      }
      if (url === "/api/auth/device-link/claim") {
        return jsonResponse({ ok: true });
      }
      return jsonResponse({ success: false }, false);
    });
    vi.stubGlobal("fetch", fetchMock);
    renderWithProviders(<QrLogin />);

    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith("/api/device-link", { method: "POST" }),
    );

    // The component polls every 2s (real setInterval) — allow enough real time.
    await waitFor(
      () =>
        expect(fetchMock).toHaveBeenCalledWith("/api/auth/device-link/claim", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ requestId: "req-1" }),
          credentials: "same-origin",
        }),
      { timeout: 4000 },
    );
    await waitFor(() => expect(push).toHaveBeenCalledWith("/"));
    expect(refresh).toHaveBeenCalled();
  }, 10000);

  it("shows expired state with a retry button when polling reports EXPIRED", async () => {
    const fetchMock = vi.fn().mockImplementation(async (url: string) => {
      if (url === "/api/device-link") {
        return jsonResponse({ success: true, data: { requestId: "req-1" } });
      }
      return jsonResponse({ success: true, data: { status: "EXPIRED" } });
    });
    vi.stubGlobal("fetch", fetchMock);
    renderWithProviders(<QrLogin />);

    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith("/api/device-link", { method: "POST" }),
    );

    await waitFor(
      () => expect(screen.getByRole("button", { name: /generate a new one/i })).toBeInTheDocument(),
      { timeout: 4000 },
    );
  }, 10000);

  it("after an APPROVED poll, the only POST made to complete sign-in is to /api/auth/device-link/claim", async () => {
    const postCalls: Array<{ url: string; body?: string }> = [];
    const fetchMock = vi.fn().mockImplementation(async (url: string, init?: RequestInit) => {
      if (init?.method === "POST") {
        postCalls.push({ url, body: init.body as string | undefined });
      }
      if (url === "/api/device-link") {
        return jsonResponse({ success: true, data: { requestId: "req-1" } });
      }
      if (url === "/api/device-link/req-1") {
        return jsonResponse({ success: true, data: { status: "APPROVED" } });
      }
      if (url === "/api/auth/device-link/claim") {
        return jsonResponse({ ok: true });
      }
      return jsonResponse({ success: false }, false);
    });
    vi.stubGlobal("fetch", fetchMock);
    renderWithProviders(<QrLogin />);

    await waitFor(
      () => {
        expect(postCalls.map((c) => c.url)).toEqual([
          "/api/device-link",
          "/api/auth/device-link/claim",
        ]);
      },
      { timeout: 4000 },
    );

    expect(postCalls[1].body).toBe(JSON.stringify({ requestId: "req-1" }));
  }, 10000);
});
