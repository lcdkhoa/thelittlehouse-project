import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders, within } from "@/../test/render";

vi.mock("@/components/Auth/CertificatesSection", () => ({
  default: () => <div data-testid="certs" />,
}));

vi.mock("./components/CourseList", () => ({
  default: () => <div data-testid="completed-courses" />,
}));

vi.mock("./notes/MyNotesList", () => ({
  default: () => <div data-testid="notes-list" />,
}));

vi.mock("@/lib/auth", () => ({
  getCurrentUser: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    lessonNote: {
      findMany: vi.fn(),
    },
  },
}));

vi.mock("./data", () => ({
  getMyLearning: vi.fn(),
}));

import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getMyLearning } from "./data";
import MyLearningCertificatesPage from "./certificates/page";
import MyLearningCompletedPage from "./completed/page";
import MyLearningNotesPage from "./notes/page";

const mockedGetCurrentUser = vi.mocked(getCurrentUser);
const mockedFindMany = vi.mocked(prisma.lessonNote.findMany);
const mockedGetMyLearning = vi.mocked(getMyLearning);

function expectAppPage(container: HTMLElement) {
  const mains = container.querySelectorAll("main");
  expect(mains).toHaveLength(1);
  expect(mains[0]).toHaveAttribute("data-app-page", "list");
  expect(within(mains[0] as HTMLElement).getByRole("heading", { level: 1 })).toBeInTheDocument();
  return mains[0] as HTMLElement;
}

describe("My Learning ModernAppPage sub-pages", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("certificates: dùng ModernAppPage list và hiển thị CertificatesSection", async () => {
    const jsx = await MyLearningCertificatesPage();
    const { container } = renderWithProviders(jsx, { locale: "vi" });
    const main = expectAppPage(container);
    expect(within(main).getByTestId("certs")).toBeInTheDocument();
  });

  it("completed: dùng ModernAppPage list và hiển thị danh sách khoá học đã xong", async () => {
    mockedGetMyLearning.mockResolvedValue({
      completedLessonIds: [],
      completedAt: [],
      certificateCount: 0,
      enrollments: [],
    });

    const jsx = await MyLearningCompletedPage();
    const { container } = renderWithProviders(jsx, { locale: "vi" });
    const main = expectAppPage(container);
    expect(within(main).getByTestId("completed-courses")).toBeInTheDocument();
  });

  it("notes: dùng ModernAppPage list và hiển thị danh sách ghi chú", async () => {
    mockedGetCurrentUser.mockResolvedValue({
      id: "u1",
      email: "student@example.com",
      role: "student",
      tier: "free",
      tierExpiresAt: null,
      themePreset: null,
      patternIntensity: null,
      roleChosenAt: new Date(),
    });
    mockedFindMany.mockResolvedValue([]);

    const jsx = await MyLearningNotesPage();
    const { container } = renderWithProviders(jsx, { locale: "vi" });
    const main = expectAppPage(container);
    expect(within(main).getByTestId("notes-list")).toBeInTheDocument();
  });
});
