import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { renderWithProviders } from "../../../test/render";
import { SimulationSessionProvider } from "@/contexts/SimulationSessionContext";
import LimitedAudioPlayer from "./LimitedAudioPlayer";

const t = (key: string, values?: Record<string, string | number>) =>
  values ? `${key}:${JSON.stringify(values)}` : key;

/** jsdom has no media engine: play()/pause() are undefined on HTMLMediaElement. */
let playSpy: ReturnType<typeof vi.fn>;
let pauseSpy: ReturnType<typeof vi.fn>;

function render(props: Partial<Parameters<typeof LimitedAudioPlayer>[0]> = {}) {
  return renderWithProviders(
    <LimitedAudioPlayer
      url="https://cdn.example/listening.mp3"
      lessonId="l1"
      questionId="que1"
      maxPlays={2}
      playsUsed={0}
      t={t}
      {...props}
    />,
  );
}

const audioEl = () => document.querySelector("audio")!;
const playBtn = () => screen.getByRole("button");

function grantOk(body: Record<string, unknown>) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({ ok: true, json: async () => ({ success: true, data: body }) })),
  );
}

beforeEach(() => {
  playSpy = vi.fn(async () => {});
  pauseSpy = vi.fn();
  HTMLMediaElement.prototype.play = playSpy as unknown as HTMLMediaElement["play"];
  HTMLMediaElement.prototype.pause = pauseSpy as unknown as HTMLMediaElement["pause"];
  grantOk({ url: "https://cdn.example/listening.mp3", playsUsed: 1, remaining: 1 });
});

afterEach(() => vi.unstubAllGlobals());

describe("LimitedAudioPlayer", () => {
  it("renders NO native controls and no seek bar the learner can drag", () => {
    render();
    // The whole point: <audio> without `controls`, so there is nothing to scrub.
    expect(audioEl()).not.toHaveAttribute("controls");
    // Exactly one interactive control: play/pause. No slider anywhere.
    expect(screen.getAllByRole("button")).toHaveLength(1);
    expect(screen.queryByRole("slider")).toBeNull();
  });

  it("shows how many plays are left", () => {
    render({ maxPlays: 2, playsUsed: 0 });
    expect(screen.getByText(/audioPlaysLeft/)).toHaveTextContent('"left":2');
  });

  it("claims a play from the SERVER before playing", async () => {
    render();
    fireEvent.click(playBtn());

    await waitFor(() => expect(playSpy).toHaveBeenCalled());
    const call = (globalThis.fetch as unknown as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(call[0]).toBe("/api/lessons/l1/quiz/audio-play");
    expect(JSON.parse((call[1] as { body: string }).body)).toEqual({
      questionId: "que1",
      attemptId: null,
    });
  });

  it("uses the server's count, not its own arithmetic", async () => {
    // Another tab already spent a play: the server says 2 used, 0 left.
    grantOk({ url: "https://cdn.example/listening.mp3", playsUsed: 2, remaining: 0 });
    render({ maxPlays: 2, playsUsed: 0 });
    fireEvent.click(playBtn());

    await waitFor(() => expect(screen.getByText(/audioPlaysUsedUp/)).toBeInTheDocument());
  });

  it("passes the attemptId through so an exam retry gets its own budget", async () => {
    render({ attemptId: "att_9" });
    fireEvent.click(playBtn());

    await waitFor(() => expect(playSpy).toHaveBeenCalled());
    const call = (globalThis.fetch as unknown as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(JSON.parse((call[1] as { body: string }).body).attemptId).toBe("att_9");
  });

  it("out of plays: the button is disabled and no request is made", () => {
    render({ maxPlays: 2, playsUsed: 2 });
    expect(playBtn()).toBeDisabled();
    expect(screen.getByText(/audioPlaysUsedUp/)).toBeInTheDocument();
  });

  it("a 403 from the server surfaces the exhausted message and does not play", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: false,
        json: async () => ({ success: false, error: "AUDIO_PLAYS_EXHAUSTED" }),
      })),
    );
    render();
    fireEvent.click(playBtn());

    await waitFor(() =>
      expect(screen.getByText("courses.quiz.audioPlaysExhausted")).toBeInTheDocument(),
    );
    expect(playSpy).not.toHaveBeenCalled();
  });

  it("a network failure surfaces a retryable error and does not play", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("offline");
      }),
    );
    render();
    fireEvent.click(playBtn());

    await waitFor(() =>
      expect(screen.getByText("courses.quiz.audioPlayFailed")).toBeInTheDocument(),
    );
    expect(playSpy).not.toHaveBeenCalled();
  });

  it("pause then resume within the same play does NOT spend another play", async () => {
    render();
    fireEvent.click(playBtn());
    await waitFor(() => expect(playSpy).toHaveBeenCalledTimes(1));

    // The element reports it is playing…
    fireEvent.play(audioEl());
    // …so the next click pauses.
    fireEvent.click(playBtn());
    expect(pauseSpy).toHaveBeenCalledTimes(1);

    // Resume mid-clip: one more play() call, but still only ONE server claim.
    fireEvent.pause(audioEl());
    Object.defineProperty(audioEl(), "currentTime", { value: 5, configurable: true });
    fireEvent.click(playBtn());
    await waitFor(() => expect(playSpy).toHaveBeenCalledTimes(2));
    expect(globalThis.fetch as unknown as ReturnType<typeof vi.fn>).toHaveBeenCalledTimes(1);
  });

  it("seeking forward is snapped back to the furthest position actually played", () => {
    render();
    const el = audioEl();
    let current = 0;
    Object.defineProperty(el, "currentTime", {
      get: () => current,
      set: (v: number) => {
        current = v;
      },
      configurable: true,
    });
    Object.defineProperty(el, "duration", { value: 100, configurable: true });

    // Real playback advances the watched mark in small steps.
    current = 1;
    fireEvent.timeUpdate(el);
    // Now a jump to the end.
    current = 95;
    fireEvent.seeking(el);
    expect(current).toBe(1);
  });

  it("unlimited (maxPlays 0) still renders and never disables the button", () => {
    render({ maxPlays: 0, playsUsed: 0 });
    expect(playBtn()).toBeEnabled();
    expect(screen.getByText("courses.quiz.audioUnlimited")).toBeInTheDocument();
  });
});

