import { ThemeProvider } from "@mui/material/styles";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createThemeSkin } from "@/styles/theme";

vi.mock("@/contexts/LocaleContext", () => ({ useTranslation: () => ({ t: (k: string) => k }) }));
vi.mock("@/themes/ThemePreferenceContext", async () => {
  const actual = await vi.importActual<typeof import("@/themes/ThemePreferenceContext")>(
    "@/themes/ThemePreferenceContext",
  );
  return { ...actual, useThemePreference: vi.fn() };
});
vi.mock("@/contexts/SnackbarContext", () => ({ useSnackbar: vi.fn() }));
vi.mock("@/contexts/EntitlementContext", () => ({ useFeature: vi.fn() }));

import ThemeCustomizePanel from "./ThemeCustomizePanel";
import { useFeature } from "@/contexts/EntitlementContext";
import { useSnackbar } from "@/contexts/SnackbarContext";
import { ThemePreferenceProvider, useThemePreference } from "@/themes/ThemePreferenceContext";

const mockedPref = vi.mocked(useThemePreference);
const mockedSnackbar = vi.mocked(useSnackbar);
const mockedFeature = vi.mocked(useFeature);
const errorToast = vi.fn();

function setup(
  opts: {
    allowed?: boolean;
    themeOverrides?: Record<string, unknown> | null;
  } = {},
) {
  const setThemeOverrides = vi.fn();
  mockedFeature.mockReturnValue({
    allowed: opts.allowed ?? true,
    value: opts.allowed ?? true,
  } as never);
  mockedPref.mockReturnValue({
    themePreset: "nha-nho",
    patternIntensity: "soft",
    themeOverrides: opts.themeOverrides ?? null,
    setThemePreset: vi.fn(),
    setPatternIntensity: vi.fn(),
    setThemeOverrides,
  } as never);
  mockedSnackbar.mockReturnValue({ error: errorToast, success: vi.fn() } as never);

  render(
    <ThemeProvider theme={createThemeSkin("nha-nho")}>
      <ThemeCustomizePanel />
    </ThemeProvider>,
  );
  return { setThemeOverrides };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("ThemeCustomizePanel", () => {
  it("free user: controls disabled, padlock + hint shown, Restore disabled when nothing stored", () => {
    setup({ allowed: false, themeOverrides: null });

    expect(screen.getByTestId("lock-icon")).toBeInTheDocument();
    expect(screen.getByText("themes.customize.lockedHint")).toBeInTheDocument();
    expect(screen.getByTestId("theme-preview-large")).toBeInTheDocument();
    expect(
      screen.getByRole("radio", { name: "themes.customize.buttonShapeOptions.pill" }),
    ).toBeDisabled();
    expect(screen.getByRole("button", { name: /themes\.customize\.reset/ })).toBeDisabled();
  });

  it("free user with stored patch: controls show skin defaults, Restore enabled and sends { themeOverrides: null }", async () => {
    const { setThemeOverrides } = setup({
      allowed: false,
      themeOverrides: { buttonShape: "pill", learnLayout: "board" },
    });
    const fetchSpy = vi.spyOn(global, "fetch").mockResolvedValue({ ok: true } as Response);

    expect(
      screen.getByRole("radio", { name: "themes.customize.buttonShapeOptions.radius" }),
    ).toBeChecked();
    expect(
      screen.getByRole("radio", { name: "themes.customize.buttonShapeOptions.pill" }),
    ).not.toBeChecked();
    expect(
      screen.getByRole("radio", { name: "themes.customize.learnLayoutOptions.desk" }),
    ).toBeChecked();
    expect(
      screen.getByRole("radio", { name: "themes.customize.learnLayoutOptions.board" }),
    ).not.toBeChecked();

    const resetBtn = screen.getByRole("button", { name: /themes\.customize\.reset/ });
    expect(resetBtn).not.toBeDisabled();
    fireEvent.click(resetBtn);

    expect(setThemeOverrides).toHaveBeenCalledWith(null);
    await waitFor(() => expect(fetchSpy).toHaveBeenCalled());
    const body = JSON.parse((fetchSpy.mock.calls[0][1] as RequestInit).body as string);
    expect(body).toEqual({ themeOverrides: null });
  });

  it("premium user: choosing Pill merges with stored patch, updates optimistically, and PATCHes", async () => {
    const { setThemeOverrides } = setup({
      allowed: true,
      themeOverrides: { density: "airy" },
    });
    const fetchSpy = vi.spyOn(global, "fetch").mockResolvedValue({ ok: true } as Response);

    fireEvent.click(
      screen.getByRole("radio", { name: "themes.customize.buttonShapeOptions.pill" }),
    );

    expect(setThemeOverrides).toHaveBeenCalledWith({ density: "airy", buttonShape: "pill" });
    await waitFor(() => expect(fetchSpy).toHaveBeenCalled());
    const body = JSON.parse((fetchSpy.mock.calls[0][1] as RequestInit).body as string);
    expect(body).toEqual({ themeOverrides: { density: "airy", buttonShape: "pill" } });
  });

  it("rolls back and shows error toast on 500", async () => {
    const { setThemeOverrides } = setup({
      allowed: true,
      themeOverrides: { density: "regular" },
    });
    vi.spyOn(global, "fetch").mockResolvedValue({ ok: false, status: 500 } as Response);

    fireEvent.click(
      screen.getByRole("radio", { name: "themes.customize.buttonShapeOptions.pill" }),
    );

    expect(setThemeOverrides).toHaveBeenCalledWith({ density: "regular", buttonShape: "pill" });
    await waitFor(() => expect(setThemeOverrides).toHaveBeenCalledWith({ density: "regular" }));
    expect(errorToast).toHaveBeenCalledWith("errors.generic");
  });

  it("dragging slider updates context without fetch; committing sends one PATCH with final value", async () => {
    const { setThemeOverrides } = setup({ allowed: true, themeOverrides: null });
    const fetchSpy = vi.spyOn(global, "fetch").mockResolvedValue({ ok: true } as Response);

    const sliderRoot = document.getElementById("personal-shape-radiusScale")!;
    sliderRoot.getBoundingClientRect = () =>
      ({ left: 0, right: 200, width: 200, top: 0, bottom: 20, height: 20 }) as DOMRect;
    sliderRoot.hasPointerCapture = () => false;
    sliderRoot.setPointerCapture = () => {};
    sliderRoot.releasePointerCapture = () => {};

    fireEvent.pointerDown(sliderRoot, { clientX: 40, clientY: 10, pointerId: 1 });
    fireEvent.pointerMove(document, { clientX: 70, clientY: 10, buttons: 1, pointerId: 1 });

    expect(setThemeOverrides).toHaveBeenCalledWith({ radiusScale: 0.4 });
    expect(setThemeOverrides).toHaveBeenCalledWith({ radiusScale: 0.7 });
    expect(fetchSpy).not.toHaveBeenCalled();

    fireEvent.pointerUp(document, { clientX: 70, clientY: 10, pointerId: 1 });

    await waitFor(() => expect(fetchSpy).toHaveBeenCalledTimes(1));
    const body = JSON.parse((fetchSpy.mock.calls[0][1] as RequestInit).body as string);
    expect(body).toEqual({ themeOverrides: { radiusScale: 0.7 } });
  });

  it("serialises saves: Restore fetch starts only after in-flight save settles", async () => {
    setup({ allowed: true, themeOverrides: { density: "regular" } });
    let resolveFirst!: (res: Response) => void;
    const first = new Promise<Response>((res) => {
      resolveFirst = res;
    });
    const second = Promise.resolve({ ok: true } as Response);
    const fetchSpy = vi
      .spyOn(global, "fetch")
      .mockReturnValueOnce(first)
      .mockReturnValueOnce(second);

    fireEvent.click(
      screen.getByRole("radio", { name: "themes.customize.buttonShapeOptions.pill" }),
    );
    await waitFor(() => expect(fetchSpy).toHaveBeenCalledTimes(1));

    fireEvent.click(screen.getByRole("button", { name: /themes\.customize\.reset/ }));
    await act(async () => {});
    expect(fetchSpy).toHaveBeenCalledTimes(1);

    resolveFirst({ ok: true } as Response);
    await waitFor(() => expect(fetchSpy).toHaveBeenCalledTimes(2));
    const secondBody = JSON.parse((fetchSpy.mock.calls[1][1] as RequestInit).body as string);
    expect(secondBody).toEqual({ themeOverrides: null });
  });

  it("sequence guard: earlier failure before later success does NOT toast or roll back second value", async () => {
    const { setThemeOverrides } = setup({ allowed: true, themeOverrides: null });
    let rejectFirst!: () => void;
    let resolveSecond!: (res: Response) => void;
    const first = new Promise<Response>((_res, rej) => {
      rejectFirst = () => rej(new Error("fail"));
    });
    const second = new Promise<Response>((res) => {
      resolveSecond = res;
    });
    const fetchSpy = vi
      .spyOn(global, "fetch")
      .mockReturnValueOnce(first)
      .mockReturnValueOnce(second);

    fireEvent.click(
      screen.getByRole("radio", { name: "themes.customize.buttonShapeOptions.pill" }),
    );
    fireEvent.click(screen.getByRole("radio", { name: "themes.customize.densityOptions.airy" }));

    await waitFor(() => expect(fetchSpy).toHaveBeenCalledTimes(1));
    rejectFirst();
    await act(async () => {});

    expect(errorToast).not.toHaveBeenCalled();
    expect(setThemeOverrides).not.toHaveBeenCalledWith(null);

    resolveSecond({ ok: true } as Response);
    await act(async () => {});

    expect(errorToast).not.toHaveBeenCalled();
    expect(setThemeOverrides.mock.calls.at(-1)?.[0]).toEqual({
      buttonShape: "pill",
      density: "airy",
    });
  });

  it("rolls back to the latest confirmed value after a success then a failure", async () => {
    const { setThemeOverrides } = setup({ allowed: true, themeOverrides: null });
    vi.spyOn(global, "fetch")
      .mockResolvedValueOnce({ ok: true } as Response)
      .mockResolvedValueOnce({ ok: false, status: 500 } as Response);

    fireEvent.click(
      screen.getByRole("radio", { name: "themes.customize.buttonShapeOptions.pill" }),
    );
    await waitFor(() => expect(global.fetch).toHaveBeenCalledTimes(1));

    fireEvent.click(screen.getByRole("radio", { name: "themes.customize.densityOptions.airy" }));
    await waitFor(() => expect(errorToast).toHaveBeenCalledWith("errors.generic"));

    expect(setThemeOverrides.mock.calls.at(-1)?.[0]).toEqual({ buttonShape: "pill" });
  });

  it("shows ModernAlert banner on 403 FEATURE_LOCKED", async () => {
    const { setThemeOverrides } = setup({ allowed: true, themeOverrides: null });
    vi.spyOn(global, "fetch").mockResolvedValue({
      ok: false,
      status: 403,
      json: async () => ({ code: "FEATURE_LOCKED" }),
    } as Response);

    fireEvent.click(
      screen.getByRole("radio", { name: "themes.customize.buttonShapeOptions.pill" }),
    );

    await waitFor(() =>
      expect(screen.getByText("themes.customize.lockedHint")).toBeInTheDocument(),
    );
    expect(setThemeOverrides).toHaveBeenCalledWith(null);
  });

  it("real ThemePreferenceProvider: dragging from fresh page then failing 500 rolls back to seed", async () => {
    const actual = await vi.importActual<typeof import("@/themes/ThemePreferenceContext")>(
      "@/themes/ThemePreferenceContext",
    );
    mockedPref.mockImplementation(actual.useThemePreference);
    mockedFeature.mockReturnValue({ allowed: true, value: true } as never);
    mockedSnackbar.mockReturnValue({ error: errorToast, success: vi.fn() } as never);
    vi.spyOn(global, "fetch").mockResolvedValue({ ok: false, status: 500 } as Response);

    function OverridesReader() {
      const { themeOverrides } = actual.useThemePreference();
      return <div data-testid="real-overrides">{JSON.stringify(themeOverrides)}</div>;
    }

    render(
      <ThemeProvider theme={createThemeSkin("nha-nho")}>
        <ThemePreferenceProvider
          initial={{ themePreset: "nha-nho", patternIntensity: "soft", themeOverrides: null }}
        >
          <ThemeCustomizePanel />
          <OverridesReader />
        </ThemePreferenceProvider>
      </ThemeProvider>,
    );

    const sliderRoot = document.getElementById("personal-shape-radiusScale")!;
    sliderRoot.getBoundingClientRect = () =>
      ({ left: 0, right: 200, width: 200, top: 0, bottom: 20, height: 20 }) as DOMRect;
    sliderRoot.hasPointerCapture = () => false;
    sliderRoot.setPointerCapture = () => {};
    sliderRoot.releasePointerCapture = () => {};

    fireEvent.pointerDown(sliderRoot, { clientX: 40, clientY: 10, pointerId: 1 });
    fireEvent.pointerMove(document, { clientX: 70, clientY: 10, buttons: 1, pointerId: 1 });
    expect(screen.getByTestId("real-overrides").textContent).toBe('{"radiusScale":0.7}');

    fireEvent.pointerUp(document, { clientX: 70, clientY: 10, pointerId: 1 });

    await waitFor(() => expect(errorToast).toHaveBeenCalledWith("errors.generic"));
    expect(screen.getByTestId("real-overrides").textContent).toBe("null");
    expect(screen.getByRole("slider", { name: "themes.customize.radius" })).toHaveAttribute(
      "aria-valuenow",
      "1",
    );
  });

  it("TimeoutError DOMException rolls back, toasts, and lets next queued save run", async () => {
    const { setThemeOverrides } = setup({ allowed: true, themeOverrides: null });
    const fetchSpy = vi
      .spyOn(global, "fetch")
      .mockRejectedValueOnce(new DOMException("The operation timed out.", "TimeoutError"))
      .mockResolvedValueOnce({ ok: true } as Response);

    fireEvent.click(
      screen.getByRole("radio", { name: "themes.customize.buttonShapeOptions.pill" }),
    );
    await waitFor(() => expect(errorToast).toHaveBeenCalledWith("errors.generic"));
    expect(setThemeOverrides).toHaveBeenCalledWith(null);

    fireEvent.click(screen.getByRole("radio", { name: "themes.customize.densityOptions.airy" }));
    await waitFor(() => expect(fetchSpy).toHaveBeenCalledTimes(2));

    expect(fetchSpy.mock.calls[0][1]).toEqual(
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
  });
});
