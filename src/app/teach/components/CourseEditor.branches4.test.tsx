import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import type { ReactNode } from "react";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { GuardedLink, ShellLeaveGuardProvider } from "@/components/AppShell/leave-guard";
import { openCourseInfo, openSettingsMenu } from "./courseEditorTestUtils";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import { FEATURES } from "@/configs/features";
import type { SafeCourseDetail } from "@/utils/get-course";
import type { LessonReadiness } from "@/utils/get-course-readiness";
import CourseEditor from "./CourseEditor";

/**
 * Batch 4 — pushes CourseEditor.tsx branch coverage toward pragmatic 100%.
 * Covers: api()/run() error-message fallback, categoryGroups grouping,
 * every getChangedFields dirty flag, saveMeta body shaping (owner vs
 * co-teacher), createSeries edge cases, drag-reorder (persistReorder /
 * onDragEnd) via a captured-callback technique (dnd-kit's own drag mechanics
 * are not under test — CourseEditor's reorder business logic is), role
 * branches (owner / co-teacher / admin), visibility gating (owner vs
 * plan-limit-locked), module lock gating, classroom tabs, and
 * InvitesManager.
 */

vi.mock("nextjs-toploader/app", () => ({
  useRouter: () => routerMock,
}));
const routerMock = vi.hoisted(() => ({
  push: vi.fn(),
  replace: vi.fn(),
  refresh: vi.fn(),
  back: vi.fn(),
}));

vi.mock("pdfjs-dist", () => ({ getDocument: vi.fn(), GlobalWorkerOptions: {}, version: "test" }));

// ── Auth: role/ownership matrix (D-213) ─────────────────────────────────────
const authState = vi.hoisted(
  () =>
    ({ user: null as null | { id: string; role: "admin" | "teacher" | "student" } }) as {
      user: null | { id: string; role: "admin" | "teacher" | "student" };
    },
);
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({
    user: authState.user,
    isAuthenticated: !!authState.user,
    isLoading: false,
    signOut: vi.fn(),
  }),
}));

// ── Entitlements: per-key overrides so plan-gated branches can flip ─────────
const openUpgradeMock = vi.hoisted(() => vi.fn());
const entState = vi.hoisted(() => ({ moduleLockAllowed: true, privateLimit: 999 }));
vi.mock("@/contexts/EntitlementContext", () => ({
  useEntitlements: () => ({
    planKey: "free",
    isAdmin: false,
    has: () => true,
    valueOf: () => undefined,
    requiredPlanFor: () => null,
    openUpgrade: openUpgradeMock,
  }),
  useFeature: (key: string) =>
    key === FEATURES.MODULE_ACCESS_LOCK
      ? {
          allowed: entState.moduleLockAllowed,
          requiredPlan: entState.moduleLockAllowed ? null : "premium",
        }
      : { allowed: true, requiredPlan: null },
  useLimit: (key: string) => (key === FEATURES.MAX_PRIVATE_COURSES ? entState.privateLimit : 999),
  useFeatureValue: () => "",
  EntitlementProvider: ({ children }: { children: ReactNode }) => <>{children}</>,
}));
// canLock (module_access_lock) resolves on the course OWNER's tier via
// useOwnerFeature (D-203/BUG#5), not useFeature — mirror the same
// `entState.moduleLockAllowed` flag so this describe block's gating tests
// keep exercising the locked/unlocked branches the way they did before the
// switch.
vi.mock("@/contexts/OwnerEntitlementContext", () => ({
  useOwnerFeature: (key: string) =>
    key === FEATURES.MODULE_ACCESS_LOCK ? entState.moduleLockAllowed : true,
}));

// ── Classroom / cert / proctor / backup drawers are separate files with
// their own tests; stub them here so CourseEditor's own tab/section-render
// branches can be exercised without satisfying their internal fetch
// contracts. CoTeachersManager's props are captured so tests can assert the
// exact `isOwner` value CourseEditor computed and passed down.
const coTeachersProps = vi.hoisted(
  () => ({ current: null }) as { current: null | { isOwner: boolean } },
);
vi.mock("./classroom/CoTeachersManager", () => ({
  default: (props: { isOwner: boolean }) => {
    coTeachersProps.current = props;
    return <div data-testid="co-teachers-stub" />;
  },
}));
vi.mock("./classroom/AnnouncementsManager", () => ({
  default: () => <div data-testid="announcements-stub" />,
}));
vi.mock("./classroom/LiveSessionsPanel", () => ({
  default: () => <div data-testid="live-sessions-stub" />,
}));
vi.mock("./CertificateSettings", () => ({ default: () => <div data-testid="cert-stub" /> }));
vi.mock("./ProctorSettings", () => ({ default: () => <div data-testid="proctor-stub" /> }));
vi.mock("./CourseBackupSettings", () => ({ default: () => <div data-testid="backup-stub" /> }));

// ── dnd-kit: bypass real pointer/keyboard drag mechanics entirely. We are
// testing CourseEditor's OWN reorder logic (persistReorder / onDragEnd), not
// dnd-kit's internals — a captured `onDragEnd` callback per DndContext `id`
// lets tests invoke it directly with contrived {active, over} pairs.
// `useSortable` is stubbed to a static object (with a configurable
// `isDragging` for the presentational drag-state branches).
const dragEndRegistry = vi.hoisted(
  () =>
    ({}) as Record<string, (e: { active: { id: string }; over: { id: string } | null }) => void>,
);
const sortableMock = vi.hoisted(() => ({ isDragging: false }));
vi.mock("@dnd-kit/core", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@dnd-kit/core")>();
  return {
    ...actual,
    DndContext: (props: {
      id: string;
      onDragEnd: (e: { active: { id: string }; over: { id: string } | null }) => void;
      children: ReactNode;
    }) => {
      dragEndRegistry[props.id] = props.onDragEnd;
      return props.children;
    },
  };
});
vi.mock("@dnd-kit/sortable", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@dnd-kit/sortable")>();
  return {
    ...actual,
    SortableContext: (props: { children: ReactNode }) => props.children,
    useSortable: () => ({
      attributes: {},
      listeners: {},
      setNodeRef: () => {},
      transform: null,
      transition: undefined,
      isDragging: sortableMock.isDragging,
    }),
  };
});

const withSnackbar = (node: ReactNode) => <SnackbarProvider>{node}</SnackbarProvider>;

function courseFixture(overrides: Record<string, unknown> = {}): SafeCourseDetail {
  return {
    id: "c1",
    title: "Đại số 10",
    slug: "dai-so-10",
    excerpt: "",
    description: null,
    coverImage: null,
    coverPosition: null,
    categoryId: null,
    level: "MOI_CAP",
    tags: [],
    visibility: "DRAFT",
    ownerId: null,
    accentKey: null,
    outcomes: [],
    seriesId: null,
    seriesOrder: 0,
    modules: [],
    ...overrides,
  } as unknown as SafeCourseDetail;
}

function moduleObj(overrides: Record<string, unknown> = {}) {
  return {
    id: "m1",
    title: "Chương 1",
    summary: "",
    sortOrder: 0,
    locked: false,
    lockReasons: [],
    hasPassword: false,
    availableFrom: null,
    availableUntil: null,
    sections: [],
    lessons: [
      {
        id: "l1",
        title: "Bài 1",
        type: "READING",
        sortOrder: 0,
        estimatedMinutes: 0,
        sectionId: null,
        videoUrl: null,
      },
    ],
    ...overrides,
  };
}

