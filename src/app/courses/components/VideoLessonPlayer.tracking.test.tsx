import { screen, waitFor } from "@testing-library/react";
import { fireEvent } from "@testing-library/dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ComponentProps } from "react";
import { renderWithProviders } from "../../../../test/render";
import VideoLessonPlayer from "./VideoLessonPlayer";

vi.mock("nextjs-toploader/app", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), back: vi.fn() }),
}));

vi.mock("hls.js", () => {
  class Hls {
    static isSupported() {
      return true;
    }
    static Events = { MANIFEST_PARSED: "hlsManifestParsed" };
    static DefaultConfig = { loader: class {} };
    levels: { height: number }[] = [];
    currentLevel = -1;
    on() {}
    loadSource() {}
    attachMedia() {}
    destroy() {}
  }
  return { default: Hls };
});

vi.mock("@/contexts/AuthContext", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/contexts/AuthContext")>();
  return { ...actual, useAuth: () => ({ user: { id: "u1", role: "student" } }) };
});

const LESSON_ID = "l1";

function choice(id: string, atSeconds: number, prompt: string) {
  return {
    id,
    prompt,
    type: "SINGLE_CHOICE",
    points: 10,
    atSeconds,
    mediaUrl: null,
    mediaKind: null,
    data: null,
    options: [
      { id: `${id}-a`, text: `Đúng ${id}` },
      { id: `${id}-b`, text: `Sai ${id}` },
    ],
  };
}

function bodyOf(call: unknown[]) {
  return JSON.parse(String((call[1] as RequestInit).body)) as Record<string, unknown>;
}

function callsTo(fetchMock: ReturnType<typeof vi.fn>, fragment: string) {
  return fetchMock.mock.calls.filter((call) => String(call[0]).includes(fragment));
}

