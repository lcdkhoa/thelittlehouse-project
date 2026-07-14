import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ThemeProvider } from "@mui/material/styles";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createThemeSkin } from "@/styles/theme";

vi.mock("@/contexts/AuthContext", () => ({ useAuth: vi.fn() }));
vi.mock("@/contexts/EntitlementContext", () => ({ useEntitlements: vi.fn() }));
vi.mock("@/themes/ThemePreferenceContext", () => ({ useThemePreference: vi.fn() }));
vi.mock("@/contexts/SnackbarContext", () => ({ useSnackbar: vi.fn() }));
vi.mock("@/contexts/LocaleContext", () => ({ useTranslation: () => ({ t: (k: string) => k }) }));
const { routerPush } = vi.hoisted(() => ({ routerPush: vi.fn() }));
vi.mock("nextjs-toploader/app", () => ({
  useRouter: () => ({ push: routerPush, refresh: vi.fn() }),
}));

import HeaderAuth from "./HeaderAuth";
import { useAuth } from "@/contexts/AuthContext";
import { useEntitlements } from "@/contexts/EntitlementContext";
import { useSnackbar } from "@/contexts/SnackbarContext";
import { useThemePreference } from "@/themes/ThemePreferenceContext";

const mockedAuth = vi.mocked(useAuth);
const mockedEntitlements = vi.mocked(useEntitlements);
const mockedThemePref = vi.mocked(useThemePreference);
const mockedSnackbar = vi.mocked(useSnackbar);

function renderHeaderAuth() {
  return render(
    <ThemeProvider theme={createThemeSkin("nha-nho")}>
      <HeaderAuth />
    </ThemeProvider>,
  );
}

const teacher = {
  user: { id: "u1", name: "Cô Lan", email: "lan@x.vn", role: "teacher", image: null },
  isLoading: false,
  isAuthenticated: true,
  signOut: vi.fn(),
};

beforeEach(() => {
  vi.clearAllMocks();
  mockedEntitlements.mockReturnValue({ planKey: "premium" } as never);
  mockedSnackbar.mockReturnValue({
    error: vi.fn(),
    success: vi.fn(),
    info: vi.fn(),
    warning: vi.fn(),
  } as never);
});

describe("HeaderAuth appearance switcher", () => {
  it("shows the theme radio group for a premium teacher", () => {
    mockedAuth.mockReturnValue(teacher as never);
    mockedThemePref.mockReturnValue({
      themePreset: "nha-nho",
      canSelect: true,
      setThemePreset: vi.fn(),
    } as never);

    renderHeaderAuth();
    fireEvent.click(screen.getByRole("button"));

    expect(screen.getByText("themes.label")).toBeInTheDocument();
    expect(screen.getByText("themes.names.hoc-vui")).toBeInTheDocument();
    expect(screen.getByText("themes.default")).toBeInTheDocument();
  });

  it("shows a help-guide item that navigates to /help", () => {
    mockedAuth.mockReturnValue({
      ...teacher,
      user: { ...teacher.user, role: "student" },
    } as never);
    mockedThemePref.mockReturnValue({
      themePreset: null,
      canSelect: false,
      setThemePreset: vi.fn(),
    } as never);

    renderHeaderAuth();
    fireEvent.click(screen.getByRole("button"));
    fireEvent.click(screen.getByText("header.help"));

    expect(routerPush).toHaveBeenCalledWith("/help");
  });

  it("hides the switcher entirely for students", () => {
    mockedAuth.mockReturnValue({
      ...teacher,
      user: { ...teacher.user, role: "student" },
    } as never);
    mockedThemePref.mockReturnValue({
      themePreset: null,
      canSelect: false,
      setThemePreset: vi.fn(),
    } as never);

    renderHeaderAuth();
    fireEvent.click(screen.getByRole("button"));

    expect(screen.queryByText("themes.label")).not.toBeInTheDocument();
  });

  it("PATCHes and optimistically updates on select", async () => {
    const setThemePreset = vi.fn();
    mockedAuth.mockReturnValue(teacher as never);
    mockedThemePref.mockReturnValue({
      themePreset: "nha-nho",
      canSelect: true,
      setThemePreset,
    } as never);
    const fetchSpy = vi.spyOn(global, "fetch").mockResolvedValue({ ok: true } as Response);

    renderHeaderAuth();
    fireEvent.click(screen.getByRole("button"));
    fireEvent.click(screen.getByText("themes.names.hoc-vui"));

    expect(setThemePreset).toHaveBeenCalledWith("hoc-vui");
    await waitFor(() =>
      expect(fetchSpy).toHaveBeenCalledWith(
        "/api/account/theme",
        expect.objectContaining({ method: "PATCH" }),
      ),
    );
  });

  it("does not fire when a free teacher clicks a disabled option", () => {
    const setThemePreset = vi.fn();
    mockedAuth.mockReturnValue(teacher as never);
    mockedThemePref.mockReturnValue({
      themePreset: null,
      canSelect: false,
      setThemePreset,
    } as never);
    const fetchSpy = vi.spyOn(global, "fetch").mockResolvedValue({ ok: true } as Response);

    renderHeaderAuth();
    fireEvent.click(screen.getByRole("button"));
    // Locked upsell affordance is present.
    expect(screen.getByText("themes.label")).toBeInTheDocument();
    fireEvent.click(screen.getByText("themes.names.hoc-vui"));

    expect(setThemePreset).not.toHaveBeenCalled();
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