function renderEditor(course: SafeCourseDetail, readiness: LessonReadiness | null = null) {
  return renderWithProviders(
    withSnackbar(<CourseEditor course={course} readiness={readiness} categories={[]} />),
    { locale: "en" },
  );
}

function okFetch(data: unknown = []) {
  const fetchMock = vi.fn(async () => ({ ok: true, json: async () => ({ success: true, data }) }));
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

/** Find the delete icon-button next to a piece of text (no accessible name). */
function iconButtonNear(text: string): HTMLButtonElement {
  const el = screen.getByText(text);
  const row = el.closest(".MuiStack-root") as HTMLElement;
  const btn = row.querySelector("button");
  if (!btn) throw new Error(`no icon button near "${text}"`);
  return btn as HTMLButtonElement;
}

beforeEach(() => {
  routerMock.push.mockClear();
  routerMock.replace.mockClear();
  routerMock.refresh.mockClear();
  routerMock.back.mockClear();
  authState.user = null;
  entState.moduleLockAllowed = true;
  entState.privateLimit = 999;
  sortableMock.isDragging = false;
  openUpgradeMock.mockClear();
  coTeachersProps.current = null;
  for (const k of Object.keys(dragEndRegistry)) delete dragEndRegistry[k];
});
afterEach(() => {
  vi.unstubAllGlobals();
});

// ── api()/run() error-message fallback ──────────────────────────────────────
describe("CourseEditor — error message fallback", () => {
  it("falls back to the generic request-failed message when the API omits `error`", async () => {
    const fetchMock = vi.fn(async () => ({ ok: false, json: async () => ({ success: false }) }));
    vi.stubGlobal("fetch", fetchMock);
    const user = userEvent.setup();
    renderEditor(courseFixture({ visibility: "DRAFT", ownerId: null }));
    await user.click(screen.getByRole("button", { name: "Publish course" }));
    expect(await screen.findByText("Request failed.")).toBeInTheDocument();
  });
});

// ── categoryGroups grouping ──────────────────────────────────────────────────
describe("CourseEditor — category grouping", () => {
  it("groups categories by their `group` key and renders group headers", async () => {
    const categories = [
      { id: "c1", slug: "a", name: "Algebra", group: "math", groupName: "Math" },
      { id: "c2", slug: "b", name: "Biology", group: "sci", groupName: "Science" },
      { id: "c3", slug: "c", name: "Chemistry", group: "sci", groupName: "Science" },
    ];
    renderWithProviders(
      withSnackbar(
        <CourseEditor
          course={courseFixture({ ownerId: null })}
          readiness={null}
          categories={categories}
        />,
      ),
      { locale: "en" },
    );
    openCourseInfo();
    const combo = (await screen.findAllByRole("combobox"))[0];
    fireEvent.mouseDown(combo);
    expect(await screen.findByText("Math")).toBeInTheDocument();
    expect(screen.getByText("Science")).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "Biology" })).toBeInTheDocument();
  });
});