function mockFetch(options: { required?: boolean; questions?: Record<string, unknown>[] } = {}) {
  const fetchMock = vi.fn(async (url: string) => {
    const u = String(url);
    if (u.includes("/quiz/check")) {
      return { ok: true, json: async () => ({ success: true, data: { correct: true } }) };
    }
    if (u.includes("/quiz")) {
      return {
        ok: true,
        json: async () => ({
          success: true,
          data: {
            passingScore: 70,
            required: options.required ?? true,
            questions: options.questions ?? [],
            userProgress: null,
          },
        }),
      };
    }
    return {
      ok: true,
      json: async () => ({ success: true, data: { maxWatchedSec: 0, durationSec: 600 } }),
    };
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function renderPlayer(overrides: Partial<ComponentProps<typeof VideoLessonPlayer>> = {}) {
  return renderWithProviders(
    <VideoLessonPlayer
      lessonId={LESSON_ID}
      url="https://cdn.example.com/lesson.mp4"
      title="Bài học"
      watchThresholdPct={90}
      watchEnforced={false}
      completed={false}
      isAuthenticated
      preview={false}
      onWatchedEnough={vi.fn()}
      {...overrides}
    />,
  );
}

function seekTo(video: HTMLVideoElement, time: number, duration: number) {
  Object.defineProperty(video, "currentTime", { value: time, configurable: true });
  Object.defineProperty(video, "duration", { value: duration, configurable: true });
  fireEvent.timeUpdate(video);
}

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("VideoLessonPlayer — watch tracking", () => {
  it("preview ⇒ phát video không gửi video-watch", async () => {
    const fetchMock = mockFetch({ questions: [] });
    const { container } = renderPlayer({ preview: true });
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    const video = container.querySelector("video") as HTMLVideoElement;
    fireEvent(video, new Event("play"));
    expect(callsTo(fetchMock, "/video-watch")).toHaveLength(0);
  });

  it("học sinh ⇒ sự kiện play của <video> gửi video-watch event play", async () => {
    const fetchMock = mockFetch({ questions: [] });
    const { container } = renderPlayer();
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    const video = container.querySelector("video") as HTMLVideoElement;
    fireEvent(video, new Event("play"));
    await waitFor(() => expect(callsTo(fetchMock, "/video-watch")).toHaveLength(1));
    expect(bodyOf(callsTo(fetchMock, "/video-watch")[0]).event).toBe("play");
  });

  it("khoá localStorage chống tua theo userId", async () => {
    localStorage.setItem("lh:maxWatched:l1", "999");
    localStorage.setItem("lh:maxWatched:u1:l1", "0");
    const getItemSpy = vi.spyOn(Storage.prototype, "getItem");
    const setItemSpy = vi.spyOn(Storage.prototype, "setItem");
    mockFetch({ questions: [] });
    const { container } = renderPlayer({ watchEnforced: true });
    const video = container.querySelector("video") as HTMLVideoElement;
    video.play = vi.fn(() => Promise.resolve());
    video.pause = vi.fn();
    await waitFor(() => expect(getItemSpy).toHaveBeenCalledWith("lh:maxWatched:u1:l1"));
    expect(getItemSpy).not.toHaveBeenCalledWith("lh:maxWatched:l1");
    for (let i = 0; i <= 10; i++) seekTo(video, i * 0.5, 300);
    await waitFor(() =>
      expect(setItemSpy).toHaveBeenCalledWith("lh:maxWatched:u1:l1", expect.any(String)),
    );
    expect(setItemSpy.mock.calls.some(([key]) => key === "lh:maxWatched:l1")).toBe(false);
  });

  it("câu chèn không bắt buộc ⇒ gửi quiz/check với recordOnly, video không bị chặn", async () => {
    const never = new Promise<never>(() => {});
    const fetchMock = vi.fn(async (url: string) => {
      const u = String(url);
      if (u.includes("/quiz/check")) return never;
      if (u.includes("/quiz")) {
        return {
          ok: true,
          json: async () => ({
            success: true,
            data: {
              passingScore: 70,
              required: false,
              questions: [choice("q1", 10, "Câu một")],
              userProgress: null,
            },
          }),
        };
      }
      return { ok: true, json: async () => ({ success: true, data: {} }) };
    });
    vi.stubGlobal("fetch", fetchMock);
    const { container } = renderPlayer();
    const video = container.querySelector("video") as HTMLVideoElement;
    video.play = vi.fn(() => Promise.resolve());
    video.pause = vi.fn();
    await waitFor(() => {
      seekTo(video, 10, 300);
      expect(screen.queryByText("Câu một")).not.toBeNull();
    });
    fireEvent.click(screen.getAllByRole("radio")[0]);
    const continueBtn = screen.getByRole("button", { name: "Continue" });
    await waitFor(() => expect(continueBtn).toBeEnabled());
    fireEvent.click(continueBtn);
    const check = callsTo(fetchMock, "/quiz/check")[0];
    expect(bodyOf(check).recordOnly).toBe(true);
    expect(bodyOf(check).questionId).toBe("q1");
    await waitFor(() => expect(screen.queryByText("Câu một")).toBeNull());
    expect(video.play).toHaveBeenCalled();
  });

  it("câu chèn BẮT BUỘC ⇒ không gửi recordOnly", async () => {
    const fetchMock = mockFetch({
      required: true,
      questions: [choice("q1", 10, "Câu bắt buộc")],
    });
    const { container } = renderPlayer();
    const video = container.querySelector("video") as HTMLVideoElement;
    video.play = vi.fn(() => Promise.resolve());
    video.pause = vi.fn();
    await waitFor(() => {
      seekTo(video, 10, 300);
      expect(screen.queryByText("Câu bắt buộc")).not.toBeNull();
    });
    fireEvent.click(screen.getAllByRole("radio")[0]);
    const continueBtn = screen.getByRole("button", { name: "Answer" });
    await waitFor(() => expect(continueBtn).toBeEnabled());
    fireEvent.click(continueBtn);
    const check = callsTo(fetchMock, "/quiz/check")[0];
    expect(bodyOf(check).recordOnly).toBeUndefined();
    expect(bodyOf(check).questionId).toBe("q1");
  });
});
