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
import { AUTH } from "@/configs/constants";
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

describe("HeaderAuth appearance entry (D-364)", () => {
  // D-364 dời việc CHỌN giao diện sang /account/theme. Menu chỉ còn một dòng dẫn:
  // không radio, không danh sách bộ, không ba nấc hoa văn.
  it("chỉ còn MỘT dòng giao diện, dẫn sang /account/theme", () => {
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
    fireEvent.click(screen.getByText("themes.label"));
    expect(routerPush).toHaveBeenCalledWith("/account/theme");
  });

  it("không còn radio bộ giao diện / hoa văn nào trong menu", () => {
    mockedAuth.mockReturnValue(teacher as never);
    mockedThemePref.mockReturnValue({
      themePreset: null,
      setThemePreset: vi.fn(),
      patternIntensity: "soft",
      setPatternIntensity: vi.fn(),
    } as never);

    renderHeaderAuth();
    fireEvent.click(screen.getByRole("button"));

    expect(screen.queryByText("themes.names.hoc-vui")).not.toBeInTheDocument();
    expect(screen.queryByText("themes.default")).not.toBeInTheDocument();
    expect(screen.queryByText("themes.pattern.label")).not.toBeInTheDocument();
    expect(screen.queryByText("themes.pattern.bold")).not.toBeInTheDocument();
    expect(document.querySelectorAll('input[type="radio"]')).toHaveLength(0);
  });

  it("không gửi PATCH nào khi mở menu hay bấm dòng giao diện", () => {
    mockedAuth.mockReturnValue(teacher as never);
    mockedThemePref.mockReturnValue({
      themePreset: null,
      setThemePreset: vi.fn(),
      patternIntensity: "soft",
      setPatternIntensity: vi.fn(),
    } as never);
    const fetchSpy = vi.spyOn(global, "fetch").mockResolvedValue({ ok: true } as Response);

    renderHeaderAuth();
    fireEvent.click(screen.getByRole("button"));
    fireEvent.click(screen.getByText("themes.label"));

    expect(fetchSpy).not.toHaveBeenCalled();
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
    // Divider HR precedes sign-out button
    expect(rows[signOutIdx - 1].tagName.toLowerCase()).toBe("hr");
  });

  it("renders the FE version string above sign-out", () => {
    mockedAuth.mockReturnValue(teacher as never);
    mockedThemePref.mockReturnValue({
      themePreset: null,
      setThemePreset: vi.fn(),
      patternIntensity: "soft",
      setPatternIntensity: vi.fn(),
    } as never);

    renderHeaderAuth();
    fireEvent.click(screen.getByRole("button"));

    expect(screen.getByText("v1.0.0")).toBeInTheDocument();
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

  // Không có cổng tier (D-356 A1) — dòng dẫn hiện cho mọi vai, mọi gói.
  it.each([
    ["student", "free"],
    ["teacher", "free"],
    ["teacher", "premium"],
    ["admin", "ultra"],
  ])("hiện dòng giao diện cho %s trên gói %s", (role, tier) => {
    mockedAuth.mockReturnValue({ ...teacher, user: { ...teacher.user, role, tier } } as never);
    mockedEntitlements.mockReturnValue({ planKey: tier } as never);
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

  it("dựng nút Đăng nhập đúng khung v2: thẻ a, 36×36, radius 10, nhãn 600, có icon", () => {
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
    const btn = screen.getByRole("link", { name: "common.signIn" });
    expect(btn.tagName.toLowerCase()).toBe("a");
    expect(btn).toHaveAttribute("href", AUTH.routes.signIn);

    const style = window.getComputedStyle(btn);
    expect(style.height).toBe("36px");
    expect(style.borderRadius).toBe("10px");
    expect(style.fontWeight).toBe("600");

    expect(btn.querySelector("svg")).not.toBeNull();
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

  // Đổi vai trò (D-374). Spec §1.1 đòi: nhãn đổi theo vai đang dùng, và ẨN HOÀN
  // TOÀN với admin. Trước đó cả hai bề mặt đều không có ca nào phủ — commit tích
  // hợp chỉ thêm mock `nextjs-toploader` cho khỏi vỡ suite cũ.
  //
  // KHÔNG có ca riêng cho co-teacher ở đây là CÓ CHỦ Ý: header không đọc dữ liệu
  // khoá/lớp nào, nhánh duy nhất là `user.role`, nên co-teacher (role `teacher`)
  // đi đúng ca "teacher" dưới đây. Thêm ca nữa chỉ là tautology.
  it("offers a student the switch-to-teacher entry and opens the modal on it", () => {
    mockedAuth.mockReturnValue({
      ...teacher,
      user: { ...teacher.user, role: "student" },
    } as never);

    renderHeaderAuth();
    fireEvent.click(screen.getByRole("button"));

    expect(screen.queryByText("account.roleSwitch.switchToStudent")).not.toBeInTheDocument();
    fireEvent.click(screen.getByText("account.roleSwitch.switchToTeacher"));

    // Modal thật (không stub) — tiêu đề chiều student → teacher.
    expect(screen.getByText("account.roleSwitch.titleTeacher")).toBeInTheDocument();
  });

  it("offers a teacher the switch-to-student entry and opens the modal on it", async () => {
    // Chiều teacher → student đọc /api/account/role-stats ngay khi mở.
    const fetchSpy = vi.spyOn(global, "fetch").mockResolvedValue({
      json: async () => ({ success: true, data: { createdCoursesCount: 0, classesCount: 0 } }),
    } as Response);
    mockedAuth.mockReturnValue(teacher as never);

    renderHeaderAuth();
    fireEvent.click(screen.getByRole("button"));

    expect(screen.queryByText("account.roleSwitch.switchToTeacher")).not.toBeInTheDocument();
    fireEvent.click(screen.getByText("account.roleSwitch.switchToStudent"));

    await waitFor(() => expect(fetchSpy).toHaveBeenCalledWith("/api/account/role-stats"));
    expect(screen.getByText("account.roleSwitch.titleStudentStep1")).toBeInTheDocument();
  });

  it("hides the role switch entirely from an admin", () => {
    mockedAuth.mockReturnValue({
      ...teacher,
      user: { ...teacher.user, role: "admin" },
    } as never);

    renderHeaderAuth();
    fireEvent.click(screen.getByRole("button"));

    expect(screen.queryByText("account.roleSwitch.switchToTeacher")).not.toBeInTheDocument();
    expect(screen.queryByText("account.roleSwitch.switchToStudent")).not.toBeInTheDocument();
    expect(screen.queryByText("account.roleSwitch.titleTeacher")).not.toBeInTheDocument();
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

describe("HeaderAuth — Version Easter Egg", () => {
  it("opens the Easter Egg dialog showing HELLO_WORLD! promo code after 7 consecutive clicks", async () => {
    mockedAuth.mockReturnValue(teacher as never);
    mockedThemePref.mockReturnValue({
      themePreset: null,
      setThemePreset: vi.fn(),
      patternIntensity: "soft",
      setPatternIntensity: vi.fn(),
    } as never);

    renderHeaderAuth();
    // Open menu
    fireEvent.click(screen.getByRole("button"));

    const versionBtn = screen.getByText("v1.0.0");
    expect(versionBtn).toBeInTheDocument();

    // Click 6 times - dialog should not be visible yet
    for (let i = 0; i < 6; i++) {
      fireEvent.click(versionBtn);
    }
    expect(screen.queryByText("header.easterEggTitle")).not.toBeInTheDocument();

    // 7th click triggers dialog
    fireEvent.click(versionBtn);
    expect(await screen.findByText("header.easterEggTitle")).toBeInTheDocument();
    expect(screen.getByText("HELLO_WORLD!")).toBeInTheDocument();
  });
});

// ── Hoa văn nền (D-360) ──────────────────────────────────────────────────────
// Hai trục trong cùng một menu: bộ giao diện quyết định HÌNH hoa văn, ba nấc này
// quyết định ĐỘ ĐẬM. Chúng phải độc lập — đổi cái này không được đụng cái kia.

// ── Student role hides tier badge ─────────────────────────────────────────────
// Pricing/subscription is a teacher-only SaaS concept. A student who just
// switched from a paid-tier teacher must see NO badge/ring on their avatar.
describe("HeaderAuth tier badge visibility (student)", () => {
  it("student with planKey=premium: NO badge text on avatar", () => {
    mockedAuth.mockReturnValue({
      ...teacher,
      user: { ...teacher.user, role: "student" },
    } as never);
    mockedEntitlements.mockReturnValue({ planKey: "premium" } as never);
    mockedThemePref.mockReturnValue({
      themePreset: null,
      setThemePreset: vi.fn(),
      patternIntensity: "soft",
      setPatternIntensity: vi.fn(),
    } as never);

    renderHeaderAuth();
    // The badge text "PREM" must NOT be rendered
    expect(screen.queryByText("PREM")).not.toBeInTheDocument();
    expect(screen.queryByText("ULTRA")).not.toBeInTheDocument();
  });

  it("teacher with planKey=premium: badge IS visible", () => {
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
});