// ── getChangedFields dirty detection ─────────────────────────────────────────
describe("CourseEditor — dirty-field detection & save body", () => {
  it("detects a slug change and PATCHes it", async () => {
    const fetchMock = okFetch([]);
    renderEditor(courseFixture({ ownerId: null, slug: "old-slug" }));
    openCourseInfo();
    fireEvent.change(screen.getByDisplayValue("old-slug"), { target: { value: "new-slug" } });
    const save = screen.getByRole("button", { name: "Save details" });
    expect(save).toBeEnabled();
    fireEvent.click(save);
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/courses/c1",
        expect.objectContaining({ method: "PATCH" }),
      ),
    );
    const call = fetchMock.mock.calls.find((c) => c[0] === "/api/courses/c1")!;
    expect(JSON.parse((call[1] as RequestInit).body as string).slug).toBe("new-slug");
  });

  it("detects a category change", async () => {
    const categories = [
      { id: "cat1", slug: "a", name: "Algebra", group: "math", groupName: "Math" },
    ];
    okFetch([]);
    renderWithProviders(
      withSnackbar(
        <CourseEditor
          course={courseFixture({ ownerId: null })}
          readiness={null}
          categories={categories}
        />,
      ),
      { locale: "en" },
    );
    openCourseInfo();
    const combo = (await screen.findAllByRole("combobox"))[0];
    fireEvent.mouseDown(combo);
    fireEvent.click(await screen.findByRole("option", { name: "Algebra" }));
    expect(screen.getByRole("button", { name: "Save details" })).toBeEnabled();
  });

  it("detects a level change", async () => {
    okFetch([]);
    renderEditor(courseFixture({ ownerId: null, level: "TIEU_HOC" }));
    openCourseInfo();
    const combos = await screen.findAllByRole("combobox");
    fireEvent.mouseDown(combos[1]);
    fireEvent.click(await screen.findByRole("option", { name: "Upper secondary" }));
    expect(screen.getByRole("button", { name: "Save details" })).toBeEnabled();
  });

  it("detects a tags change", async () => {
    okFetch([]);
    renderEditor(courseFixture({ ownerId: null, tags: ["algebra"] }));
    openCourseInfo();
    fireEvent.change(screen.getByDisplayValue("algebra"), {
      target: { value: "algebra, geometry" },
    });
    expect(screen.getByRole("button", { name: "Save details" })).toBeEnabled();
  });

  it("detects an accent change and PATCHes accentKey", async () => {
    const fetchMock = okFetch([]);
    renderEditor(courseFixture({ ownerId: null, accentKey: null }));
    openCourseInfo();
    fireEvent.click(await screen.findByRole("button", { name: "Vermillion" }));
    const save = screen.getByRole("button", { name: "Save details" });
    expect(save).toBeEnabled();
    fireEvent.click(save);
    await waitFor(() =>
      expect(fetchMock.mock.calls.some((c) => c[0] === "/api/courses/c1")).toBe(true),
    );
    const call = fetchMock.mock.calls.find((c) => c[0] === "/api/courses/c1")!;
    expect(JSON.parse((call[1] as RequestInit).body as string).accentKey).toBe("son");
  });

  it("detects editing the text of one outcome among several, leaving the others untouched", async () => {
    okFetch([]);
    renderEditor(
      courseFixture({ ownerId: null, outcomes: ["Understand basics", "Solve equations"] }),
    );
    openCourseInfo();
    const input = await screen.findByDisplayValue("Understand basics");
    fireEvent.change(input, { target: { value: "Understand vectors" } });
    expect(screen.getByRole("button", { name: "Save details" })).toBeEnabled();
    expect(screen.getByDisplayValue("Understand vectors")).toBeInTheDocument();
    // The untouched second outcome (j !== i in the map) is unchanged.
    expect(screen.getByDisplayValue("Solve equations")).toBeInTheDocument();
  });

  it("falls back outcomes/seriesOrder to their defaults when the course fields are undefined", async () => {
    const fetchMock = okFetch([]);
    // seriesId truthy so the Order field (whose dirty-sx reads
    // `course.seriesOrder ?? 0`) actually renders.
    renderEditor(
      courseFixture({ ownerId: null, outcomes: undefined, seriesId: "s1", seriesOrder: undefined }),
    );
    openCourseInfo();
    // Renders with no outcome rows and doesn't crash — the `?? []` / `?? 0`
    // fallbacks kicked in for the initial meta state and the dirty checks.
    expect(await screen.findByLabelText("Order")).toHaveValue(0);
    expect(screen.getByRole("button", { name: "Save details" })).toBeDisabled();
    fireEvent.change(screen.getByDisplayValue("Đại số 10"), { target: { value: "Đại số 11" } });
    fireEvent.click(screen.getByRole("button", { name: "Save details" }));
    await waitFor(() =>
      expect(fetchMock.mock.calls.some((c) => c[0] === "/api/courses/c1")).toBe(true),
    );
    const call = fetchMock.mock.calls.find((c) => c[0] === "/api/courses/c1")!;
    const body = JSON.parse((call[1] as RequestInit).body as string);
    expect(body.outcomes).toEqual([]);
  });

  it("PATCHes the current coverPosition when a cover image is present", async () => {
    const fetchMock = okFetch([]);
    renderEditor(
      courseFixture({
        ownerId: null,
        title: "Đại số 10",
        coverImage: "https://example.com/cover.jpg",
        coverPosition: "10% 20%",
      }),
    );
    openCourseInfo();
    fireEvent.change(screen.getByDisplayValue("Đại số 10"), { target: { value: "Đại số 11" } });
    fireEvent.click(screen.getByRole("button", { name: "Save details" }));
    await waitFor(() =>
      expect(fetchMock.mock.calls.some((c) => c[0] === "/api/courses/c1")).toBe(true),
    );
    const call = fetchMock.mock.calls.find((c) => c[0] === "/api/courses/c1")!;
    const body = JSON.parse((call[1] as RequestInit).body as string);
    expect(body.coverPosition).toBe("10% 20%");
  });

  it("detects seriesId and seriesOrder changes (owner-only section)", async () => {
    const fetchMock = vi.fn(async (url: string) => ({
      ok: true,
      json: async () =>
        url === "/api/series"
          ? {
              success: true,
              data: [
                { id: "s1", title: "Series A" },
                { id: "s2", title: "Series B", _count: { courses: 3 } },
              ],
            }
          : { success: true, data: {} },
    }));
    vi.stubGlobal("fetch", fetchMock);
    renderEditor(courseFixture({ ownerId: null }));
    openCourseInfo();
    const combos = await screen.findAllByRole("combobox");
    const seriesCombo = combos[combos.length - 1];
    fireEvent.mouseDown(seriesCombo);
    expect(await screen.findByText("Series B (3)")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("option", { name: "Series A" }));
    expect(screen.getByRole("button", { name: "Save details" })).toBeEnabled();

    const orderInput = screen.getByLabelText("Order");
    fireEvent.change(orderInput, { target: { value: "3" } });
    const save = screen.getByRole("button", { name: "Save details" });
    fireEvent.click(save);
    await waitFor(() =>
      expect(fetchMock.mock.calls.some((c) => c[0] === "/api/courses/c1")).toBe(true),
    );
    const call = fetchMock.mock.calls.find((c) => c[0] === "/api/courses/c1")!;
    const body = JSON.parse((call[1] as RequestInit).body as string);
    expect(body.seriesId).toBe("s1");
    expect(body.seriesOrder).toBe(3);
  });

  it("resyncs meta from a fresh course prop after a save round-trip, clearing false-positive dirty (BUG #6)", async () => {
    const fetchMock = okFetch();
    const { rerender } = renderEditor(courseFixture({ ownerId: null, tags: ["a", "b"] }));
    openCourseInfo();

    // Type an un-normalized tags string (extra space + trailing comma).
    fireEvent.change(screen.getByDisplayValue("a, b"), { target: { value: "a,  b," } });
    const save = screen.getByRole("button", { name: "Save details" });
    expect(save).toBeEnabled();
    fireEvent.click(save);
    await waitFor(() =>
      expect(fetchMock.mock.calls.some((c) => c[0] === "/api/courses/c1")).toBe(true),
    );

    // Simulate router.refresh() handing back a fresh `course` prop (the
    // server-normalized value) — without the BUG #6 fix, `meta.tags` never
    // resyncs to it and "Save details" stays dirty/enabled forever.
    rerender(
      withSnackbar(
        <CourseEditor
          course={courseFixture({ ownerId: null, tags: ["a", "b"] })}
          readiness={null}
          categories={[]}
        />,
      ),
    );
    expect(screen.getByRole("button", { name: "Save details" })).toBeDisabled();
  });

  it("falls back seriesOrder to 0 when the typed value doesn't parse", async () => {
    okFetch([{ id: "s1", title: "Series A" }]);
    renderEditor(courseFixture({ ownerId: null, seriesId: "s1", seriesOrder: 5 }));
    openCourseInfo();
    const orderInput = await screen.findByLabelText("Order");
    fireEvent.change(orderInput, { target: { value: "not-a-number" } });
    expect(orderInput).toHaveValue(0);
  });

  it("omits seriesId/seriesOrder from the PATCH body for a non-owner (co-teacher) save", async () => {
    const fetchMock = okFetch([]);
    renderEditor(courseFixture({ ownerId: "the-owner", title: "Đại số 10" }));
    openCourseInfo();
    const titleInput = screen.getByDisplayValue("Đại số 10");
    fireEvent.change(titleInput, { target: { value: "Đại số 11" } });
    fireEvent.click(screen.getByRole("button", { name: "Save details" }));
    await waitFor(() =>
      expect(fetchMock.mock.calls.some((c) => c[0] === "/api/courses/c1")).toBe(true),
    );
    const call = fetchMock.mock.calls.find((c) => c[0] === "/api/courses/c1")!;
    const body = JSON.parse((call[1] as RequestInit).body as string);
    expect(body).not.toHaveProperty("seriesId");
    expect(body).not.toHaveProperty("seriesOrder");
    // Non-owners don't even see the Series section in the drawer.
    expect(screen.queryByText("Series")).not.toBeInTheDocument();
  });

  it("clears coverPosition to null when coverImage is removed", async () => {
    const fetchMock = okFetch([]);
    renderEditor(
      courseFixture({
        ownerId: null,
        coverImage: "https://example.com/cover.jpg",
        coverPosition: "",
      }),
    );
    openCourseInfo();
    fireEvent.click(await screen.findByRole("button", { name: "Delete" }));
    const save = screen.getByRole("button", { name: "Save details" });
    expect(save).toBeEnabled();
    fireEvent.click(save);
    await waitFor(() =>
      expect(fetchMock.mock.calls.some((c) => c[0] === "/api/courses/c1")).toBe(true),
    );
    const call = fetchMock.mock.calls.find((c) => c[0] === "/api/courses/c1")!;
    const body = JSON.parse((call[1] as RequestInit).body as string);
    expect(body.coverImage).toBeNull();
    expect(body.coverPosition).toBeNull();
  });
});

