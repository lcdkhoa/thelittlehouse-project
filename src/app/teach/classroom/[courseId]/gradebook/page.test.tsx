import { beforeEach, describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithProviders } from "../../../../../../test/render";
import { useOwnerFeature } from "@/contexts/OwnerEntitlementContext";

vi.mock("../access", () => ({ requireClassroomAccess: vi.fn() }));
vi.mock("@/lib/gradebook", () => ({ buildGradebook: vi.fn() }));
vi.mock("@/lib/course-access", () => ({ getCourseOwner: vi.fn() }));
vi.mock("@/lib/entitlements", () => ({ getCatalog: vi.fn() }));
vi.mock("@/i18n/server", () => ({ getT: vi.fn(async () => (k: string) => k) }));
// Stub the heavy client view: it only reports what the OWNER gate resolves to, and
// which class the export would use — the two things this page is responsible for.
vi.mock("@/app/teach/components/GradebookView", () => ({
  default: function GradebookViewStub(props: { paginationParams?: Record<string, string> }) {
    const ownerCanExport = useOwnerFeature("gradebook_export");
    return (
      <div>
        <span>owner-export:{String(ownerCanExport)}</span>
        <span>class:{props.paginationParams?.class ?? "none"}</span>
      </div>
    );
  },
}));

import ClassroomGradebookPage from "./page";
import { requireClassroomAccess } from "../access";
import { buildGradebook } from "@/lib/gradebook";
import { getCourseOwner } from "@/lib/course-access";
import { getCatalog } from "@/lib/entitlements";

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

function access(kind: "MANAGED" | "OPEN" | null) {
  vi.mocked(requireClassroomAccess).mockResolvedValue({
    user: { id: "u1", role: "teacher" },
    course: { id: "c1", title: "Course", slug: "course", ownerId: "u-owner" },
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

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getCatalog).mockResolvedValue({ catalog } as never);
  vi.mocked(buildGradebook).mockResolvedValue({
    items: [],
    students: [],
    totalStudents: 0,
  } as never);
});

describe("ClassroomGradebookPage — owner-tier snapshot (D-219/D-406)", () => {
  it("owner on Ultra ⇒ the view resolves gradebook_export as allowed", async () => {
    access("MANAGED");
    vi.mocked(getCourseOwner).mockResolvedValue({
      courseId: "c1",
      ownerId: "u-owner",
      ownerTier: "ultra",
    });
    await renderPage();
    expect(screen.getByText("owner-export:true")).toBeInTheDocument();
    expect(screen.getByText("class:cls-MANAGED")).toBeInTheDocument();
  });

  it("owner on Free ⇒ locked, whatever the viewer's own plan", async () => {
    access("MANAGED");
    vi.mocked(getCourseOwner).mockResolvedValue({
      courseId: "c1",
      ownerId: "u-owner",
      ownerTier: "free",
    });
    await renderPage();
    expect(screen.getByText("owner-export:false")).toBeInTheDocument();
  });

  it("owner row missing ⇒ fail-closed (free)", async () => {
    access("MANAGED");
    vi.mocked(getCourseOwner).mockResolvedValue(null);
    await renderPage();
    expect(screen.getByText("owner-export:false")).toBeInTheDocument();
  });

  it("no class at all ⇒ view gets no class (export button hidden there)", async () => {
    access(null);
    vi.mocked(getCourseOwner).mockResolvedValue({
      courseId: "c1",
      ownerId: "u-owner",
      ownerTier: "ultra",
    });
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
