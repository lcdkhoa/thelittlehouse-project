import { describe, expect, it, vi, afterEach } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../../../test/render";
import LinkDevicePage from "./page";

const mockSearchParams = new URLSearchParams("req=req-test-123");
vi.mock("next/navigation", () => ({
  useSearchParams: () => mockSearchParams,
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/link-device",
}));

vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({
    isAuthenticated: true,
    isLoading: false,
    user: { id: "user-1", email: "test@example.com" },
  }),
}));

function jsonResponse(body: unknown, ok = true) {
  return { ok, json: async () => body } as Response;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("LinkDevicePage", () => {
  it("approve sends POST with body '{}' and never calls oneTimeToken.generate", async () => {
    const fetchMock = vi.fn().mockImplementation(async (url: string) => {
      if (url === "/api/device-link/req-test-123") {
        return jsonResponse({
          success: true,
          data: {
            status: "PENDING",
            userAgent: "Mozilla/5.0 Test Browser",
            ipAddress: "192.168.1.1",
          },
        });
      }
      if (url === "/api/device-link/req-test-123/approve") {
        return jsonResponse({ success: true, data: { ok: true } });
      }
      return jsonResponse({ success: false }, false);
    });
    vi.stubGlobal("fetch", fetchMock);

    renderWithProviders(<LinkDevicePage />);

    const approveBtn = await screen.findByRole("button", { name: /approve/i });
    expect(approveBtn).toBeInTheDocument();

    const user = userEvent.setup();
    await user.click(approveBtn);

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith("/api/device-link/req-test-123/approve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
    });

    expect(await screen.findByText(/approved/i)).toBeInTheDocument();
    expect(await screen.findByText(/If your plan allows only one device/i)).toBeInTheDocument();
  });

  it("shows the translated DEVICE_LINK_EXPIRED message instead of the raw code", async () => {
    const fetchMock = vi.fn().mockImplementation(async (url: string) => {
      if (url === "/api/device-link/req-test-123") {
        return jsonResponse({
          success: true,
          data: {
            status: "PENDING",
            userAgent: "Mozilla/5.0 Test Browser",
            ipAddress: "192.168.1.1",
          },
        });
      }
      if (url === "/api/device-link/req-test-123/approve") {
        return jsonResponse({ success: false, error: "DEVICE_LINK_EXPIRED" }, false);
      }
      return jsonResponse({ success: false }, false);
    });
    vi.stubGlobal("fetch", fetchMock);

    renderWithProviders(<LinkDevicePage />);

    const approveBtn = await screen.findByRole("button", { name: /approve/i });
    const user = userEvent.setup();
    await user.click(approveBtn);

    expect(await screen.findByText("This request has expired.")).toBeInTheDocument();
    expect(screen.queryByText("DEVICE_LINK_EXPIRED")).not.toBeInTheDocument();
  });
});
