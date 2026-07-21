import { beforeEach, describe, expect, it, vi } from "vitest";

// The page is a Server Component that hands element slots (progress/rail/pane)
// to the CLIENT `PlayerShell`. Any FUNCTION prop on those elements is a runtime
// RSC-serialization error ("Functions cannot be passed to Client Components").
// Direct-render unit tests can't see this boundary, so guard it at the page.

vi.mock("@/lib/prisma", () => ({ prisma: {} }));
const getCurrentUser = vi.fn();
vi.mock("@/lib/auth", () => ({ getCurrentUser: () => getCurrentUser() }));
const getCoursePlayerData = vi.fn();
vi.mock("@/utils/get-course-player", () => ({
  getCoursePlayerData: () => getCoursePlayerData(),
}));
vi.mock("../../components/player-chrome", () => ({
  resolvePlayerChrome: vi.fn(async () => ({
    skinId: "skin",
    initialSettings: {},
    resetDefaults: {},
    canCustomizeBg: false,
  })),
}));
// Stub the rendering components: we inspect the ELEMENTS the page builds, not
// their output, so trivial stubs keep the element props intact and fast.
vi.mock("@/themes/SkinThemeProvider", () => ({ default: () => null }));
vi.mock("../../components/PlayerShell", () => ({ default: () => null }));
vi.mock("../../components/PlayerRail", () => ({ default: () => null }));
vi.mock("../../components/PlayerProgressBar", () => ({ default: () => null }));
vi.mock("./CourseHome", () => ({ default: () => null }));

import CourseHomePage from "./page";

const DATA = {
  isOwnerOrAdmin: false,
  modules: [{ id: "m1" }],
  course: { id: "c1", accentKey: null, title: "Course", visibility: "PUBLIC", ownerId: "o1" },
  progress: { completed: 0, total: 1, byType: [] },
};

async function renderPage(searchParams: Record<string, string> = {}) {
  return CourseHomePage({
    params: Promise.resolve({ slug: "prob-stats" }),
    searchParams: Promise.resolve(searchParams),
  });
}

beforeEach(() => {
  getCurrentUser.mockResolvedValue({ id: "u1", role: "student" });
  getCoursePlayerData.mockResolvedValue(DATA);
});

describe("CourseHomePage (server wiring)", () => {
  it("passes NO function props to the client PlayerShell's slot elements", async () => {
    const tree = await renderPage();
    // <SkinThemeProvider>{<PlayerShell rail pane progress .../>}</SkinThemeProvider>
    const shell = (tree as { props: { children: { props: Record<string, unknown> } } }).props
      .children;
    for (const slot of ["progress", "rail", "pane"] as const) {
      const el = shell.props[slot] as { props: Record<string, unknown> };
      for (const [key, value] of Object.entries(el.props)) {
        expect(
          typeof value,
          `${slot}.${key} must be serializable across the RSC boundary`,
        ).not.toBe("function");
      }
    }
  });

  it("puts the rail in browse mode and points the pane at the requested module", async () => {
    const tree = await renderPage({ module: "m1" });
    const shell = (tree as { props: { children: { props: Record<string, unknown> } } }).props
      .children;
    const rail = shell.props.rail as { props: Record<string, unknown> };
    const pane = shell.props.pane as { props: Record<string, unknown> };
    expect(rail.props.browse).toBe(true);
    expect(pane.props.activeModuleId).toBe("m1");
  });
});