// ── createSeries ─────────────────────────────────────────────────────────────
describe("CourseEditor — create series", () => {
  it("creates a series without an excerpt and prepends it even if the list never loaded", async () => {
    // GET /api/series never resolves (simulates a slow/incomplete initial
    // fetch) — createSeries's `setSeriesOptions((prev) => [...(prev ?? []), created])`
    // must fall back to `[]` since `prev` is still `null`.
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      const method = init?.method ?? "GET";
      if (url === "/api/series" && method === "GET") {
        return new Promise(() => {}); // never resolves
      }
      if (url === "/api/series" && method === "POST") {
        return {
          ok: true,
          json: async () => ({ success: true, data: { id: "s-new", title: "New Series" } }),
        };
      }
      return { ok: true, json: async () => ({ success: true, data: {} }) };
    });
    vi.stubGlobal("fetch", fetchMock);
    renderEditor(courseFixture({ ownerId: null }));
    openCourseInfo();
    fireEvent.click(await screen.findByRole("button", { name: "Create new series" }));
    await screen.findByRole("heading", { name: "Create a new series" });
    // `required` adds a literal " *" to the label text — match loosely.
    fireEvent.change(screen.getByLabelText(/Series name/), { target: { value: "New Series" } });
    fireEvent.click(screen.getByRole("button", { name: "Create", exact: true }));
    await waitFor(() =>
      expect(
        fetchMock.mock.calls.some(
          (c) => c[0] === "/api/series" && (c[1] as RequestInit)?.method === "POST",
        ),
      ).toBe(true),
    );
    const call = fetchMock.mock.calls.find(
      (c) => c[0] === "/api/series" && (c[1] as RequestInit)?.method === "POST",
    )!;
    expect(JSON.parse((call[1] as RequestInit).body as string).excerpt).toBeUndefined();
  });
});

// ── Role matrix: owner / co-teacher / admin (D-213) ─────────────────────────
describe("CourseEditor — role matrix (owner / co-teacher / admin)", () => {
  it("admin bypasses ownership: sees owner-only actions even on someone else's course", async () => {
    authState.user = { id: "admin-1", role: "admin" };
    renderEditor(courseFixture({ ownerId: "other-teacher", visibility: "DRAFT" }));
    expect(screen.getByRole("button", { name: "Publish course" })).toBeInTheDocument();
    // D-330: cert/proctor/backup moved off the flat bar into the "Manage course" menu.
    openSettingsMenu();
    expect(await screen.findByText("Completion certificate")).toBeInTheDocument();
    expect(screen.getByText("Quiz proctoring")).toBeInTheDocument();
    expect(screen.getByText("Backup & Restore")).toBeInTheDocument();
  });

  it("the true owner (matching user id) sees owner-only actions", async () => {
    authState.user = { id: "u1", role: "teacher" };
    renderEditor(courseFixture({ ownerId: "u1", visibility: "DRAFT" }));
    expect(screen.getByRole("button", { name: "Publish course" })).toBeInTheDocument();
    openSettingsMenu();
    expect(await screen.findByText("Completion certificate")).toBeInTheDocument();
  });

  it("a co-teacher (different id, not the owner) does not see owner-only actions and CoTeachersManager gets isOwner=false", async () => {
    authState.user = { id: "co-1", role: "teacher" };
    renderEditor(courseFixture({ ownerId: "the-owner", visibility: "DRAFT" }));
    expect(screen.queryByRole("button", { name: "Publish course" })).not.toBeInTheDocument();
    openSettingsMenu();
    expect(await screen.findByText("Announcements & co-teachers")).toBeInTheDocument();
    expect(screen.queryByText("Completion certificate")).not.toBeInTheDocument();
    expect(screen.queryByText("Quiz proctoring")).not.toBeInTheDocument();
    expect(screen.queryByText("Backup & Restore")).not.toBeInTheDocument();

    fireEvent.click(screen.getByText("Announcements & co-teachers"));
    const dialog = (
      await screen.findByRole("heading", { name: "Announcements & co-teachers" })
    ).closest("[role='dialog']") as HTMLElement;
    fireEvent.click(within(dialog).getByRole("button", { name: "Co-teachers" }));
    expect(coTeachersProps.current).toEqual({ courseId: "c1", isOwner: false });
  });
});

// ── Classroom tabs ───────────────────────────────────────────────────────────
describe("CourseEditor — classroom tabs", () => {
  it("switches between announcements / co-teachers / live-sessions tabs", async () => {
    renderEditor(courseFixture({ ownerId: null }));
    // D-330: "Announcements & co-teachers" is a tile inside the "Manage course"
    // popover now, not a flat toolbar button.
    openSettingsMenu();
    fireEvent.click(await screen.findByText("Announcements & co-teachers"));
    const dialog = (
      await screen.findByRole("heading", { name: "Announcements & co-teachers" })
    ).closest("[role='dialog']") as HTMLElement;
    expect(within(dialog).getByTestId("announcements-stub")).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: "Co-teachers" }));
    expect(within(dialog).getByTestId("co-teachers-stub")).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: "Live sessions" }));
    expect(within(dialog).getByTestId("live-sessions-stub")).toBeInTheDocument();
  });
});

// ── Summary stats / readiness / visibility tone ─────────────────────────────
describe("CourseEditor — summary stats & readiness edge cases", () => {
  it("shows a duration stat + formatted lesson-minutes label when a lesson has estimated minutes", () => {
    const course = courseFixture({
      modules: [
        moduleObj({
          lessons: [
            {
              id: "l1",
              title: "Bài 1",
              type: "READING",
              sortOrder: 0,
              estimatedMinutes: 15,
              sectionId: null,
              videoUrl: null,
            },
          ],
        }),
      ],
    });
    renderEditor(course, { l1: true });
    expect(within(screen.getByTestId("page-header-meta")).getByText(/min/i)).toBeInTheDocument();
    expect(screen.getByText(/Reading · 15 min/)).toBeInTheDocument();
  });

  it("treats a missing estimatedMinutes as 0 and hides the duration stat", () => {
    const course = courseFixture({
      modules: [
        moduleObj({
          lessons: [
            {
              id: "l1",
              title: "Bài 1",
              type: "READING",
              sortOrder: 0,
              sectionId: null,
              videoUrl: null,
            },
          ],
        }),
      ],
    });
    renderEditor(course, { l1: true });
    expect(
      within(screen.getByTestId("page-header-meta")).queryByText(/min/i),
    ).not.toBeInTheDocument();
  });

  it("treats readiness=null as incomplete=false for every lesson (no readiness meter, no warning chip)", () => {
    renderEditor(courseFixture({ modules: [moduleObj()] }));
    expect(screen.queryByText("Completeness")).not.toBeInTheDocument();
    expect(screen.queryByText("No content yet")).not.toBeInTheDocument();
  });

  it("renders the info-tone chip for a PRIVATE course", () => {
    renderEditor(courseFixture({ visibility: "PRIVATE", ownerId: null }));
    expect(screen.getByText("Private")).toBeInTheDocument();
  });

  it("renders the sections-count subline and the schedule chip for a locked, sectioned module", () => {
    const course = courseFixture({
      modules: [
        moduleObj({
          availableFrom: "2026-01-01T00:00:00.000Z",
          sections: [{ id: "s1", title: "Phần A", sortOrder: 0 }],
        }),
      ],
    });
    renderEditor(course, { l1: true });
    expect(screen.getByText(/1 sections/)).toBeInTheDocument();
    expect(screen.getByText("Schedule")).toBeInTheDocument();
  });
});

