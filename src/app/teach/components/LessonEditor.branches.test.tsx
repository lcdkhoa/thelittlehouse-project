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

function renderEditor(lesson: LessonProp = lessonFixture()) {
  return renderWithProviders(withSnackbar(<LessonEditor lesson={lesson} sections={[]} />), {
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

describe("LessonEditor — completion criteria save", () => {
  it("saves a changed completion rule (SCROLL_END)", async () => {
    const fetchMock = okFetch();
    const user = userEvent.setup();
    renderEditor();
    await openDetails(user);
    // [0] = lesson type, [1] = completion rule (no section select for []).
    const combos = screen.getAllByRole("combobox");
    fireEvent.mouseDown(combos[1]);
    fireEvent.click(await screen.findByRole("option", { name: "Scroll to the end" }));
    const save = screen.getByRole("button", { name: /save lesson configuration/i });
    await waitFor(() => expect(save).toBeEnabled());
    await user.click(save);
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith("/api/lessons/l1", expect.any(Object)),
    );
    const body = JSON.parse((fetchMock.mock.calls[0][1] as RequestInit).body as string);
    expect(body.completionRule).toBe("SCROLL_END");
  });

  it("blocks save when the minimum-time threshold is not a positive integer", async () => {
    okFetch();
    const user = userEvent.setup();
    renderEditor();
    await openDetails(user);
    const combos = screen.getAllByRole("combobox");
    fireEvent.mouseDown(combos[1]);
    fireEvent.click(await screen.findByRole("option", { name: "Stay a minimum time" }));
    // Threshold field appears for MIN_TIME (default 30s → placeholder "30").
    const threshold = await screen.findByPlaceholderText("30");
    await user.type(threshold, "0");
    expect(screen.getByText("Enter a whole number greater than 0.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /save lesson configuration/i }));
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });

  it("saves the completionEnforced toggle", async () => {
    const fetchMock = okFetch();
    const user = userEvent.setup();
    renderEditor();
    await openDetails(user);
    // Not-yet-enforced → the switch label reads the "soft" text.
    await user.click(screen.getByRole("switch", { name: "Optional (can complete anytime)" }));
    const save = screen.getByRole("button", { name: /save lesson configuration/i });
    await waitFor(() => expect(save).toBeEnabled());
    await user.click(save);
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    const body = JSON.parse((fetchMock.mock.calls[0][1] as RequestInit).body as string);
    expect(body.completionEnforced).toBe(true);
  });
});

describe("LessonEditor — optional toggle", () => {
  it("marks the lesson optional and saves it", async () => {
    const fetchMock = okFetch();
    const user = userEvent.setup();
    renderEditor();
    await openDetails(user);
    await user.click(screen.getByRole("switch", { name: "Optional" }));
    const save = screen.getByRole("button", { name: /save lesson configuration/i });
    await waitFor(() => expect(save).toBeEnabled());
    await user.click(save);
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    const body = JSON.parse((fetchMock.mock.calls[0][1] as RequestInit).body as string);
    expect(body.optional).toBe(true);
  });
});

describe("LessonEditor — save error", () => {
  it("surfaces the server error when the metadata save fails", async () => {
    const fetchMock = vi.fn(async () => ({
      ok: false,
      json: async () => ({ success: false, error: "Save failed hard" }),
    }));
    vi.stubGlobal("fetch", fetchMock);
    const user = userEvent.setup();
    renderEditor();
    await openDetails(user);
    const titleInput = screen.getByDisplayValue("Reading lesson");
    await user.clear(titleInput);
    await user.type(titleInput, "Renamed");
    await user.click(screen.getByRole("button", { name: /save lesson configuration/i }));
    expect(await screen.findByText("Save failed hard")).toBeInTheDocument();
  });
});
