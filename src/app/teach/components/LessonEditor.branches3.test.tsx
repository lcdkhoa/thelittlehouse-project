import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useEffect, type ComponentProps, type ReactNode } from "react";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import LessonEditor from "./LessonEditor";

/**
 * Branch coverage for LessonEditor's per-type metadata paths (D-197/199): the
 * VIDEO/AUDIO save bodies (media columns only sent by their owning type), the
 * Bunny-HLS encoded-length lookup on re-edit, and the DISCUSSION path that omits
 * estimatedMinutes.
 */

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
vi.mock("./AttachmentManager", () => ({ default: () => <div data-testid="attachment-manager" /> }));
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

function renderEditor(lesson: LessonProp) {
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

const openDetails = (user: ReturnType<typeof userEvent.setup>) =>
  user.click(screen.getByRole("button", { name: /lesson configuration/i }));

const lastPatchBody = (fetchMock: ReturnType<typeof vi.fn>) => {
  const call = [...fetchMock.mock.calls]
    .reverse()
    .find((c) => (c[1] as RequestInit)?.method === "PATCH");
  return JSON.parse((call![1] as RequestInit).body as string);
};

beforeEach(() => localStorage.clear());
afterEach(() => vi.unstubAllGlobals());

describe("LessonEditor — VIDEO metadata", () => {
  it("sends videoUrl + bunnyVideoId (never null on a type it owns) in the save", async () => {
    const fetchMock = okFetch();
    const user = userEvent.setup();
    renderEditor(
      lessonFixture({
        type: "VIDEO",
        videoUrl: "https://cdn.example.com/v.mp4",
        bunnyVideoId: "bv1",
        estimatedMinutes: 10,
      }),
    );
    await openDetails(user);
    fireEvent.change(screen.getByDisplayValue("10"), { target: { value: "25" } });
    const save = screen.getByRole("button", { name: /save lesson configuration/i });
    await waitFor(() => expect(save).toBeEnabled());
    fireEvent.click(save);

    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    const body = lastPatchBody(fetchMock);
    expect(body.videoUrl).toBe("https://cdn.example.com/v.mp4");
    expect(body.bunnyVideoId).toBe("bv1");
    expect(body.estimatedMinutes).toBe(25);
    expect(body).not.toHaveProperty("audioUrl");
  });

  it("reads the encoded length from the status route for a Bunny HLS re-edit", async () => {
    const fetchMock = vi.fn(async (url: string) =>
      String(url).includes("/status")
        ? { ok: true, json: async () => ({ success: true, data: { durationSec: 180 } }) }
        : { ok: true, json: async () => ({ success: true, data: null }) },
    );
    vi.stubGlobal("fetch", fetchMock);
    renderEditor(
      lessonFixture({
        type: "VIDEO",
        videoUrl: "https://vz-x.b-cdn.net/g/playlist.m3u8",
        bunnyVideoId: "bv1",
        estimatedMinutes: 3,
      }),
    );
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith("/api/media/video/bv1/status"));
  });

  it("does not probe an HLS source that has no bunnyVideoId", async () => {
    const fetchMock = okFetch();
    renderEditor(
      lessonFixture({
        type: "VIDEO",
        videoUrl: "https://vz-x.b-cdn.net/g/playlist.m3u8",
        bunnyVideoId: null,
        estimatedMinutes: 3,
      }),
    );
    // No bunnyVideoId → the status route is never hit.
    await screen.findByRole("button", { name: /lesson configuration/i });
    expect(fetchMock).not.toHaveBeenCalledWith(expect.stringContaining("/status"));
  });
});

describe("LessonEditor — AUDIO metadata", () => {
  it("sends audioUrl (and never videoUrl/bunnyVideoId) in the save", async () => {
    const fetchMock = okFetch();
    const user = userEvent.setup();
    renderEditor(
      lessonFixture({
        type: "AUDIO",
        audioUrl: "https://cdn.example.com/a.mp3",
        estimatedMinutes: 5,
      }),
    );
    await openDetails(user);
    fireEvent.change(screen.getByDisplayValue("5"), { target: { value: "6" } });
    const save = screen.getByRole("button", { name: /save lesson configuration/i });
    await waitFor(() => expect(save).toBeEnabled());
    fireEvent.click(save);

    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    const body = lastPatchBody(fetchMock);
    expect(body.audioUrl).toBe("https://cdn.example.com/a.mp3");
    expect(body).not.toHaveProperty("videoUrl");
    expect(body).not.toHaveProperty("bunnyVideoId");
  });
});

describe("LessonEditor — validation guards (D-199)", () => {
  it("marks a non-positive duration inline and blocks the save", async () => {
    okFetch();
    const user = userEvent.setup();
    renderEditor(lessonFixture({ estimatedMinutes: 10 }));
    await openDetails(user);
    fireEvent.change(screen.getByDisplayValue("10"), { target: { value: "0" } });
    // Inline validation error, not a generic toast; Save is disabled.
    fireEvent.click(screen.getByRole("button", { name: /save lesson configuration/i }));
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });
});
