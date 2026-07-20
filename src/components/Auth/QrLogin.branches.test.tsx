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

describe("QrLogin — extra branch coverage", () => {
  it("shows the generic create-failed message when the response is ok but success is false with no error text", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse({ success: false })),
    );
    renderWithProviders(<QrLogin />);

    expect(await screen.findByText("Could not generate the QR code.")).toBeInTheDocument();
  });

  it("shows the generic error message when creation rejects with a non-Error value", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
         
        throw "offline";
      }),
    );
    renderWithProviders(<QrLogin />);

    expect(await screen.findByText("Something went wrong.")).toBeInTheDocument();
  });

  it("keeps waiting (no crash, no navigation) when a poll response reports success:false", async () => {
    const fetchMock = vi.fn().mockImplementation(async (url: string) => {
      if (url === "/api/device-link") {
        return jsonResponse({ success: true, data: { requestId: "req-1" } });
      }
      return jsonResponse({ success: false });
    });
    vi.stubGlobal("fetch", fetchMock);
    renderWithProviders(<QrLogin />);

    await waitFor(() => expect(document.querySelector("svg")).toBeInTheDocument());
    // Give a couple of poll ticks a chance to run; nothing should change.
    await new Promise((r) => setTimeout(r, 2200));
    expect(document.querySelector("svg")).toBeInTheDocument();
    expect(push).not.toHaveBeenCalled();
    expect(verify).not.toHaveBeenCalled();
  }, 10000);

  it("keeps waiting when status is APPROVED but no token is present yet", async () => {
    const fetchMock = vi.fn().mockImplementation(async (url: string) => {
      if (url === "/api/device-link") {
        return jsonResponse({ success: true, data: { requestId: "req-1" } });
      }
      return jsonResponse({ success: true, data: { status: "APPROVED", token: null } });
    });
    vi.stubGlobal("fetch", fetchMock);
    renderWithProviders(<QrLogin />);

    await waitFor(() => expect(document.querySelector("svg")).toBeInTheDocument());
    await new Promise((r) => setTimeout(r, 2200));
    expect(document.querySelector("svg")).toBeInTheDocument();
    expect(verify).not.toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();
  }, 10000);

  it("shows the token-verify error message when authClient.verify returns an error with a message", async () => {
    verify.mockResolvedValue({ error: { message: "Token replayed." } });
    const fetchMock = vi.fn().mockImplementation(async (url: string) => {
      if (url === "/api/device-link") {
        return jsonResponse({ success: true, data: { requestId: "req-1" } });
      }
      return jsonResponse({ success: true, data: { status: "APPROVED", token: "tok-1" } });
    });
    vi.stubGlobal("fetch", fetchMock);
    renderWithProviders(<QrLogin />);

    expect(await screen.findByText("Token replayed.", {}, { timeout: 4000 })).toBeInTheDocument();
    expect(push).not.toHaveBeenCalled();
  }, 10000);

  it("falls back to the generic sign-in-failed message when authClient.verify errors with no message", async () => {
    verify.mockResolvedValue({ error: {} });
    const fetchMock = vi.fn().mockImplementation(async (url: string) => {
      if (url === "/api/device-link") {
        return jsonResponse({ success: true, data: { requestId: "req-1" } });
      }
      return jsonResponse({ success: true, data: { status: "APPROVED", token: "tok-1" } });
    });
    vi.stubGlobal("fetch", fetchMock);
    renderWithProviders(<QrLogin />);

    expect(await screen.findByText("Sign-in failed.", {}, { timeout: 4000 })).toBeInTheDocument();
  }, 10000);

  it("silently drops a poll rejection that settles after the component has unmounted", async () => {
    let rejectFetch!: (e: unknown) => void;
    const fetchMock = vi.fn().mockImplementation(async (url: string) => {
      if (url === "/api/device-link") {
        return jsonResponse({ success: true, data: { requestId: "req-1" } });
      }
      return new Promise((_resolve, reject) => {
        rejectFetch = reject;
      });
    });
    vi.stubGlobal("fetch", fetchMock);
    const { unmount } = renderWithProviders(<QrLogin />);

    await waitFor(() => expect(document.querySelector("svg")).toBeInTheDocument());
    // Wait until the 2s poll interval has fired at least once (fetch called for
    // the status endpoint, capturing the promise's reject fn).
    await waitFor(() => expect(typeof rejectFetch).toBe("function"), { timeout: 4000 });

    unmount();
    // Settling after unmount must not throw or touch state (`active` is false by then).
    expect(() => rejectFetch(new Error("late failure"))).not.toThrow();
    await new Promise((r) => setTimeout(r, 50));
  }, 10000);

  it("shows the generic error message when a poll tick rejects with a non-Error value", async () => {
    const fetchMock = vi.fn().mockImplementation(async (url: string) => {
      if (url === "/api/device-link") {
        return jsonResponse({ success: true, data: { requestId: "req-1" } });
      }
       
      throw "network down";
    });
    vi.stubGlobal("fetch", fetchMock);
    renderWithProviders(<QrLogin />);

    await waitFor(() => expect(document.querySelector("svg")).toBeInTheDocument());
    expect(
      await screen.findByText("Something went wrong.", {}, { timeout: 4000 }),
    ).toBeInTheDocument();
  }, 10000);
});
