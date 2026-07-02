// Per-user autosave preference for the lesson editors (reading + quiz/video
// questions). Stored in localStorage — autosave cadence is a personal authoring
// habit, applied across all lessons, not lesson content. The control surfaces in
// the lesson "Thông tin bài học" drawer. See decision D-90.

export const AUTOSAVE_ENABLED_KEY = "autosave_enabled";
export const AUTOSAVE_INTERVAL_KEY = "autosave_interval_sec";

export const AUTOSAVE_DEFAULT_ENABLED = false;
export const AUTOSAVE_DEFAULT_INTERVAL = 300; // seconds
export const AUTOSAVE_MIN_INTERVAL = 3;
export const AUTOSAVE_MAX_INTERVAL = 900;

export interface AutosavePref {
  enabled: boolean;
  intervalSec: number;
}

/** Clamp an interval (seconds) into the allowed range, falling back to default. */
export function clampInterval(n: number): number {
  if (!Number.isFinite(n)) return AUTOSAVE_DEFAULT_INTERVAL;
  return Math.min(AUTOSAVE_MAX_INTERVAL, Math.max(AUTOSAVE_MIN_INTERVAL, Math.round(n)));
}

/** Read the saved preference (client-only; returns defaults on the server). */
export function readAutosavePref(): AutosavePref {
  if (typeof window === "undefined") {
    return { enabled: AUTOSAVE_DEFAULT_ENABLED, intervalSec: AUTOSAVE_DEFAULT_INTERVAL };
  }
  const enabledRaw = window.localStorage.getItem(AUTOSAVE_ENABLED_KEY);
  const intervalRaw = window.localStorage.getItem(AUTOSAVE_INTERVAL_KEY);
  return {
    enabled: enabledRaw === null ? AUTOSAVE_DEFAULT_ENABLED : enabledRaw === "true",
    intervalSec:
      intervalRaw === null ? AUTOSAVE_DEFAULT_INTERVAL : clampInterval(Number(intervalRaw)),
  };
}

/** Persist the preference (client-only). */
export function writeAutosavePref(pref: AutosavePref): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(AUTOSAVE_ENABLED_KEY, String(pref.enabled));
  window.localStorage.setItem(AUTOSAVE_INTERVAL_KEY, String(clampInterval(pref.intervalSec)));
}