// ── Breadcrumb dirty-leave guard ─────────────────────────────────────────────
describe("CourseEditor — breadcrumb leave guard", () => {
  function myCoursesCrumb() {
    return screen.getByRole("link", { name: "Courses" });
  }

  it("navigates straight to /teach/courses when there are no unsaved changes", async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <SnackbarProvider>
        <ShellLeaveGuardProvider>
          <GuardedLink href="/teach/courses">Courses</GuardedLink>
          <CourseEditor
            course={courseFixture({ ownerId: null })}
            readiness={null}
            categories={[]}
          />
        </ShellLeaveGuardProvider>
      </SnackbarProvider>,
      { locale: "en" },
    );
    // React attaches its click handler at the root container, so a listener on
    // `document` runs *after* the leave-guard handler has had its say — it can
    // observe whether the click was `preventDefault()`ed (blocked) or allowed
    // through to the Link's navigation.
    let prevented: boolean | null = null;
    const onClick = (e: MouseEvent) => {
      prevented = e.defaultPrevented;
    };
    document.addEventListener("click", onClick);
    await user.click(myCoursesCrumb());
    document.removeEventListener("click", onClick);
    expect(prevented).toBe(false); // click NOT blocked ⇒ Link navigates as usual
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("opens a confirm-leave dialog and shows the dirty badge when changes are unsaved", async () => {
    okFetch([]);
    const user = userEvent.setup();
    renderWithProviders(
      <SnackbarProvider>
        <ShellLeaveGuardProvider>
          <GuardedLink href="/teach/courses">Courses</GuardedLink>
          <CourseEditor
            course={courseFixture({ ownerId: null, title: "Đại số 10" })}
            readiness={null}
            categories={[]}
          />
        </ShellLeaveGuardProvider>
      </SnackbarProvider>,
      { locale: "en" },
    );
    openCourseInfo();
    const drawer = await screen.findByRole("dialog");
    const titleField = within(drawer).getByDisplayValue("Đại số 10");
    await user.clear(titleField);
    await user.type(titleField, "Đại số 11");
    const closeBtn = within(drawer).getAllByRole("button", { name: "Close" }).at(-1)!;
    await waitFor(() => expect(closeBtn).toBeEnabled());
    await user.click(closeBtn);
    await waitFor(
      () =>
        expect(screen.queryByRole("heading", { name: "Course settings" })).not.toBeInTheDocument(),
      { timeout: 5000 },
    );
    await user.click(myCoursesCrumb());
    expect(await screen.findByText("Unsaved changes")).toBeInTheDocument();
    expect(routerMock.push).not.toHaveBeenCalledWith("/teach/courses");
    // Dismiss the confirm dialog (background is aria-hidden while the modal is
    // open) so the badge on the Settings action — now visible since
    // hasAttemptedLeave flipped true — can be queried.
    await user.click(screen.getByRole("button", { name: "Stay" }));
    await waitFor(() => expect(screen.queryByText("Unsaved changes")).not.toBeInTheDocument());
    // Its accessible name becomes "Settings1" once the badge text is appended.
    expect(
      within(screen.getByRole("button", { name: /^settings/i })).getByText("1"),
    ).toBeInTheDocument();

    await user.click(myCoursesCrumb());
    await user.click(await screen.findByRole("button", { name: "Leave" }));
    expect(routerMock.push).toHaveBeenCalledWith("/teach/courses");
  });
});

// ── VisibilitySelector: owner vs non-owner vs plan-limit-locked ─────────────
describe("CourseEditor — visibility selector gating", () => {
  it("disables all visibility cards for a non-owner (keyboard + click are no-ops)", () => {
    authState.user = { id: "co-1", role: "teacher" };
    renderEditor(courseFixture({ ownerId: "the-owner", visibility: "DRAFT" }));
    openCourseInfo();
    const priv = screen.getByRole("radio", { name: /private/i });
    expect(priv).toHaveAttribute("tabIndex", "-1");
    fireEvent.click(priv);
    fireEvent.keyDown(priv, { key: "Enter" });
    expect(priv).toHaveAttribute("aria-checked", "false");
    expect(screen.getByRole("button", { name: "Save details" })).toBeDisabled();
  });

  it("opens the upgrade prompt instead of switching when Private is plan-limit-locked", () => {
    entState.privateLimit = 0;
    renderEditor(courseFixture({ ownerId: null, visibility: "DRAFT" }));
    openCourseInfo();
    const priv = screen.getByRole("radio", { name: /private/i });
    fireEvent.click(priv);
    expect(openUpgradeMock).toHaveBeenCalledWith(FEATURES.MAX_PRIVATE_COURSES);
    expect(priv).toHaveAttribute("aria-checked", "false");
    expect(screen.getByRole("button", { name: "Save details" })).toBeDisabled();
  });

  it("selects a visibility option via keyboard (Enter and Space) when unlocked", () => {
    renderEditor(courseFixture({ ownerId: null, visibility: "DRAFT" }));
    openCourseInfo();
    const pub = screen.getByRole("radio", { name: /public/i });
    fireEvent.keyDown(pub, { key: "x" }); // neither Enter nor Space: no-op
    expect(pub).toHaveAttribute("aria-checked", "false");
    fireEvent.keyDown(pub, { key: " " });
    expect(pub).toHaveAttribute("aria-checked", "true");
  });
});