// ── Mô phỏng học sinh chặt (D-349) ───────────────────────────────────────────
// Khi mô phỏng, ngân sách nghe được đếm TRONG PHIÊN: không gọi route audio-play
// (route đó có assertLearner, giáo viên gọi là 403), không sinh QuizAudioPlay.
describe("LimitedAudioPlayer — mô phỏng (D-349)", () => {
  function renderSimulating(props: Partial<Parameters<typeof LimitedAudioPlayer>[0]> = {}) {
    return renderWithProviders(
      <SimulationSessionProvider courseId="c1" mode="simulate">
        <LimitedAudioPlayer
          url="https://cdn.example/listening.mp3"
          lessonId="l1"
          questionId="que1"
          maxPlays={2}
          playsUsed={0}
          t={t}
          {...props}
        />
      </SimulationSessionProvider>,
    );
  }

  it("phát được mà KHÔNG gọi route audio-play", async () => {
    renderSimulating();
    fireEvent.click(playBtn());
    await waitFor(() => expect(playSpy).toHaveBeenCalled());
    expect(fetch).not.toHaveBeenCalled();
  });

  it("vẫn trừ lượt: nghe 1 lần thì còn 1", async () => {
    renderSimulating();
    fireEvent.click(playBtn());
    await waitFor(() => expect(screen.getByText(/audioPlaysLeft/)).toHaveTextContent('"left":1'));
  });

  it("hết lượt thì chặn, đúng như học sinh", async () => {
    renderSimulating({ maxPlays: 1 });
    fireEvent.click(playBtn());
    await waitFor(() => expect(playSpy).toHaveBeenCalledTimes(1));

    // Kết thúc clip rồi bấm lại: lượt thứ hai không được cấp.
    fireEvent.ended(audioEl());
    fireEvent.click(playBtn());
    await waitFor(() => expect(playSpy).toHaveBeenCalledTimes(1));
    expect(fetch).not.toHaveBeenCalled();
  });

  it("người dùng THẬT vẫn đi qua server (không hồi quy D-250)", async () => {
    render();
    fireEvent.click(playBtn());
    await waitFor(() => expect(fetch).toHaveBeenCalled());
  });

  it("khách với shareToken đếm lượt cục bộ và không gọi API mạng (D-443 #18)", async () => {
    renderWithProviders(
      <SimulationSessionProvider courseId="c1" mode="guest">
        <LimitedAudioPlayer
          url="https://cdn.example/listening.mp3"
          lessonId="l1"
          questionId="que1"
          maxPlays={2}
          playsUsed={0}
          shareToken="guest-tok"
          t={t}
        />
      </SimulationSessionProvider>,
    );
    fireEvent.click(playBtn());
    await waitFor(() => expect(playSpy).toHaveBeenCalled());
    expect(fetch).not.toHaveBeenCalled();
    expect(screen.getByText(/audioPlaysLeft/)).toHaveTextContent('"left":1');
  });

  it("khách trial đếm lượt cục bộ và không gọi route audio-play", async () => {
    renderWithProviders(
      <SimulationSessionProvider courseId="c1" mode="trial">
        <LimitedAudioPlayer
          url="https://cdn.example/listening.mp3"
          lessonId="l1"
          questionId="que1"
          maxPlays={2}
          playsUsed={0}
          t={t}
        />
      </SimulationSessionProvider>,
    );
    fireEvent.click(playBtn());
    await waitFor(() => expect(playSpy).toHaveBeenCalled());
    const calls = (globalThis.fetch as unknown as ReturnType<typeof vi.fn>).mock.calls;
    expect(calls.some((call) => String(call[0]).includes("/quiz/audio-play"))).toBe(false);
    expect(screen.getByText(/audioPlaysLeft/)).toHaveTextContent('"left":1');
  });
});
