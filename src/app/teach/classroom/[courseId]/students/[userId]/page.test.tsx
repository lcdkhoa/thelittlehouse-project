import { beforeEach, describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { renderWithProviders } from "../../../../../../../test/render";

vi.mock("next/navigation", () => ({
  notFound: vi.fn(() => {
    throw new Error("NEXT_NOT_FOUND");
  }),
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    refresh: vi.fn(),
    back: vi.fn(),
    prefetch: vi.fn(),
  }),
  usePathname: () => "/teach/classroom/c1/students/u1",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("../../access", () => ({ requireClassroomAccess: vi.fn() }));
vi.mock("@/lib/teacher-hub", () => ({ getStudentDetail: vi.fn() }));
vi.mock("@/i18n/server", () => ({ getT: vi.fn(async () => (k: string) => k) }));
vi.mock("@/components/ModernAlert", () => ({
  default: function ModernAlertStub({ children }: { children: ReactNode }) {
    return <div>{children}</div>;
  },
}));
vi.mock("../RemoveStudentButton", () => ({
  default: function RemoveStudentButtonStub() {
    return <button>remove</button>;
  },
}));
vi.mock("./StudentItemsTable", () => ({
  default: function StudentItemsTableStub() {
    return <div>items</div>;
  },
}));
vi.mock("./StudentJourney", () => ({
  default: function StudentJourneyStub() {
    return <div>journey</div>;
  },
}));
vi.mock("@/components/ModernStatStrip", () => ({
  default: function StatStripStub({ children }: { children: ReactNode }) {
    return <div>{children}</div>;
  },
  Stat: function StatStub() {
    return null;
  },
}));
vi.mock("@/components/icons", () => ({
  ChartBarIcon: () => null,
  ClipboardCheckIcon: () => null,
  ClockIcon: () => null,
  GradeIcon: () => null,
}));

import ClassroomStudentPage from "./page";
import { notFound } from "next/navigation";
import { requireClassroomAccess } from "../../access";
import { getStudentDetail } from "@/lib/teacher-hub";

function detail(leftCourse: boolean) {
  return {
    leftCourse,
    user: { id: "u1", name: "Alice", email: "a@b.com", image: null },
    enrolledAt: new Date("2024-01-02T00:00:00Z"),
    totalLessons: 2,
    completed: 1,
    avgPercent: 50,
    pendingForTeacher: 0,
    overdueMissing: 0,
    items: [],
    modules: [],
  };
}

async function renderPage(leftCourse: boolean) {
  vi.mocked(getStudentDetail).mockResolvedValue(detail(leftCourse) as never);
  const ui = await ClassroomStudentPage({
    params: Promise.resolve({ courseId: "c1", userId: "u1" }),
  });
  return renderWithProviders(ui);
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(requireClassroomAccess).mockResolvedValue({
    user: { id: "t1", role: "teacher" },
    course: { id: "c1", title: "Course" },
    classes: [],
    activeClass: null,
  } as never);
});

describe("ClassroomStudentPage — left course", () => {
  it("shows the left-course notice and no remove button", async () => {
    await renderPage(true);
    expect(screen.getByText("teach.hub.student.leftCourse")).toBeInTheDocument();
    expect(screen.queryByText("remove")).not.toBeInTheDocument();
  });

  it("keeps the remove button when the student is still enrolled", async () => {
    await renderPage(false);
    expect(screen.queryByText("teach.hub.student.leftCourse")).not.toBeInTheDocument();
    expect(screen.getByText("remove")).toBeInTheDocument();
  });

  it("calls notFound when the detail is missing", async () => {
    vi.mocked(getStudentDetail).mockResolvedValue(null as never);
    await expect(
      ClassroomStudentPage({ params: Promise.resolve({ courseId: "c1", userId: "u1" }) }),
    ).rejects.toThrow("NEXT_NOT_FOUND");
    expect(notFound).toHaveBeenCalled();
  });
});