// ── Module lock (module_access_lock) gating + password/date branches ───────
describe("CourseEditor — module access-lock gating", () => {
  it("disables the lock inputs and opens the upgrade prompt when module_access_lock isn't allowed", async () => {
    entState.moduleLockAllowed = false;
    renderEditor(courseFixture({ modules: [moduleObj()] }), { l1: true });
    fireEvent.click(screen.getByRole("button", { name: "Edit module" }));
    await screen.findByRole("heading", { name: "Edit module" });
    expect(screen.getByLabelText("Password")).toBeDisabled();
    fireEvent.click(
      screen.getByText(
        "Upgrade to lock a module, sub-module or lesson with a password or schedule",
      ),
    );
    expect(openUpgradeMock).toHaveBeenCalledWith(FEATURES.MODULE_ACCESS_LOCK);
  });

  it("clears the password, prefills existing schedule dates, and shows the hasPassword labels", async () => {
    const fetchMock = okFetch();
    renderEditor(
      courseFixture({
        modules: [
          moduleObj({
            hasPassword: true,
            availableFrom: "2026-01-01T00:00:00.000Z",
            availableUntil: "2026-02-01T00:00:00.000Z",
          }),
        ],
      }),
      { l1: true },
    );
    fireEvent.click(screen.getByRole("button", { name: "Edit module" }));
    await screen.findByRole("heading", { name: "Edit module" });
    expect(screen.getByLabelText("Set new password")).toBeInTheDocument();
    expect(screen.getByText("Leave blank to keep the current password.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("switch", { name: "Remove password" }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/modules/m1",
        expect.objectContaining({ method: "PATCH" }),
      ),
    );
    const call = fetchMock.mock.calls.find((c) => c[0] === "/api/modules/m1")!;
    const body = JSON.parse((call[1] as RequestInit).body as string);
    expect(body.password).toBeNull();
    expect(body.availableFrom).toBe(new Date("2026-01-01T00:00:00.000Z").toISOString());
    expect(body.availableUntil).toBe(new Date("2026-02-01T00:00:00.000Z").toISOString());
  });

  // NOTE (honest residual): a real open→pick-day→Done→reopen→Clear→Done
  // round-trip against ModernDateTimePicker (to cover the `(v as Date|null)
  // ?? null` fallback in ModuleDialog's onChange, CourseEditor.tsx:2594/2602)
  // passes reliably WITHOUT coverage instrumentation, but reproducibly times
  // out (20s) under `--coverage` (confirmed both combined and split into two
  // single-field tests, isolated with -t). This is v8-coverage-instrumentation
  // overhead interacting with ModernDateTimePicker's real timers/effects, not
  // a CourseEditor.tsx bug — out of scope to chase inside another component.
  // Left uncovered rather than shipping a test that hangs CI under coverage.

  it("keeps the clear-password switch and schedule pickers enabled for a downgraded owner (BUG #1)", async () => {
    entState.moduleLockAllowed = false;
    renderEditor(
      courseFixture({
        modules: [
          moduleObj({
            hasPassword: true,
            availableFrom: "2026-01-01T00:00:00.000Z",
            availableUntil: "2026-02-01T00:00:00.000Z",
          }),
        ],
      }),
      { l1: true },
    );
    fireEvent.click(screen.getByRole("button", { name: "Edit module" }));
    await screen.findByRole("heading", { name: "Edit module" });

    // Setting a brand-new password still requires the feature...
    expect(screen.getByLabelText("Set new password")).toBeDisabled();
    // ...but a downgraded owner must always be able to clear an existing lock.
    expect(screen.getByRole("switch", { name: "Remove password" })).not.toBeDisabled();
    const fromPicker = screen.getByRole("button", { name: /Available from/i });
    const untilPicker = screen.getByRole("button", { name: /Available until/i });
    expect(fromPicker).toHaveAttribute("tabIndex", "0");
    expect(untilPicker).toHaveAttribute("tabIndex", "0");
  });

  it("disables Save and shows an inline error when the schedule window is inverted (BUG #2)", async () => {
    renderEditor(
      courseFixture({
        modules: [
          moduleObj({
            // Already-inverted window (e.g. legacy/race data) — the dialog
            // must surface this instead of letting Save through silently.
            availableFrom: "2026-02-01T00:00:00.000Z",
            availableUntil: "2026-01-01T00:00:00.000Z",
          }),
        ],
      }),
      { l1: true },
    );
    fireEvent.click(screen.getByRole("button", { name: "Edit module" }));
    await screen.findByRole("heading", { name: "Edit module" });

    expect(
      screen.getByText("“Available from” must be on or before “Available until”."),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
  });
});

// ── LessonDialog: keyboard type selection ───────────────────────────────────
describe("CourseEditor — lesson-type picker keyboard", () => {
  it("selects a lesson type via Enter, ignores other keys, and via Space", async () => {
    renderEditor(courseFixture({ modules: [moduleObj()] }), { l1: true });
    fireEvent.click(screen.getByRole("button", { name: "Add lesson" }));
    await screen.findByRole("heading", { name: "Add lesson" });

    const quiz = screen.getByRole("radio", { name: /Quiz/ });
    fireEvent.keyDown(quiz, { key: "x" });
    expect(quiz).toHaveAttribute("aria-checked", "false");
    fireEvent.keyDown(quiz, { key: "Enter" });
    expect(quiz).toHaveAttribute("aria-checked", "true");

    const discussion = screen.getByRole("radio", { name: /Discussion/ });
    fireEvent.keyDown(discussion, { key: " " });
    expect(discussion).toHaveAttribute("aria-checked", "true");
  });
});

// ── sectionDialog edit mode + stale-module-reference fallbacks ──────────────
describe("CourseEditor — section edit + stale-module race", () => {
  it("PATCHes an existing section's title from the edit dialog", async () => {
    const fetchMock = okFetch();
    renderEditor(
      courseFixture({
        modules: [moduleObj({ sections: [{ id: "s1", title: "Phần A", sortOrder: 0 }] })],
      }),
      { l1: true },
    );
    fireEvent.click(screen.getByRole("button", { name: "Edit sub-module" }));
    await screen.findByRole("heading", { name: "Edit sub-module" });
    fireEvent.change(screen.getByDisplayValue("Phần A"), { target: { value: "Phần A (sửa)" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/sections/s1",
        expect.objectContaining({ method: "PATCH" }),
      ),
    );
  });

  it("falls back to sortOrder 0 when the target module disappears before the lesson-add submits", async () => {
    const fetchMock = okFetch();
    const { rerender } = renderEditor(courseFixture({ modules: [moduleObj()] }), { l1: true });
    fireEvent.click(screen.getByRole("button", { name: "Add lesson" }));
    await screen.findByRole("heading", { name: "Add lesson" });
    rerender(
      withSnackbar(
        <CourseEditor course={courseFixture({ modules: [] })} readiness={null} categories={[]} />,
      ),
    );
    fireEvent.change(screen.getByRole("textbox", { name: /Title/ }), {
      target: { value: "Bài mới" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add", exact: true }));
    await waitFor(() =>
      expect(fetchMock.mock.calls.some((c) => c[0] === "/api/modules/m1/lessons")).toBe(true),
    );
    const call = fetchMock.mock.calls.find((c) => c[0] === "/api/modules/m1/lessons")!;
    expect(JSON.parse((call[1] as RequestInit).body as string).sortOrder).toBe(0);
  });

  it("falls back to sortOrder 0 when the target module disappears before the section-add submits", async () => {
    const fetchMock = okFetch();
    const { rerender } = renderEditor(courseFixture({ modules: [moduleObj()] }), { l1: true });
    fireEvent.click(screen.getByRole("button", { name: "Add sub-module" }));
    await screen.findByRole("heading", { name: "Add sub-module" });
    rerender(
      withSnackbar(
        <CourseEditor course={courseFixture({ modules: [] })} readiness={null} categories={[]} />,
      ),
    );
    fireEvent.change(screen.getByRole("textbox", { name: /Sub-module title/ }), {
      target: { value: "Phần mới" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(fetchMock.mock.calls.some((c) => c[0] === "/api/modules/m1/sections")).toBe(true),
    );
    const call = fetchMock.mock.calls.find((c) => c[0] === "/api/modules/m1/sections")!;
    expect(JSON.parse((call[1] as RequestInit).body as string).sortOrder).toBe(0);
  });
});

// ── CoverReposition: parsePosition fallback + real pointer drag ─────────────
describe("CourseEditor — cover reposition drag math", () => {
  it("drags the cover to a new focal point (pointerdown -> pointermove)", async () => {
    okFetch();
    renderEditor(
      courseFixture({
        ownerId: null,
        coverImage: "https://example.com/cover.jpg",
        coverPosition: "",
      }),
    );
    openCourseInfo();
    await screen.findByRole("button", { name: "Change cover" });
    // The draggable frame is the parent of the (statically-classed) drag-hint
    // overlay — sx-generated classes aren't selectable, so anchor on this.
    const target = document.querySelector(".cover-drag-hint")!.parentElement as HTMLElement;
    (target as unknown as { setPointerCapture: () => void }).setPointerCapture = vi.fn();
    (target as unknown as { releasePointerCapture: () => void }).releasePointerCapture = vi.fn();
    vi.spyOn(target, "getBoundingClientRect").mockReturnValue({
      width: 400,
      height: 225,
      top: 0,
      left: 0,
      right: 400,
      bottom: 225,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    } as DOMRect);
    // A stray move before any pointerdown must be a no-op (drag.current is null).
    fireEvent.pointerMove(target, { clientX: 10, clientY: 10, pointerId: 1 });
    fireEvent.pointerDown(target, { clientX: 200, clientY: 100, pointerId: 1 });
    fireEvent.pointerMove(target, { clientX: 240, clientY: 130, pointerId: 1 });
    fireEvent.pointerUp(target, { clientX: 240, clientY: 130, pointerId: 1 });
    // The drag committed a new coverPosition, which dirties the save button.
    expect(screen.getByRole("button", { name: "Save details" })).toBeEnabled();
  });
});

// ── Drag reorder (persistReorder / onDragEnd) via captured onDragEnd ────────
describe("CourseEditor — drag reorder business logic", () => {
  function twoModules(sortOrders: [number, number] = [0, 1]) {
    return courseFixture({
      modules: [
        moduleObj({ id: "m1", title: "Chương 1", sortOrder: sortOrders[0], lessons: [] }),
        moduleObj({ id: "m2", title: "Chương 2", sortOrder: sortOrders[1], lessons: [] }),
      ],
    });
  }

  it("is a no-op when dropped on itself", async () => {
    const fetchMock = okFetch();
    renderEditor(twoModules());
    act(() => dragEndRegistry["dnd-modules-c1"]({ active: { id: "m1" }, over: { id: "m1" } }));
    await Promise.resolve();
    // D-330: mount fires a background GET /ops-summary unconditionally (for the
    // course-menu status lines), so "no fetch at all" no longer holds — assert
    // the thing this test actually cares about: no reorder PATCH went out.
    expect(fetchMock.mock.calls.some((c) => String(c[0]).startsWith("/api/modules/"))).toBe(false);
  });

  it("is a no-op when dropped outside any droppable (over is null)", async () => {
    const fetchMock = okFetch();
    renderEditor(twoModules());
    act(() => dragEndRegistry["dnd-modules-c1"]({ active: { id: "m1" }, over: null }));
    await Promise.resolve();
    // D-330: mount fires a background GET /ops-summary unconditionally (for the
    // course-menu status lines), so "no fetch at all" no longer holds — assert
    // the thing this test actually cares about: no reorder PATCH went out.
    expect(fetchMock.mock.calls.some((c) => String(c[0]).startsWith("/api/modules/"))).toBe(false);
  });

  it("is a no-op when neither id resolves inside the list (both indices -1)", async () => {
    const fetchMock = okFetch();
    renderEditor(twoModules());
    act(() =>
      dragEndRegistry["dnd-modules-c1"]({ active: { id: "ghost-a" }, over: { id: "ghost-b" } }),
    );
    await Promise.resolve();
    // D-330: mount fires a background GET /ops-summary unconditionally (for the
    // course-menu status lines), so "no fetch at all" no longer holds — assert
    // the thing this test actually cares about: no reorder PATCH went out.
    expect(fetchMock.mock.calls.some((c) => String(c[0]).startsWith("/api/modules/"))).toBe(false);
  });

  it("is a no-op when the target id is missing from the list (newIndex -1)", async () => {
    const fetchMock = okFetch();
    renderEditor(twoModules());
    act(() => dragEndRegistry["dnd-modules-c1"]({ active: { id: "m1" }, over: { id: "ghost" } }));
    await Promise.resolve();
    // D-330: mount fires a background GET /ops-summary unconditionally (for the
    // course-menu status lines), so "no fetch at all" no longer holds — assert
    // the thing this test actually cares about: no reorder PATCH went out.
    expect(fetchMock.mock.calls.some((c) => String(c[0]).startsWith("/api/modules/"))).toBe(false);
  });

  it("is a no-op when the resulting slot assignment doesn't change anything (duplicate sortOrder)", async () => {
    const fetchMock = okFetch();
    renderEditor(twoModules([5, 5]));
    act(() => dragEndRegistry["dnd-modules-c1"]({ active: { id: "m1" }, over: { id: "m2" } }));
    await Promise.resolve();
    // D-330: mount fires a background GET /ops-summary unconditionally (for the
    // course-menu status lines), so "no fetch at all" no longer holds — assert
    // the thing this test actually cares about: no reorder PATCH went out.
    expect(fetchMock.mock.calls.some((c) => String(c[0]).startsWith("/api/modules/"))).toBe(false);
  });

  it("PATCHes the swapped sortOrders for a real reorder (no success toast — run() called without a message)", async () => {
    const fetchMock = okFetch();
    renderEditor(twoModules());
    act(() => dragEndRegistry["dnd-modules-c1"]({ active: { id: "m2" }, over: { id: "m1" } }));
    await waitFor(() =>
      expect(
        fetchMock.mock.calls.filter((c) => (c[1] as RequestInit)?.method === "PATCH").length,
      ).toBe(2),
    );
    const m1Call = fetchMock.mock.calls.find((c) => c[0] === "/api/modules/m1")!;
    const m2Call = fetchMock.mock.calls.find((c) => c[0] === "/api/modules/m2")!;
    expect(JSON.parse((m1Call[1] as RequestInit).body as string).sortOrder).toBe(1);
    expect(JSON.parse((m2Call[1] as RequestInit).body as string).sortOrder).toBe(0);
    expect(screen.queryByText(/saved|updated/i)).not.toBeInTheDocument();
  });

  it("renders module/lesson/section rows in their isDragging visual state without crashing", () => {
    sortableMock.isDragging = true;
    renderEditor(
      courseFixture({
        modules: [moduleObj({ sections: [{ id: "s1", title: "Phần A", sortOrder: 0 }] })],
      }),
      { l1: true },
    );
    // "Chương 1" / "Phần A" also appear in the read-only course-outline aside.
    expect(screen.getAllByText("Chương 1").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Bài 1").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Phần A").length).toBeGreaterThan(0);
  });
});

// ── CourseOutline: scroll-fade "more content" hints ─────────────────────────
describe("CourseEditor — course outline scroll fades", () => {
  it("reveals the top/bottom fade once scrolled into an overflowing outline", () => {
    renderEditor(courseFixture({ modules: [moduleObj()] }));
    const heading = screen.getByText("Course outline");
    const scrollBox = heading.nextElementSibling!.firstElementChild as HTMLElement;
    const [topFade, bottomFade] = Array.from(heading.nextElementSibling!.children).slice(
      1,
    ) as HTMLElement[];
    // jsdom never computes real layout — force an overflowing scroll state.
    Object.defineProperty(scrollBox, "clientHeight", { value: 100, configurable: true });
    Object.defineProperty(scrollBox, "scrollHeight", { value: 500, configurable: true });
    Object.defineProperty(scrollBox, "scrollTop", {
      value: 50,
      configurable: true,
      writable: true,
    });
    expect(getComputedStyle(topFade).opacity).toBe("0");
    expect(getComputedStyle(bottomFade).opacity).toBe("0");
    fireEvent.scroll(scrollBox);
    expect(getComputedStyle(topFade).opacity).toBe("1");
    expect(getComputedStyle(bottomFade).opacity).toBe("1");
  });
});

// ── InvitesManager (rendered for a PRIVATE course, owner-only) ──────────────
describe("CourseEditor — InvitesManager (private-course invite allowlist)", () => {
  function renderPrivateOwnerCourse() {
    return renderEditor(courseFixture({ ownerId: null, visibility: "PRIVATE" }));
  }

  it("shows the loading state synchronously, then the empty state once the GET resolves", async () => {
    let resolveInvites!: (v: unknown) => void;
    const fetchMock = vi.fn(async (url: string) => {
      if (String(url).includes("/invites")) {
        return new Promise((resolve) => {
          resolveInvites = resolve;
        });
      }
      if (String(url).includes("/transfer")) {
        return {
          ok: true,
          json: async () => ({
            success: true,
            data: { pending: null, cooldown: { blocked: false, availableAt: null } },
          }),
        };
      }
      return { ok: true, json: async () => ({ success: true, data: [] }) };
    });
    vi.stubGlobal("fetch", fetchMock);
    renderPrivateOwnerCourse();
    openCourseInfo();
    expect(await screen.findByText("Loading…")).toBeInTheDocument();
    await act(async () => {
      resolveInvites({ ok: true, json: async () => ({ success: true, data: [] }) });
    });
    expect(await screen.findByText("No one invited yet.")).toBeInTheDocument();
  });

  it("does nothing when Enter is pressed with a blank (whitespace-only) email", async () => {
    const fetchMock = okFetch([]);
    renderPrivateOwnerCourse();
    openCourseInfo();
    const emailInput = await screen.findByLabelText("Email to invite");
    fireEvent.change(emailInput, { target: { value: "   " } });
    fireEvent.keyDown(emailInput, { key: "Enter" });
    await Promise.resolve();
    expect(fetchMock.mock.calls.some((c) => (c[1] as RequestInit)?.method === "POST")).toBe(false);
  });

  it("does not submit on a non-Enter keydown, even with a valid email typed", async () => {
    const fetchMock = okFetch([]);
    renderPrivateOwnerCourse();
    openCourseInfo();
    const emailInput = await screen.findByLabelText("Email to invite");
    fireEvent.change(emailInput, { target: { value: "a@b.com" } });
    fireEvent.keyDown(emailInput, { key: "a" });
    await Promise.resolve();
    expect(fetchMock.mock.calls.some((c) => (c[1] as RequestInit)?.method === "POST")).toBe(false);
  });

  it("adds an invite via Enter, shows the fallback error on a bare failure, then a custom error message, then removes it", async () => {
    let invites: { id: string; email: string }[] = [];
    let postCount = 0;
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      const method = init?.method ?? "GET";
      if (url === "/api/courses/c1/invites" && method === "GET") {
        return { ok: true, json: async () => ({ success: true, data: invites }) };
      }
      if (url === "/api/courses/c1/invites" && method === "POST") {
        postCount += 1;
        if (postCount === 1) return { ok: false, json: async () => ({ success: false }) };
        if (postCount === 2)
          return { ok: false, json: async () => ({ success: false, error: "Already invited" }) };
        invites = [...invites, { id: "inv1", email: "a@b.com" }];
        return { ok: true, json: async () => ({ success: true, data: {} }) };
      }
      if (url === "/api/courses/c1/invites/inv1" && method === "DELETE") {
        invites = [];
        return { ok: true, json: async () => ({ success: true, data: {} }) };
      }
      // /api/series (fired by CourseEditor's own effect once Settings opens).
      return { ok: true, json: async () => ({ success: true, data: [] }) };
    });
    vi.stubGlobal("fetch", fetchMock);
    renderPrivateOwnerCourse();
    openCourseInfo();
    const emailInput = await screen.findByLabelText("Email to invite");

    fireEvent.change(emailInput, { target: { value: "a@b.com" } });
    fireEvent.keyDown(emailInput, { key: "Enter" });
    expect(await screen.findByText("Request failed.")).toBeInTheDocument();

    fireEvent.change(emailInput, { target: { value: "a@b.com" } });
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    expect(await screen.findByText("Already invited")).toBeInTheDocument();

    fireEvent.change(emailInput, { target: { value: "a@b.com" } });
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    expect(await screen.findByText("a@b.com")).toBeInTheDocument();

    fireEvent.click(iconButtonNear("a@b.com"));
    await waitFor(() => expect(screen.getByText("No one invited yet.")).toBeInTheDocument());
  });
});

describe("CourseEditor — bảng Quản lí khoá tải lại sau khi đóng ngăn kéo (M7)", () => {
  it("đóng ngăn kéo Chứng chỉ ⇒ ops-summary được gọi lại", async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (String(url).includes("/ops-summary")) {
        return {
          ok: true,
          json: async () => ({
            success: true,
            data: {
              coTeachers: 0,
              announcements: 0,
              certEnabled: false,
              certIssued: 0,
              proctorEnabled: false,
              attachments: 0,
            },
          }),
        };
      }
      return { ok: true, json: async () => ({ success: true, data: [] }) };
    });
    vi.stubGlobal("fetch", fetchMock);
    const user = userEvent.setup();
    renderEditor(courseFixture({ ownerId: null }));

    const opsCalls = () =>
      fetchMock.mock.calls.filter((c) => String(c[0]).includes("ops-summary")).length;
    await waitFor(() => expect(opsCalls()).toBe(1));

    openSettingsMenu();
    await user.click(await screen.findByRole("button", { name: /Completion certificate/ }));
    await user.click((await screen.findAllByRole("button", { name: "Close" })).at(-1)!);

    await waitFor(() => expect(opsCalls()).toBe(2));
  });
});

describe("CourseEditor — không ghi đè phần đang gõ dở khi router.refresh() về muộn (L15)", () => {
  it("giữ giá trị MỚI người dùng gõ tiếp sau khi bấm lưu, nhưng vẫn rebase field khác không bị đụng", async () => {
    const fetchMock = okFetch();
    const { rerender } = renderEditor(
      courseFixture({ ownerId: null, title: "Khoá gốc", tags: ["a", "b"] }),
    );
    openCourseInfo();

    fireEvent.change(screen.getByDisplayValue("Khoá gốc"), { target: { value: "Khoá đã lưu" } });
    fireEvent.click(screen.getByRole("button", { name: "Save details" }));
    await waitFor(() =>
      expect(fetchMock.mock.calls.some((c) => c[0] === "/api/courses/c1")).toBe(true),
    );

    // Người dùng gõ tiếp TRONG LÚC router.refresh() còn đang round-trip.
    fireEvent.change(screen.getByDisplayValue("Khoá đã lưu"), {
      target: { value: "Khoá đang gõ tiếp" },
    });

    // router.refresh() về, course prop mới khớp ĐÚNG cái vừa gửi lên (không bị
    // server normalize khác) — mô phỏng round-trip hoàn tất muộn.
    rerender(
      withSnackbar(
        <CourseEditor
          course={courseFixture({ ownerId: null, title: "Khoá đã lưu", tags: ["a", "b"] })}
          readiness={null}
          categories={[]}
        />,
      ),
    );

    // Field đang gõ dở KHÔNG bị ghi đè về giá trị đã lưu.
    expect(screen.getByDisplayValue("Khoá đang gõ tiếp")).toBeInTheDocument();
    // "Save details" vẫn enabled vì title giờ khác course.title mới nhất.
    expect(screen.getByRole("button", { name: "Save details" })).toBeEnabled();
  });
});
