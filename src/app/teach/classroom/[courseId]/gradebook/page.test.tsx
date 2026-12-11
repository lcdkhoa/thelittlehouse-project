import { beforeEach, describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithProviders } from "../../../../../../test/render";
import { useOwnerFeature } from "@/contexts/OwnerEntitlementContext";

vi.mock("../access", () => ({ requireClassroomAccess: vi.fn() }));
vi.mock("@/lib/gradebook", () => ({
  buildGradebook: vi.fn(),
  getClassPendingGrading: vi.fn(),
}));
vi.mock("@/lib/course-progress", () => ({ getCourseProgress: vi.fn() }));
vi.mock("@/lib/course-access", () => ({ getCourseOwner: vi.fn() }));
vi.mock("@/lib/entitlements", () => ({ getCatalog: vi.fn() }));
vi.mock("@/lib/student-code-service", () => ({ getCodeMap: vi.fn() }));
vi.mock("@/lib/class-roster", () => ({ getClassMemberIds: vi.fn() }));
vi.mock("@/i18n/server", () => ({ getT: vi.fn(async () => (k: string) => k) }));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    module: { findMany: vi.fn(async () => []) },
  },
}));
// Stub the heavy client view: it only reports what the OWNER gate resolves to,
// which class the export would use, and the new progress/grade-target props.
vi.mock("@/app/teach/components/GradebookView", () => ({
  default: function GradebookViewStub(props: {
    paginationParams?: Record<string, string>;
    progress?: Record<string, number>;
    gradeTarget?: { count: number; href: string } | null;
    missingCodeCount?: number;
    createCodesHref?: string | null;
    modules?: { id: string; title: string }[];
  }) {
    const ownerCanExport = useOwnerFeature("gradebook_export");
    return (
      <div>
        <span>owner-export:{String(ownerCanExport)}</span>
        <span>class:{props.paginationParams?.class ?? "none"}</span>
        <span>progress:{JSON.stringify(props.progress)}</span>
        <span>grade-target:{JSON.stringify(props.gradeTarget)}</span>
        <span>missing-code-count:{props.missingCodeCount ?? 0}</span>
        <span>create-codes-href:{props.createCodesHref ?? "null"}</span>
        <span>modules:{JSON.stringify(props.modules ?? [])}</span>
      </div>
    );
  },
}));

import ClassroomGradebookPage from "./page";
import { prisma } from "@/lib/prisma";
import { requireClassroomAccess } from "../access";
import { buildGradebook, getClassPendingGrading } from "@/lib/gradebook";
import { getCourseProgress } from "@/lib/course-progress";
import { getCourseOwner } from "@/lib/course-access";
import { getCatalog } from "@/lib/entitlements";
import { getClassMemberIds } from "@/lib/class-roster";
import { getCodeMap } from "@/lib/student-code-service";

const catalog = {
  plans: [
    { key: "free", name: "Free", rank: 0 },
    { key: "premium", name: "Premium", rank: 1 },
    { key: "ultra", name: "Ultra", rank: 2 },
  ],
  features: [
    { key: "gradebook_export", name: "Export", valueType: "boolean", options: [], default: false },
  ],
  cells: { ultra: { gradebook_export: { enabled: true, value: null } } },
};

function access(
  kind: "MANAGED" | "OPEN" | null,
  overrides: { userId?: string; role?: string; ownerId?: string } = {},
) {
  vi.mocked(requireClassroomAccess).mockResolvedValue({
    user: { id: overrides.userId ?? "u1", role: overrides.role ?? "teacher" },
    course: {
      id: "c1",
      title: "Course",
      slug: "course",
      ownerId: overrides.ownerId ?? "u-owner",
    },
    classes: [],
    activeClass: kind ? { id: `cls-${kind}`, kind } : null,
  } as never);
}

async function renderPage() {
  const ui = await ClassroomGradebookPage({
    params: Promise.resolve({ courseId: "c1" }),
    searchParams: Promise.resolve({}),
  });
  return renderWithProviders(ui);
}

