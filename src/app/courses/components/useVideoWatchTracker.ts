"use client";

import { useCallback, useEffect, useMemo, useRef } from "react";

export const WATCH_BEAT_MS = 15_000;
export const CONTINUOUS_STEP_SEC = 2;
const WATCH_PLAY_THROTTLE_MS = 3_000;

type WatchEvent = "play" | "beat" | "ended";

type SendOptions = { fromEnded?: boolean; keepalive?: boolean };

function makeSessionId(): string {
  const uuid = globalThis.crypto?.randomUUID?.();
  if (uuid) return uuid;
  return Date.now().toString(36) + Math.random().toString(36).slice(2);
}

export function useVideoWatchTracker({
  lessonId,
  enabled,
}: {
  lessonId: string;
  enabled: boolean;
}): {
  onTick(time: number, duration: number): void;
  onPlay(): void;
  onEnded(): void;
} {
  const lessonIdRef = useRef(lessonId);
  const enabledRef = useRef(enabled);
  lessonIdRef.current = lessonId;
  enabledRef.current = enabled;

  const sessionIdRef = useRef("");
  if (!sessionIdRef.current) sessionIdRef.current = makeSessionId();

  const markerRef = useRef(0);
  const lastTimeRef = useRef(0);
  const lastDurationRef = useRef(0);
  const playingRef = useRef(false);
  const lastSentAtRef = useRef(Date.now());
  const lastSentMarkerRef = useRef(0);
  const lastPlaySentAtRef = useRef(0);
  const endedFlagRef = useRef(false);

  const sendEvent = useCallback(
    (event: WatchEvent, opts: SendOptions = {}): Promise<Response | null> => {
      if (!enabledRef.current) return Promise.resolve(null);
      const body: Record<string, unknown> = {
        sessionId: sessionIdRef.current,
        event,
        position: markerRef.current,
        duration: lastDurationRef.current,
      };
      if (opts.fromEnded) body.fromEnded = true;
      lastSentMarkerRef.current = markerRef.current;
      lastSentAtRef.current = Date.now();
      return fetch(`/api/lessons/${lessonIdRef.current}/video-watch`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        keepalive: Boolean(opts.keepalive),
      }).catch(() => null);
    },
    [],
  );

  const onTick = useCallback(
    (time: number, duration: number) => {
      if (!Number.isFinite(time) || !Number.isFinite(duration)) return;
      if (duration > 0) lastDurationRef.current = duration;

      const step = time - markerRef.current;
      if (step > 0 && step <= CONTINUOUS_STEP_SEC) markerRef.current = time;

      const wasPlaying = playingRef.current;
      const nowPlaying = time > lastTimeRef.current;
      playingRef.current = nowPlaying;
      const now = Date.now();
      const hasProgress = markerRef.current > lastSentMarkerRef.current;
      if (hasProgress && nowPlaying && now - lastSentAtRef.current >= WATCH_BEAT_MS) {
        void sendEvent("beat");
      } else if (hasProgress && wasPlaying && !nowPlaying) {
        void sendEvent("beat");
      }
      lastTimeRef.current = time;
    },
    [sendEvent],
  );

  const onPlay = useCallback(() => {
    const fromEnded = endedFlagRef.current;
    endedFlagRef.current = false;
    const now = Date.now();
    if (!fromEnded && now - lastPlaySentAtRef.current < WATCH_PLAY_THROTTLE_MS) return;
    lastPlaySentAtRef.current = now;
    void sendEvent("play", { fromEnded })
      .then((res) => {
        if (!res?.ok) return;
        void (async () => {
          try {
            const json = await res.json();
            const max = json?.data?.maxWatchedSec;
            if (json?.success === true && typeof max === "number" && Number.isFinite(max)) {
              markerRef.current = Math.max(markerRef.current, max);
            }
          } catch {
            /* swallow */
          }
        })();
      })
      .catch(() => {});
  }, [sendEvent]);

  const onEnded = useCallback(() => {
    endedFlagRef.current = true;
    // Video ngắn có thể dừng ở ~98.9% vì mốc chỉ nhích theo nhịp ~400 ms và polling
    // dừng ngay khi ENDED; nếu mốc còn cách cuối ≤ 2 giây thì chốt luôn mốc cuối.
    const duration = lastDurationRef.current;
    const marker = markerRef.current;
    if (marker > 0 && duration > 0 && duration - marker <= CONTINUOUS_STEP_SEC) {
      markerRef.current = duration;
    }
    void sendEvent("ended");
  }, [sendEvent]);

  useEffect(() => {
    const sendKeepaliveBeat = () => {
      const marker = markerRef.current;
      if (enabledRef.current && marker > 0 && marker > lastSentMarkerRef.current) {
        void sendEvent("beat", { keepalive: true });
      }
    };
    const onPageHide = () => sendKeepaliveBeat();
    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") sendKeepaliveBeat();
    };
    window.addEventListener("pagehide", onPageHide);
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      window.removeEventListener("pagehide", onPageHide);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [sendEvent]);

  return useMemo(() => ({ onTick, onPlay, onEnded }), [onTick, onPlay, onEnded]);
}
