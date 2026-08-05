import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useEffect, type ComponentProps, type ReactNode } from "react";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import LessonEditor from "./LessonEditor";

vi.mock("nextjs-toploader/app", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), back: vi.fn() }),
}));
vi.mock("@/contexts/EntitlementContext", () => ({
  useEntitlements: () => ({ openUpgrade: vi.fn() }),
  useFeature: () => ({ allowed: true, requiredPlan: null }),
}));
vi.mock("pdfjs-dist", () => ({ getDocument: vi.fn(), GlobalWorkerOptions: {}, version: "test" }));
vi.mock("@/components/BlockEditor/BlockEditor", () => ({
  default: () => <div data-testid="block-editor" />,
}));
vi.mock("./QuizEditor", () => {
  function QuizEditorStub({
    onStats,
  }: {
    onStats?: (s: {
      questions: number;
      passingScore: number;
      byType: Record<string, number>;
    }) => void;
  }) {
    useEffect(() => {
      onStats?.({ questions: 0, passingScore: 70, byType: {} });
    }, [onStats]);
    return <div data-testid="quiz-editor" />;
  }
  return { default: QuizEditorStub };
});
vi.mock("./AssignmentConfigPanel", () => ({
  default: () => <div data-testid="assignment-config" />,
}));
// AttachmentManager (D-329) fetches on mount for every lesson type — stub it
// like the other heavy children so it doesn't pollute this file's fetch-call
// assertions with an extra unrelated request.
vi.mock("./AttachmentManager", () => ({
  default: () => <div data-testid="attachment-manager" />,
}));
vi.mock("@/components/Media/MediaSourceDialog", () => ({
  default: () => <div data-testid="media-source-dialog" />,
}));
const attachHlsMock = vi.hoisted(() => vi.fn(async () => null));
vi.mock("@/utils/attach-hls", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/utils/attach-hls")>()),
  attachHls: attachHlsMock,
}));

type LessonProp = ComponentProps<typeof LessonEditor>["lesson"];
type SectionsProp = ComponentProps<typeof LessonEditor>["sections"];

function lessonFixture(overrides: Partial<LessonProp> = {}): LessonProp {
  return {
    id: "l1",
    title: "Reading lesson",
    type: "READING",
    optional: false,
    estimatedMinutes: null,
    videoUrl: null,
    bunnyVideoId: null,
    audioUrl: null,
    completionRule: "MANUAL",
    completionThreshold: null,
    completionEnforced: false,
    sectionId: null,
    moduleTitle: "Module 1",
    courseId: "c1",
    courseSlug: "lh-course",
    ...overrides,
  };
}

const withSnackbar = (node: ReactNode) => <SnackbarProvider>{node}</SnackbarProvider>;

function renderEditor(lesson: LessonProp = lessonFixture(), sections: SectionsProp = []) {
  return renderWithProviders(withSnackbar(<LessonEditor lesson={lesson} sections={sections} />), {
    locale: "en",
  });
}

function okFetch() {
  const fetchMock = vi.fn(async () => ({
    ok: true,
    json: async () => ({ success: true, data: null }),
  }));
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

beforeEach(() => localStorage.clear());
afterEach(() => vi.unstubAllGlobals());

async function openDetails(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole("button", { name: /lesson configuration/i }));
}

describe("LessonEditor — estimated minutes", () => {
  it("saves an edited duration", async () => {
    const fetchMock = okFetch();
    const user = userEvent.setup();
    renderEditor(lessonFixture({ estimatedMinutes: 10 }));
    await openDetails(user);
    const minutes = screen.getByDisplayValue("10");
    await user.clear(minutes);
    await user.type(minutes, "25");
    const save = screen.getByRole("button", { name: /save lesson configuration/i });
    await waitFor(() => expect(save).toBeEnabled());
    await user.click(save);
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    const body = JSON.parse((fetchMock.mock.calls[0][1] as RequestInit).body as string);
    expect(body.estimatedMinutes).toBe(25);
  });
});

describe("LessonEditor — section field renders", () => {
  it("shows the sub-module picker when sections are provided", async () => {
    const user = userEvent.setup();
    renderEditor(lessonFixture(), [{ id: "s1", title: "Sub-module A" }] as unknown as SectionsProp);
    await openDetails(user);
    // The section field (labelled "Sub-module") only renders when the module has sub-modules.
    expect(screen.getByText("Sub-module")).toBeInTheDocument();
  });
});

describe("LessonEditor — autosave interval", () => {
  it("reveals and changes the autosave interval", async () => {
    okFetch();
    const user = userEvent.setup();
    renderEditor();
    await openDetails(user);
    await user.click(screen.getByRole("switch", { name: /autosave changes/i }));
    // The interval control appears once autosave is on.
    expect(screen.getByText("Save every")).toBeInTheDocument();
    const intervalCombo = screen
      .getAllByRole("combobox")
      .find((c) => c.closest("*")?.textContent?.includes("Save every"));
    // Fall back to the last combobox if the heuristic misses.
    const target = intervalCombo ?? screen.getAllByRole("combobox").at(-1)!;
    fireEvent.mouseDown(target);
    const opts = await screen.findAllByRole("option");
    fireEvent.click(opts[opts.length - 1]);
    expect(screen.getByText("Save every")).toBeInTheDocument();
  });
});