function owner(tier: "free" | "ultra" | null = "ultra") {
  if (tier === null) {
    vi.mocked(getCourseOwner).mockResolvedValue(null);
    return;
  }
  vi.mocked(getCourseOwner).mockResolvedValue({
    courseId: "c1",
    ownerId: "u-owner",
    ownerTier: tier,
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getCatalog).mockResolvedValue({ catalog } as never);
  vi.mocked(buildGradebook).mockResolvedValue({
    items: [],
    students: [],
    totalStudents: 0,
  } as never);
  vi.mocked(getCourseProgress).mockResolvedValue({
    totalLessons: 0,
    lessonIds: [],
    totalStudents: 0,
    byUser: new Map(),
    byModule: [],
  } as never);
  vi.mocked(getClassPendingGrading).mockResolvedValue({
    count: 0,
    firstLessonId: null,
  } as never);
  vi.mocked(getClassMemberIds).mockResolvedValue(["u1", "u2", "u3"]);
  vi.mocked(getCodeMap).mockResolvedValue(new Map([["u1", "HS001"]]));
});

describe("ClassroomGradebookPage — owner-tier snapshot (D-219/D-406)", () => {
  it("owner on Ultra ⇒ the view resolves gradebook_export as allowed", async () => {
    access("MANAGED");
    owner("ultra");
    await renderPage();
    expect(screen.getByText("owner-export:true")).toBeInTheDocument();
    expect(screen.getByText("class:cls-MANAGED")).toBeInTheDocument();
  });

  it("owner on Free ⇒ locked, whatever the viewer's own plan", async () => {
    access("MANAGED");
    owner("free");
    await renderPage();
    expect(screen.getByText("owner-export:false")).toBeInTheDocument();
  });

  it("owner on Free + admin viewer ⇒ allowed (D-487)", async () => {
    access("MANAGED", { role: "admin" });
    owner("free");
    await renderPage();
    expect(screen.getByText("owner-export:true")).toBeInTheDocument();
  });

  it("owner row missing ⇒ fail-closed (free)", async () => {
    access("MANAGED");
    owner(null);
    await renderPage();
    expect(screen.getByText("owner-export:false")).toBeInTheDocument();
  });

  it("no class at all ⇒ view gets no class (export button hidden there)", async () => {
    access(null);
    owner("ultra");
    await renderPage();
    expect(screen.getByText("class:none")).toBeInTheDocument();
  });

  it("OPEN class ⇒ empty state, no gradebook built (§13.8)", async () => {
    access("OPEN");
    await renderPage();
    expect(screen.getByText("teach.class.openNoGradebook")).toBeInTheDocument();
    expect(buildGradebook).not.toHaveBeenCalled();
    expect(screen.queryByText(/owner-export/)).not.toBeInTheDocument();
  });
});

describe("ClassroomGradebookPage — progress and pending grading (Task 2)", () => {
  it("maps progress to a percent and points the grade button at the first pending lesson", async () => {
    access("MANAGED");
    owner("ultra");
    vi.mocked(buildGradebook).mockResolvedValue({
      items: [],
      students: [
        {
          user: { id: "u1", name: "Alice", email: "a@b.com", image: null },
          cells: {},
        },
      ],
      totalStudents: 1,
    } as never);
    vi.mocked(getCourseProgress).mockResolvedValue({
      totalLessons: 4,
      lessonIds: ["l1", "l2", "l3", "l4"],
      totalStudents: 1,
      byUser: new Map([["u1", { completed: 3, lastLessonId: null }]]),
      byModule: [],
    } as never);
    vi.mocked(getClassPendingGrading).mockResolvedValue({
      count: 2,
      firstLessonId: "l7",
    } as never);

    await renderPage();

    expect(screen.getByText('progress:{"u1":75}')).toBeInTheDocument();
    expect(
      screen.getByText('grade-target:{"count":2,"href":"/teach/grading/l7"}'),
    ).toBeInTheDocument();
    expect(getCourseProgress).toHaveBeenCalledWith("c1", { classId: "cls-MANAGED" });
    expect(getClassPendingGrading).toHaveBeenCalledWith("c1", "cls-MANAGED");
  });

  it("no pending submissions ⇒ gradeTarget is null", async () => {
    access("MANAGED");
    owner("ultra");
    vi.mocked(getClassPendingGrading).mockResolvedValue({
      count: 0,
      firstLessonId: null,
    } as never);
    await renderPage();
    expect(screen.getByText("grade-target:null")).toBeInTheDocument();
  });

  it("passes a Date as now to buildGradebook", async () => {
    access("MANAGED");
    owner("ultra");
    await renderPage();
    const opts = vi.mocked(buildGradebook).mock.calls[0][1];
    expect(opts?.now).toBeInstanceOf(Date);
  });

  it("no class ⇒ progress and pending grading are not fetched, gradeTarget is null", async () => {
    access(null);
    owner("ultra");
    await renderPage();
    expect(getCourseProgress).not.toHaveBeenCalled();
    expect(getClassPendingGrading).not.toHaveBeenCalled();
    expect(screen.getByText("progress:{}")).toBeInTheDocument();
    expect(screen.getByText("grade-target:null")).toBeInTheDocument();
  });
});

