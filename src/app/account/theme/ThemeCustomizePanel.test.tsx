import { ThemeProvider } from "@mui/material/styles";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createThemeSkin } from "@/styles/theme";

vi.mock("@/contexts/LocaleContext", () => ({ useTranslation: () => ({ t: (k: string) => k }) }));
vi.mock("@/themes/ThemePreferenceContext", () => ({ useThemePreference: vi.fn() }));
vi.mock("@/contexts/SnackbarContext", () => ({ useSnackbar: vi.fn() }));
vi.mock("@/contexts/EntitlementContext", () => ({ useFeature: vi.fn() }));

import ThemeCustomizePanel from "./ThemeCustomizePanel";
import { useFeature } from "@/contexts/EntitlementContext";
import { useSnackbar } from "@/contexts/SnackbarContext";
import { useThemePreference } from "@/themes/ThemePreferenceContext";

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

beforeEach(() => {
  vi.clearAllMocks();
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

  it("free user with stored patch: Restore is enabled and sends { themeOverrides: null }", async () => {
    const { setThemeOverrides } = setup({
      allowed: false,
      themeOverrides: { radiusScale: 0.5 },
    });
    const fetchSpy = vi.spyOn(global, "fetch").mockResolvedValue({ ok: true } as Response);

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

  it("sequence guard: slow earlier failure does NOT roll back a newer click", async () => {
    const { setThemeOverrides } = setup({ allowed: true, themeOverrides: null });
    let rejectFirst!: () => void;
    const first = new Promise<Response>((_res, rej) => {
      rejectFirst = () => rej(new Error("fail"));
    });
    const second = Promise.resolve({ ok: true } as Response);
    vi.spyOn(global, "fetch").mockReturnValueOnce(first).mockReturnValueOnce(second);

    fireEvent.click(
      screen.getByRole("radio", { name: "themes.customize.buttonShapeOptions.pill" }),
    );
    fireEvent.click(screen.getByRole("radio", { name: "themes.customize.densityOptions.airy" }));

    rejectFirst();
    await waitFor(() => expect(errorToast).not.toHaveBeenCalled());
    expect(setThemeOverrides).not.toHaveBeenCalledWith(null);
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

    await waitFor(() => expect(screen.getByRole("alert")).toBeInTheDocument());
    expect(setThemeOverrides).toHaveBeenCalledWith(null);
  });
});
