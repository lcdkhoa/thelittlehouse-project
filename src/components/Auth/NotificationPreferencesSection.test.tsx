import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { ThemeProvider } from "@mui/material/styles";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import { appTheme } from "@/styles/theme";
import { vi as viMessages } from "@/i18n/messages/vi";
import { en as enMessages } from "@/i18n/messages/en";
import NotificationPreferencesSection from "./NotificationPreferencesSection";

vi.mock("@/contexts/LocaleContext", () => ({
  useTranslation: () => ({ t: (k: string) => k, locale: "en" }),
}));

const snackbar = vi.hoisted(() => ({
  success: vi.fn(),
  error: vi.fn(),
  info: vi.fn(),
  warning: vi.fn(),
  show: vi.fn(),
}));
vi.mock("@/contexts/SnackbarContext", async () => {
  const actual = await vi.importActual<typeof import("@/contexts/SnackbarContext")>(
    "@/contexts/SnackbarContext",
  );
  return { ...actual, useSnackbar: () => snackbar };
});

const renderT = () =>
  render(
    <ThemeProvider theme={appTheme}>
      <NotificationPreferencesSection />
    </ThemeProvider>,
  );

function mockFetch(impl: (url: string, init?: RequestInit) => Promise<unknown>) {
  return vi.fn((url: string, init?: RequestInit) =>
    Promise.resolve({ ok: true, json: () => impl(url, init) }),
  );
}