describe("ClassroomGradebookPage — missing student codes (Task 8)", () => {
  it("counts class members without a code", async () => {
    access("MANAGED");
    owner("ultra");
    await renderPage();

    expect(getClassMemberIds).toHaveBeenCalledWith("cls-MANAGED");
    expect(getCodeMap).toHaveBeenCalledWith("cls-MANAGED", ["u1", "u2", "u3"]);
    expect(screen.getByText("missing-code-count:2")).toBeInTheDocument();
  });

  it("reads the roster once and hands the same ids to getCodeMap", async () => {
    access("MANAGED");
    owner("ultra");
    await renderPage();

    expect(getClassMemberIds).toHaveBeenCalledTimes(1);
    expect(getCodeMap).toHaveBeenCalledTimes(1);
    expect(getCodeMap).toHaveBeenCalledWith("cls-MANAGED", ["u1", "u2", "u3"]);
  });

  it("owner gets the create-codes link", async () => {
    access("MANAGED", { ownerId: "u1" });
    owner("ultra");
    await renderPage();

    expect(
      screen.getByText(
        "create-codes-href:/teach/classroom/c1/students?class=cls-MANAGED&codes=auto",
      ),
    ).toBeInTheDocument();
  });

  it("co-teacher gets no create-codes link", async () => {
    access("MANAGED", { ownerId: "u-owner" });
    owner("ultra");
    await renderPage();

    expect(screen.getByText("create-codes-href:null")).toBeInTheDocument();
  });

  it("admin gets the create-codes link", async () => {
    access("MANAGED", { role: "admin", ownerId: "u-owner" });
    owner("ultra");
    await renderPage();

    expect(
      screen.getByText(
        "create-codes-href:/teach/classroom/c1/students?class=cls-MANAGED&codes=auto",
      ),
    ).toBeInTheDocument();
  });

  it("no class ⇒ no member/code lookup and zero missing codes", async () => {
    access(null);
    owner("ultra");
    await renderPage();

    expect(getClassMemberIds).not.toHaveBeenCalled();
    expect(getCodeMap).not.toHaveBeenCalled();
    expect(screen.getByText("missing-code-count:0")).toBeInTheDocument();
  });

  it("nạp modules theo thứ tự sortOrder và truyền xuống GradebookView (D-473)", async () => {
    access("MANAGED");
    owner("ultra");
    vi.mocked(prisma.module.findMany).mockResolvedValue([
      { id: "m1", title: "Module 1" },
      { id: "m2", title: "Module 2" },
    ] as never);

    await renderPage();

    expect(prisma.module.findMany).toHaveBeenCalledWith({
      where: { courseId: "c1" },
      select: { id: true, title: true },
      orderBy: { sortOrder: "asc" },
    });
    expect(
      screen.getByText('modules:[{"id":"m1","title":"Module 1"},{"id":"m2","title":"Module 2"}]'),
    ).toBeInTheDocument();
  });
});
