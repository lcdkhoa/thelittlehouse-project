import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { ThemeProvider } from "@mui/material/styles";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import { appTheme } from "@/styles/theme";
import NotificationPreferencesSection from "./NotificationPreferencesSection";

vi.mock("@/contexts/LocaleContext", () => ({
  useTranslation: () => ({ t: (k: string) => k, locale: "en" }),
}));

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
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("shows a spinner until preferences load", async () => {
    let resolve!: (v: unknown) => void;
    global.fetch = vi.fn(
      () =>
        new Promise((res) => {
          resolve = () => res({ ok: true, json: () => ({ success: true, data: { marketingOptIn: true } }) });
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
      return Promise.resolve({ ok: true, json: () => Promise.resolve({ success: true, data: { marketingOptIn: false } }) });
    }) as unknown as typeof fetch;
    renderT();
    const sw = await screen.findByRole("switch");
    fireEvent.click(sw);
    await waitFor(() => expect(sw).not.toBeChecked());
    expect(call).toBeGreaterThanOrEqual(2);
  });

  it("reverts the toggle when the PATCH throws", async () => {
    global.fetch = vi.fn((_url: string, init?: RequestInit) => {
      if (init?.method === "PATCH") return Promise.reject(new Error("boom"));
      return Promise.resolve({ ok: true, json: () => Promise.resolve({ success: true, data: { marketingOptIn: false } }) });
    }) as unknown as typeof fetch;
    renderT();
    const sw = await screen.findByRole("switch");
    fireEvent.click(sw);
    await waitFor(() => expect(sw).not.toBeChecked());
  });
});
