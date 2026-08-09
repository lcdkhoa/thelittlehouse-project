import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ThemeProvider, createTheme } from "@mui/material/styles";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createThemeSkin } from "@/styles/theme";

vi.mock("@/contexts/AuthContext", () => ({ useAuth: vi.fn() }));
vi.mock("@/contexts/EntitlementContext", () => ({ useEntitlements: vi.fn() }));
vi.mock("@/themes/ThemePreferenceContext", () => ({ useThemePreference: vi.fn() }));
vi.mock("@/contexts/SnackbarContext", () => ({ useSnackbar: vi.fn() }));
vi.mock("@/contexts/LocaleContext", () => ({ useTranslation: () => ({ t: (k: string) => k }) }));
const { routerPush, routerRefresh } = vi.hoisted(() => ({
  routerPush: vi.fn(),
  routerRefresh: vi.fn(),
}));
vi.mock("nextjs-toploader/app", () => ({
  useRouter: () => ({ push: routerPush, refresh: routerRefresh }),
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

function renderHeaderAuth(theme = createThemeSkin("nha-nho")) {
  return render(
    <ThemeProvider theme={theme}>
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
      setThemePreset: vi.fn(),
      patternIntensity: "soft",
      setPatternIntensity: vi.fn(),
    } as never);

    renderHeaderAuth();
    fireEvent.click(screen.getByRole("button"));

    expect(screen.getByText("themes.label")).toBeInTheDocument();
    expect(screen.getByText("themes.names.hoc-vui")).toBeInTheDocument();
    expect(screen.getByText("themes.default")).toBeInTheDocument();
  });

  it("keeps sign-out separated from the skin list by a divider (D-357)", () => {
    // Un-gating the switcher (D-356) deleted the `{isStaff && <Divider />}` that
    // used to close the theme block, so the last skin ran straight into the
    // sign-out row — one stray click away from an accidental logout.
    mockedAuth.mockReturnValue(teacher as never);
    mockedThemePref.mockReturnValue({
      themePreset: null,
      setThemePreset: vi.fn(),
      patternIntensity: "soft",
      setPatternIntensity: vi.fn(),
    } as never);

    renderHeaderAuth();
    fireEvent.click(screen.getByRole("button"));

    const list = document.querySelector(".MuiMenu-list");
    const rows = Array.from(list?.children ?? []);
    const signOutIdx = rows.findIndex((el) => el.textContent?.includes("common.signOut"));
    expect(signOutIdx).toBeGreaterThan(0);
    expect(rows[signOutIdx - 1].tagName.toLowerCase()).toBe("hr");
  });

  it("shows a help-guide item that navigates to /help", () => {
    mockedAuth.mockReturnValue({
      ...teacher,
      user: { ...teacher.user, role: "student" },
    } as never);
    mockedThemePref.mockReturnValue({
      themePreset: null,
      setThemePreset: vi.fn(),
      patternIntensity: "soft",
      setPatternIntensity: vi.fn(),
    } as never);

    renderHeaderAuth();
    fireEvent.click(screen.getByRole("button"));
    fireEvent.click(screen.getByText("header.help"));

    expect(routerPush).toHaveBeenCalledWith("/help");
  });

  it("shows the switcher for students (Pha 3 D-356 Decision A1)", () => {
    mockedAuth.mockReturnValue({
      ...teacher,
      user: { ...teacher.user, role: "student" },
    } as never);
    mockedThemePref.mockReturnValue({
      themePreset: null,
      setThemePreset: vi.fn(),
      patternIntensity: "soft",
      setPatternIntensity: vi.fn(),
    } as never);

    renderHeaderAuth();
    fireEvent.click(screen.getByRole("button"));

    expect(screen.getByText("themes.label")).toBeInTheDocument();
  });

  it("PATCHes and optimistically updates on select", async () => {
    const setThemePreset = vi.fn();
    mockedAuth.mockReturnValue(teacher as never);
    mockedThemePref.mockReturnValue({
      themePreset: "nha-nho",
      setThemePreset,
      patternIntensity: "soft",
      setPatternIntensity: vi.fn(),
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

  it("allows a free user to select theme skin (Pha 3 D-356 Decision A1)", async () => {
    const setThemePreset = vi.fn();
    mockedAuth.mockReturnValue({
      ...teacher,
      user: { ...teacher.user, role: "student", tier: "free" },
    } as never);
    mockedThemePref.mockReturnValue({
      themePreset: null,
      setThemePreset,
      patternIntensity: "soft",
      setPatternIntensity: vi.fn(),
    } as never);
    const fetchSpy = vi.spyOn(global, "fetch").mockResolvedValue({ ok: true } as Response);

    renderHeaderAuth();
    fireEvent.click(screen.getByRole("button"));
    expect(screen.getByText("themes.label")).toBeInTheDocument();
    fireEvent.click(screen.getByText("themes.names.hoc-vui"));

    expect(setThemePreset).toHaveBeenCalledWith("hoc-vui");
    await waitFor(() =>
      expect(fetchSpy).toHaveBeenCalledWith(
        "/api/account/theme",
        expect.objectContaining({ method: "PATCH" }),
      ),
    );
  });
});

describe("HeaderAuth — auth-state gating", () => {
  it("renders nothing while the session is resolving", () => {
    mockedAuth.mockReturnValue({
      user: null,
      isLoading: true,
      isAuthenticated: false,
      signOut: vi.fn(),
    } as never);
    mockedThemePref.mockReturnValue({
      themePreset: null,
      setThemePreset: vi.fn(),
      patternIntensity: "soft",
      setPatternIntensity: vi.fn(),
    } as never);

    const { container } = renderHeaderAuth();
    expect(container).toBeEmptyDOMElement();
  });

  it("shows a sign-in button for an anonymous visitor", () => {
    mockedAuth.mockReturnValue({
      user: null,
      isLoading: false,
      isAuthenticated: false,
      signOut: vi.fn(),
    } as never);
    mockedThemePref.mockReturnValue({
      themePreset: null,
      setThemePreset: vi.fn(),
      patternIntensity: "soft",
      setPatternIntensity: vi.fn(),
    } as never);

    renderHeaderAuth();
    expect(screen.getByRole("link", { name: "common.signIn" })).toHaveAttribute(
      "href",
      expect.stringContaining("/login"),
    );
  });

  it("shows a sign-in button when authenticated but the user record hasn't loaded yet", () => {
    mockedAuth.mockReturnValue({
      user: null,
      isLoading: false,
      isAuthenticated: true,
      signOut: vi.fn(),
    } as never);
    mockedThemePref.mockReturnValue({
      themePreset: null,
      setThemePreset: vi.fn(),
      patternIntensity: "soft",
      setPatternIntensity: vi.fn(),
    } as never);

    renderHeaderAuth();
    expect(screen.getByRole("link", { name: "common.signIn" })).toBeInTheDocument();
  });
});

describe("HeaderAuth — role-based menu", () => {
  beforeEach(() => {
    mockedThemePref.mockReturnValue({
      themePreset: null,
      setThemePreset: vi.fn(),
      patternIntensity: "soft",
      setPatternIntensity: vi.fn(),
    } as never);
  });

  it("gives an admin the admin console, manage-teaching, and my-learning links", () => {
    mockedAuth.mockReturnValue({
      ...teacher,
      user: { ...teacher.user, role: "admin" },
    } as never);

    renderHeaderAuth();
    fireEvent.click(screen.getByRole("button"));

    // Admin sees teaching AND learning links (only teachers are blocked from
    // learning, D-150; admin is not — the my-learning item is gated on
    // `role === "teacher" ? null : …`, so admin gets it).
    expect(screen.getByText("header.manageTeaching")).toBeInTheDocument();
    expect(screen.getByText("header.myLearning")).toBeInTheDocument();
    fireEvent.click(screen.getByText("header.admin"));
    expect(routerPush).toHaveBeenCalledWith("/admin");
  });

  it("navigates a teacher to /teach and hides my-learning", () => {
    mockedAuth.mockReturnValue(teacher as never);

    renderHeaderAuth();
    fireEvent.click(screen.getByRole("button"));

    expect(screen.queryByText("header.admin")).not.toBeInTheDocument();
    expect(screen.queryByText("header.myLearning")).not.toBeInTheDocument();
    fireEvent.click(screen.getByText("header.manageTeaching"));
    expect(routerPush).toHaveBeenCalledWith("/teach");
  });

  it("gives a student a my-learning link but no teaching/admin links", () => {
    mockedAuth.mockReturnValue({
      ...teacher,
      user: { ...teacher.user, role: "student" },
    } as never);

    renderHeaderAuth();
    fireEvent.click(screen.getByRole("button"));

    expect(screen.queryByText("header.admin")).not.toBeInTheDocument();
    expect(screen.queryByText("header.manageTeaching")).not.toBeInTheDocument();
    fireEvent.click(screen.getByText("header.myLearning"));
    expect(routerPush).toHaveBeenCalledWith("/my-learning");
  });

  it("navigates to notifications, account, and sign-out targets", () => {
    mockedAuth.mockReturnValue({
      ...teacher,
      user: { ...teacher.user, role: "student" },
    } as never);

    renderHeaderAuth();
    fireEvent.click(screen.getByRole("button"));
    fireEvent.click(screen.getByText("notifications.title"));
    expect(routerPush).toHaveBeenCalledWith("/notification");

    fireEvent.click(screen.getByRole("button"));
    fireEvent.click(screen.getByText("header.account"));
    expect(routerPush).toHaveBeenCalledWith("/account");
  });

  it("signs out, then routes home and refreshes the router", async () => {
    const signOut = vi.fn().mockResolvedValue(undefined);
    mockedAuth.mockReturnValue({
      ...teacher,
      user: { ...teacher.user, role: "student" },
      signOut,
    } as never);

    renderHeaderAuth();
    fireEvent.click(screen.getByRole("button"));
    fireEvent.click(screen.getByText("common.signOut"));

    await waitFor(() => expect(signOut).toHaveBeenCalled());
    expect(routerPush).toHaveBeenCalledWith("/");
    expect(routerRefresh).toHaveBeenCalled();
    // Menu closes as part of the sign-out flow. The MUI Menu keeps its node in
    // the DOM through the close transition, so poll for eventual removal (a
    // synchronous check races the transition; waitForElementToBeRemoved throws
    // if the node is already gone under coverage-instrumented timing).
    await waitFor(() => expect(screen.queryByText("common.signOut")).not.toBeInTheDocument());
  });
});

describe("HeaderAuth — tier badge / avatar ring", () => {
  it("shows no plan badge and the warning-colored ring fallback for a free-tier user", () => {
    mockedAuth.mockReturnValue(teacher as never);
    mockedEntitlements.mockReturnValue({ planKey: "free" } as never);
    mockedThemePref.mockReturnValue({
      themePreset: null,
      setThemePreset: vi.fn(),
      patternIntensity: "soft",
      setPatternIntensity: vi.fn(),
    } as never);

    renderHeaderAuth();
    expect(screen.queryByText("PREM")).not.toBeInTheDocument();
    expect(screen.queryByText("ULTRA")).not.toBeInTheDocument();
  });

  it("shows the ULTRA badge for an ultra-tier user", () => {
    mockedAuth.mockReturnValue(teacher as never);
    mockedEntitlements.mockReturnValue({ planKey: "ultra" } as never);
    mockedThemePref.mockReturnValue({
      themePreset: null,
      setThemePreset: vi.fn(),
      patternIntensity: "soft",
      setPatternIntensity: vi.fn(),
    } as never);

    renderHeaderAuth();
    expect(screen.getByText("ULTRA")).toBeInTheDocument();
  });

  it("shows the PREM badge for a premium-tier user", () => {
    mockedAuth.mockReturnValue(teacher as never);
    mockedEntitlements.mockReturnValue({ planKey: "premium" } as never);
    mockedThemePref.mockReturnValue({
      themePreset: null,
      setThemePreset: vi.fn(),
      patternIntensity: "soft",
      setPatternIntensity: vi.fn(),
    } as never);

    renderHeaderAuth();
    expect(screen.getByText("PREM")).toBeInTheDocument();
  });

  it("renders the user's avatar image instead of an initial when present", () => {
    mockedAuth.mockReturnValue({
      ...teacher,
      user: { ...teacher.user, image: "https://example.com/a.png" },
    } as never);
    mockedEntitlements.mockReturnValue({ planKey: "free" } as never);
    mockedThemePref.mockReturnValue({
      themePreset: null,
      setThemePreset: vi.fn(),
      patternIntensity: "soft",
      setPatternIntensity: vi.fn(),
    } as never);

    renderHeaderAuth();
    expect(screen.getByRole("img")).toHaveAttribute("src", "https://example.com/a.png");
    expect(screen.queryByText("C")).not.toBeInTheDocument();
  });

  it("falls back to the email initial when the user has no display name", () => {
    mockedAuth.mockReturnValue({
      ...teacher,
      user: { ...teacher.user, name: "", email: "zed@example.com", image: null },
    } as never);
    mockedEntitlements.mockReturnValue({ planKey: "free" } as never);
    mockedThemePref.mockReturnValue({
      themePreset: null,
      setThemePreset: vi.fn(),
      patternIntensity: "soft",
      setPatternIntensity: vi.fn(),
    } as never);

    renderHeaderAuth();
    expect(screen.getByText("Z")).toBeInTheDocument();
  });

  it("still renders correctly when the MUI theme has no CSS-variables palette (defensive fallback)", () => {
    mockedAuth.mockReturnValue(teacher as never);
    mockedEntitlements.mockReturnValue({ planKey: "premium" } as never);
    mockedThemePref.mockReturnValue({
      themePreset: null,
      setThemePreset: vi.fn(),
      patternIntensity: "soft",
      setPatternIntensity: vi.fn(),
    } as never);

    // A plain (non cssVariables) theme has no `.vars`, exercising the
    // `(muiTheme.vars || muiTheme).palette` fallback branch.
    renderHeaderAuth(createTheme());
    expect(screen.getByText("PREM")).toBeInTheDocument();
  });
});

describe("HeaderAuth — theme-switch failure rollback", () => {
  it("rolls back and shows an error toast when the PATCH fails", async () => {
    const setThemePreset = vi.fn();
    const errorToast = vi.fn();
    mockedAuth.mockReturnValue(teacher as never);
    mockedThemePref.mockReturnValue({
      themePreset: "nha-nho",
      setThemePreset,
      patternIntensity: "soft",
      setPatternIntensity: vi.fn(),
    } as never);
    mockedSnackbar.mockReturnValue({
      error: errorToast,
      success: vi.fn(),
      info: vi.fn(),
      warning: vi.fn(),
    } as never);
    vi.spyOn(global, "fetch").mockResolvedValue({ ok: false } as Response);

    renderHeaderAuth();
    fireEvent.click(screen.getByRole("button"));
    fireEvent.click(screen.getByText("themes.names.hoc-vui"));

    expect(setThemePreset).toHaveBeenCalledWith("hoc-vui");
    await waitFor(() => expect(setThemePreset).toHaveBeenCalledWith("nha-nho"));
    expect(errorToast).toHaveBeenCalledWith("common.errors.generic");
  });

  it("rolls back and shows an error toast when the PATCH request throws", async () => {
    const setThemePreset = vi.fn();
    const errorToast = vi.fn();
    mockedAuth.mockReturnValue(teacher as never);
    mockedThemePref.mockReturnValue({
      themePreset: null,
      setThemePreset,
      patternIntensity: "soft",
      setPatternIntensity: vi.fn(),
    } as never);
    mockedSnackbar.mockReturnValue({
      error: errorToast,
      success: vi.fn(),
      info: vi.fn(),
      warning: vi.fn(),
    } as never);
    vi.spyOn(global, "fetch").mockRejectedValue(new Error("offline"));

    renderHeaderAuth();
    fireEvent.click(screen.getByRole("button"));
    fireEvent.click(screen.getByText("themes.names.hoc-vui"));

    expect(setThemePreset).toHaveBeenCalledWith("hoc-vui");
    await waitFor(() => expect(setThemePreset).toHaveBeenCalledWith(null));
    expect(errorToast).toHaveBeenCalledWith("common.errors.generic");
  });
});

// ── Hoa văn nền (D-360) ──────────────────────────────────────────────────────
// Hai trục trong cùng một menu: bộ giao diện quyết định HÌNH hoa văn, ba nấc này
// quyết định ĐỘ ĐẬM. Chúng phải độc lập — đổi cái này không được đụng cái kia.
describe("HeaderAuth background-pattern control", () => {
  const prefWith = (patternIntensity: string, setPatternIntensity = vi.fn()) => {
    mockedThemePref.mockReturnValue({
      themePreset: null,
      setThemePreset: vi.fn(),
      patternIntensity,
      setPatternIntensity,
    } as never);
    return setPatternIntensity;
  };

  it.each([
    ["student", "free"],
    ["teacher", "free"],
    ["teacher", "premium"],
    ["admin", "ultra"],
  ])("offers all three intensities to a %s on the %s tier (no gate — D-356 A1)", (role, tier) => {
    mockedAuth.mockReturnValue({ ...teacher, user: { ...teacher.user, role, tier } } as never);
    mockedEntitlements.mockReturnValue({ planKey: tier } as never);
    prefWith("soft");

    renderHeaderAuth();
    fireEvent.click(screen.getByRole("button"));

    expect(screen.getByText("themes.pattern.label")).toBeInTheDocument();
    expect(screen.getByText("themes.pattern.flat")).toBeInTheDocument();
    expect(screen.getByText("themes.pattern.soft")).toBeInTheDocument();
    expect(screen.getByText("themes.pattern.bold")).toBeInTheDocument();
  });

  it("PATCHes ONLY the intensity — the chosen skin must not be resent or cleared", async () => {
    mockedAuth.mockReturnValue(teacher as never);
    const setPatternIntensity = prefWith("soft");
    const fetchSpy = vi.spyOn(global, "fetch").mockResolvedValue({ ok: true } as Response);

    renderHeaderAuth();
    fireEvent.click(screen.getByRole("button"));
    fireEvent.click(screen.getByText("themes.pattern.bold"));

    expect(setPatternIntensity).toHaveBeenCalledWith("bold");
    await waitFor(() => expect(fetchSpy).toHaveBeenCalled());
    const body = JSON.parse((fetchSpy.mock.calls[0][1] as RequestInit).body as string);
    expect(body).toEqual({ patternIntensity: "bold" });
  });

  it("rolls back to the previous intensity and warns when the save fails", async () => {
    const errorToast = vi.fn();
    mockedAuth.mockReturnValue(teacher as never);
    const setPatternIntensity = prefWith("bold");
    mockedSnackbar.mockReturnValue({
      error: errorToast,
      success: vi.fn(),
      info: vi.fn(),
      warning: vi.fn(),
    } as never);
    vi.spyOn(global, "fetch").mockResolvedValue({ ok: false } as Response);

    renderHeaderAuth();
    fireEvent.click(screen.getByRole("button"));
    fireEvent.click(screen.getByText("themes.pattern.flat"));

    expect(setPatternIntensity).toHaveBeenCalledWith("flat");
    await waitFor(() => expect(setPatternIntensity).toHaveBeenCalledWith("bold"));
    expect(errorToast).toHaveBeenCalledWith("common.errors.generic");
  });

  it("ticks the intensity the user is actually on", () => {
    mockedAuth.mockReturnValue(teacher as never);
    prefWith("flat");

    renderHeaderAuth();
    fireEvent.click(screen.getByRole("button"));

    const rows = Array.from(document.querySelectorAll(".MuiMenu-list > li"));
    const flatRow = rows.find((el) => el.textContent?.includes("themes.pattern.flat"))!;
    const boldRow = rows.find((el) => el.textContent?.includes("themes.pattern.bold"))!;
    expect(flatRow.className).toContain("Mui-selected");
    expect(boldRow.className).not.toContain("Mui-selected");
  });

  it("keeps the sign-out divider below the new block (D-357 finding 6)", () => {
    mockedAuth.mockReturnValue(teacher as never);
    prefWith("soft");

    renderHeaderAuth();
    fireEvent.click(screen.getByRole("button"));

    const rows = Array.from(document.querySelector(".MuiMenu-list")?.children ?? []);
    const signOutIdx = rows.findIndex((el) => el.textContent?.includes("common.signOut"));
    const boldIdx = rows.findIndex((el) => el.textContent?.includes("themes.pattern.bold"));
    expect(boldIdx).toBeGreaterThan(-1);
    expect(boldIdx).toBeLessThan(signOutIdx);
    expect(rows[signOutIdx - 1].tagName.toLowerCase()).toBe("hr");
  });
});
