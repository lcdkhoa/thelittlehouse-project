import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  AUTOSAVE_DEFAULT_ENABLED,
  AUTOSAVE_DEFAULT_INTERVAL,
  AUTOSAVE_ENABLED_KEY,
  AUTOSAVE_INTERVAL_KEY,
  AUTOSAVE_MAX_INTERVAL,
  AUTOSAVE_MIN_INTERVAL,
  clampInterval,
  readAutosavePref,
  writeAutosavePref,
} from "./autosave-pref";

// Node env: there is no `window`. The module guards on `typeof window` and reads
// `window.localStorage`, so we stub a whole `window` carrying a Map-backed
// localStorage for the get/set roundtrip tests.
function makeFakeStorage() {
  const store = new Map<string, string>();
  return {
    getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
    setItem: (k: string, v: string) => void store.set(k, String(v)),
    removeItem: (k: string) => void store.delete(k),
    clear: () => store.clear(),
    _store: store,
  };
}

describe("clampInterval", () => {
  it("returns the default for non-finite input (NaN / Infinity)", () => {
    expect(clampInterval(Number.NaN)).toBe(AUTOSAVE_DEFAULT_INTERVAL);
    expect(clampInterval(Infinity)).toBe(AUTOSAVE_DEFAULT_INTERVAL);
    expect(clampInterval(-Infinity)).toBe(AUTOSAVE_DEFAULT_INTERVAL);
  });

  it("raises values below the minimum up to the min", () => {
    expect(clampInterval(0)).toBe(AUTOSAVE_MIN_INTERVAL);
    expect(clampInterval(AUTOSAVE_MIN_INTERVAL - 1)).toBe(AUTOSAVE_MIN_INTERVAL);
    expect(clampInterval(-100)).toBe(AUTOSAVE_MIN_INTERVAL);
  });

  it("caps values above the maximum down to the max", () => {
    expect(clampInterval(AUTOSAVE_MAX_INTERVAL + 1)).toBe(AUTOSAVE_MAX_INTERVAL);
    expect(clampInterval(100000)).toBe(AUTOSAVE_MAX_INTERVAL);
  });

  it("passes through and rounds an in-range value", () => {
    expect(clampInterval(120)).toBe(120);
    expect(clampInterval(120.4)).toBe(120);
    expect(clampInterval(120.6)).toBe(121);
  });

  it("keeps the exact boundaries", () => {
    expect(clampInterval(AUTOSAVE_MIN_INTERVAL)).toBe(AUTOSAVE_MIN_INTERVAL);
    expect(clampInterval(AUTOSAVE_MAX_INTERVAL)).toBe(AUTOSAVE_MAX_INTERVAL);
  });
});

describe("readAutosavePref / writeAutosavePref (stubbed window.localStorage)", () => {
  let storage: ReturnType<typeof makeFakeStorage>;

  beforeEach(() => {
    storage = makeFakeStorage();
    vi.stubGlobal("window", { localStorage: storage });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("returns defaults when nothing is stored", () => {
    expect(readAutosavePref()).toEqual({
      enabled: AUTOSAVE_DEFAULT_ENABLED,
      intervalSec: AUTOSAVE_DEFAULT_INTERVAL,
    });
  });

  it("roundtrips a written preference", () => {
    writeAutosavePref({ enabled: true, intervalSec: 60 });
    expect(storage.getItem(AUTOSAVE_ENABLED_KEY)).toBe("true");
    expect(storage.getItem(AUTOSAVE_INTERVAL_KEY)).toBe("60");
    expect(readAutosavePref()).toEqual({ enabled: true, intervalSec: 60 });
  });

  it("clamps the interval on write", () => {
    writeAutosavePref({ enabled: false, intervalSec: 100000 });
    expect(storage.getItem(AUTOSAVE_INTERVAL_KEY)).toBe(String(AUTOSAVE_MAX_INTERVAL));
    expect(readAutosavePref().intervalSec).toBe(AUTOSAVE_MAX_INTERVAL);
  });

  it("treats only the exact string \"true\" as enabled", () => {
    storage.setItem(AUTOSAVE_ENABLED_KEY, "yes");
    expect(readAutosavePref().enabled).toBe(false);
    storage.setItem(AUTOSAVE_ENABLED_KEY, "true");
    expect(readAutosavePref().enabled).toBe(true);
  });

  it("clamps a stored out-of-range / garbage interval on read", () => {
    storage.setItem(AUTOSAVE_INTERVAL_KEY, "1"); // below min
    expect(readAutosavePref().intervalSec).toBe(AUTOSAVE_MIN_INTERVAL);
    storage.setItem(AUTOSAVE_INTERVAL_KEY, "not-a-number"); // NaN → default
    expect(readAutosavePref().intervalSec).toBe(AUTOSAVE_DEFAULT_INTERVAL);
  });
});

describe("readAutosavePref / writeAutosavePref on the server (no window)", () => {
  it("returns defaults and is a no-op when window is undefined", () => {
    // No window stubbed → typeof window === "undefined" branch.
    expect(readAutosavePref()).toEqual({
      enabled: AUTOSAVE_DEFAULT_ENABLED,
      intervalSec: AUTOSAVE_DEFAULT_INTERVAL,
    });
    expect(() => writeAutosavePref({ enabled: true, intervalSec: 60 })).not.toThrow();
  });
});