describe("NotificationPreferencesSection", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    // restoreAllMocks only restores SPIES — a hoisted vi.fn() keeps its call
    // history, so an earlier test's toast would satisfy a later assertion.
    snackbar.error.mockClear();
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("shows a spinner until preferences load", async () => {
    let resolve!: (v: unknown) => void;
    global.fetch = vi.fn(
      () =>
        new Promise((res) => {
          resolve = () =>
            res({ ok: true, json: () => ({ success: true, data: { marketingOptIn: true } }) });
        }),
    ) as unknown as typeof fetch;
    const { container } = renderT();
    expect(container.querySelector(".MuiCircularProgress-root")).not.toBeNull();
    resolve(null);
    await waitFor(() => expect(screen.getByRole("switch")).toBeInTheDocument());
  });

  it("reflects the loaded opt-in state as a checked switch", async () => {
    global.fetch = mockFetch(() =>
      Promise.resolve({ success: true, data: { marketingOptIn: true } }),
    ) as unknown as typeof fetch;
    renderT();
    await waitFor(() => expect(screen.getByRole("switch")).toBeChecked());
  });

  it("defaults to off when the fetch rejects", async () => {
    global.fetch = vi.fn(() => Promise.reject(new Error("network"))) as unknown as typeof fetch;
    renderT();
    await waitFor(() => expect(screen.getByRole("switch")).not.toBeChecked());
  });

  it("PATCHes the new value optimistically on toggle", async () => {
    const fetchMock = mockFetch(() =>
      Promise.resolve({ success: true, data: { marketingOptIn: false } }),
    );
    global.fetch = fetchMock as unknown as typeof fetch;
    renderT();
    const sw = await screen.findByRole("switch");
    expect(sw).not.toBeChecked();
    fireEvent.click(sw);
    expect(sw).toBeChecked();
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/notifications/preferences",
        expect.objectContaining({ method: "PATCH" }),
      ),
    );
  });

  it("reverts the toggle when the PATCH response is not ok", async () => {
    let call = 0;
    global.fetch = vi.fn((_url: string, init?: RequestInit) => {
      call += 1;
      if (init?.method === "PATCH") {
        return Promise.resolve({ ok: false, json: () => Promise.resolve({}) });
      }
      return Promise.resolve({
        ok: true,
        json: () => Promise.resolve({ success: true, data: { marketingOptIn: false } }),
      });
    }) as unknown as typeof fetch;
    renderT();
    const sw = await screen.findByRole("switch");
    fireEvent.click(sw);
    await waitFor(() => expect(sw).not.toBeChecked());
    expect(call).toBeGreaterThanOrEqual(2);
  });

  /**
   * D-323 — reverting was the whole story: the switch flicked back and nothing
   * explained it. Rate-limited (429, real prose from RateLimitError) looked
   * exactly like a dead network, and both looked like the switch was broken.
   */
  it("states WHY the toggle failed, not just revert it", async () => {
    global.fetch = vi.fn((_url: string, init?: RequestInit) => {
      if (init?.method === "PATCH") {
        return Promise.resolve(
          Response.json(
            { success: false, error: "Too many requests, try again in 60s" },
            { status: 429 },
          ),
        );
      }
      return Promise.resolve(
        Response.json({ success: true, data: { marketingOptIn: false } }, { status: 200 }),
      );
    }) as unknown as typeof fetch;
    renderT();
    const sw = await screen.findByRole("switch");
    fireEvent.click(sw);

    // Business failure = tier 2 = banner in the panel, not a toast.
    expect(await screen.findByText(/Too many requests/i)).toBeInTheDocument();
    expect(snackbar.error).not.toHaveBeenCalled();
    await waitFor(() => expect(sw).not.toBeChecked());
  });

  it("sends a 500 to the system toast, not the panel banner", async () => {
    global.fetch = vi.fn((_url: string, init?: RequestInit) => {
      if (init?.method === "PATCH") {
        return Promise.resolve(
          Response.json({ success: false, error: "errors.generic" }, { status: 500 }),
        );
      }
      return Promise.resolve(
        Response.json({ success: true, data: { marketingOptIn: false } }, { status: 200 }),
      );
    }) as unknown as typeof fetch;
    renderT();
    const sw = await screen.findByRole("switch");
    fireEvent.click(sw);

    await waitFor(() => expect(snackbar.error).toHaveBeenCalled());
    await waitFor(() => expect(sw).not.toBeChecked());
  });

  it("shows a spinner next to the switch while the PATCH is in flight", async () => {
    let resolvePatch!: (v: unknown) => void;
    global.fetch = vi.fn((_url: string, init?: RequestInit) => {
      if (init?.method === "PATCH") {
        return new Promise((resolve) => {
          resolvePatch = () =>
            resolve({ ok: true, json: () => Promise.resolve({ success: true }) });
        });
      }
      return Promise.resolve({
        ok: true,
        json: () => Promise.resolve({ success: true, data: { marketingOptIn: false } }),
      });
    }) as unknown as typeof fetch;
    const { container } = renderT();
    const sw = await screen.findByRole("switch");
    fireEvent.click(sw);

    expect(container.querySelector(".MuiCircularProgress-root")).not.toBeNull();
    resolvePatch(undefined);
    await waitFor(() => expect(container.querySelector(".MuiCircularProgress-root")).toBeNull());
  });

  it("reverts the toggle when the PATCH throws", async () => {
    global.fetch = vi.fn((_url: string, init?: RequestInit) => {
      if (init?.method === "PATCH") return Promise.reject(new Error("boom"));
      return Promise.resolve({
        ok: true,
        json: () => Promise.resolve({ success: true, data: { marketingOptIn: false } }),
      });
    }) as unknown as typeof fetch;
    renderT();
    const sw = await screen.findByRole("switch");
    fireEvent.click(sw);
    await waitFor(() => expect(sw).not.toBeChecked());
  });

  it("shows the marketing toggle in a margin row with its hint", async () => {
    global.fetch = mockFetch(() =>
      Promise.resolve({ success: true, data: { marketingOptIn: false } }),
    ) as unknown as typeof fetch;
    renderT();

    const sw = await screen.findByRole("switch", { name: "account.notifications.marketing" });
    expect(screen.getByText("account.notifications.marginLabel")).toBeInTheDocument();
    expect(screen.getByText("account.notifications.marketingHint")).toBeInTheDocument();
    expect(sw).toBeInTheDocument();
  });

  it("marketingHint carries no unfounded frequency commitments in vi and en", () => {
    expect(enMessages.account.notifications.marketingHint).toBe(
      "You can turn this off at any time.",
    );
    expect(viMessages.account.notifications.marketingHint).toBe("Bạn có thể tắt bất cứ lúc nào.");
  });
});
