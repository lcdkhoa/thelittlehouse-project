import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { ThemeProvider } from "@mui/material/styles";
import { appTheme } from "@/styles/theme";
import { LocaleProvider } from "@/contexts/LocaleContext";

vi.mock("@/lib/auth", () => ({
  getCurrentUser: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    user: {
      findUnique: vi.fn(),
    },
  },
}));

vi.mock("./data", () => ({
  getMyLearning: vi.fn(),
}));

vi.mock("@/lib/student-today", () => ({
  getStudentToday: vi.fn(),
}));

// Mock child components to verify integration
vi.mock("./components/ClassInvitesPanel", () => ({
  default: () => <div data-testid="class-invites-panel" />,
}));
vi.mock("./components/ResumeHero", () => ({
  default: () => <div data-testid="resume-hero" />,
}));
vi.mock("./components/today/MomentumMini", () => ({
  default: () => <div data-testid="momentum-mini" />,
}));
vi.mock("./components/today/RemarksList", () => ({
  default: () => <div data-testid="remarks-list" />,
}));
vi.mock("./components/today/SideCourses", () => ({
  default: () => <div data-testid="side-courses" />,
}));
vi.mock("./components/today/StudentTodayHeader", () => ({
  default: () => <div data-testid="student-today-header" />,
}));
vi.mock("./components/today/StudentStarterCard", () => ({
  default: () => <div data-testid="student-starter-card">Bắt đầu học trong 3 bước</div>,
}));
vi.mock("./components/today/UpcomingList", () => ({
  default: () => <div data-testid="upcoming-list" />,
}));

import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getMyLearning } from "./data";
import { getStudentToday } from "@/lib/student-today";
import MyLearningPage from "./page";

const mockedGetCurrentUser = vi.mocked(getCurrentUser);
const mockedGetMyLearning = vi.mocked(getMyLearning);
const mockedGetStudentToday = vi.mocked(getStudentToday);
const mockedFindUnique = vi.mocked(prisma.user.findUnique);

describe("MyLearningPage", () => {
  it("renders the today layout with all main and side components", async () => {
    mockedFindUnique.mockResolvedValue({ name: "Minh Hà" } as { name: string });
    mockedGetCurrentUser.mockResolvedValue({
      id: "u1",
      email: "ha@example.com",
      role: "student",
      tier: "free",
      tierExpiresAt: null,
      themePreset: null,
      patternIntensity: null,
      roleChosenAt: new Date(),
    });

    mockedGetMyLearning.mockResolvedValue({
      completedLessonIds: ["l1"],
      completedAt: [new Date().toISOString()],
      certificateCount: 0,
      enrollments: [
        {
          lastLessonId: "l1",
          canUnenroll: true,
          class: { title: "Lớp 9A2", kind: "MANAGED", status: "ACTIVE" },
          course: {
            id: "c1",
            slug: "toan-9",
            title: "Toán 9",
            coverImage: null,
            owner: { name: "Cô Mai" },
            modules: [
              {
                id: "m1",
                lessons: [
                  { id: "l1", optional: false },
                  { id: "l2", optional: false },
                ],
              },
            ],
          },
        },
      ],
    });

    mockedGetStudentToday.mockResolvedValue({
      overdue: [],
      overdueTotal: 0,
      upcoming: [],
      remarks: [],
      dueTodayCount: 1,
    });

    const jsx = await MyLearningPage();
    render(
      <ThemeProvider theme={appTheme}>
        <LocaleProvider initialLocale="vi">{jsx}</LocaleProvider>
      </ThemeProvider>,
    );

    expect(screen.getByTestId("student-today-header")).toBeInTheDocument();
    expect(screen.queryByTestId("student-starter-card")).not.toBeInTheDocument();
    expect(screen.getByTestId("resume-hero")).toBeInTheDocument();
    expect(screen.getByTestId("upcoming-list")).toBeInTheDocument();
    expect(screen.getByTestId("remarks-list")).toBeInTheDocument();
    expect(screen.getByTestId("momentum-mini")).toBeInTheDocument();
    expect(screen.getByTestId("class-invites-panel")).toBeInTheDocument();
    expect(screen.getByTestId("side-courses")).toBeInTheDocument();
  });

  it("0 enrollments: hiện thẻ bắt đầu học", async () => {
    mockedFindUnique.mockResolvedValue({ name: "Minh Hà" } as { name: string });
    mockedGetCurrentUser.mockResolvedValue({
      id: "u1",
      email: "ha@example.com",
      role: "student",
      tier: "free",
      tierExpiresAt: null,
      themePreset: null,
      patternIntensity: null,
      roleChosenAt: new Date(),
    });

    mockedGetMyLearning.mockResolvedValue({
      completedLessonIds: [],
      completedAt: [],
      certificateCount: 0,
      enrollments: [],
    });

    mockedGetStudentToday.mockResolvedValue({
      overdue: [],
      overdueTotal: 0,
      upcoming: [],
      remarks: [],
      dueTodayCount: 0,
    });

    const jsx = await MyLearningPage();
    render(
      <ThemeProvider theme={appTheme}>
        <LocaleProvider initialLocale="vi">{jsx}</LocaleProvider>
      </ThemeProvider>,
    );

    expect(screen.getByText("Bắt đầu học trong 3 bước")).toBeInTheDocument();
  });

  it("dùng ModernAppPage: đúng một main với data-app-page='list'", async () => {
    mockedFindUnique.mockResolvedValue({ name: "Minh Hà" } as { name: string });
    mockedGetCurrentUser.mockResolvedValue({
      id: "u1",
      email: "ha@example.com",
      role: "student",
      tier: "free",
      tierExpiresAt: null,
      themePreset: null,
      patternIntensity: null,
      roleChosenAt: new Date(),
    });

    mockedGetMyLearning.mockResolvedValue({
      completedLessonIds: [],
      completedAt: [],
      certificateCount: 0,
      enrollments: [],
    });

    mockedGetStudentToday.mockResolvedValue({
      overdue: [],
      overdueTotal: 0,
      upcoming: [],
      remarks: [],
      dueTodayCount: 0,
    });

    const jsx = await MyLearningPage();
    const { container } = render(
      <ThemeProvider theme={appTheme}>
        <LocaleProvider initialLocale="vi">{jsx}</LocaleProvider>
      </ThemeProvider>,
    );

    const mains = container.querySelectorAll("main");
    expect(mains).toHaveLength(1);
    expect(mains[0]).toHaveAttribute("data-app-page", "list");
  });
});
