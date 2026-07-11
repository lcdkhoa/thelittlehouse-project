import { renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DeviceProvider, useDevice } from "./DeviceContext";

/**
 * DeviceContext — exposes isMobile from a MUI media query. jsdom has no
 * matchMedia, so we stub it (defaulting to desktop = not matching).
 */

function stubMatchMedia(matches: boolean) {
  vi.stubGlobal(
    "matchMedia",
    (query: string) =>
      ({
        matches,
        media: query,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        addListener: vi.fn(),
        removeListener: vi.fn(),
        dispatchEvent: vi.fn(),
        onchange: null,
      }) as unknown as MediaQueryList,
  );
}

const wrapper = ({ children }: { children: ReactNode }) => (
  <DeviceProvider>{children}</DeviceProvider>
);

beforeEach(() => {
  vi.unstubAllGlobals();
});

describe("DeviceContext", () => {
  it("throws when used outside a provider", () => {
    stubMatchMedia(false);
    expect(() => renderHook(() => useDevice())).toThrow(/within a DeviceProvider/);
  });

  it("reports desktop when the mobile query does not match", () => {
    stubMatchMedia(false);
    const { result } = renderHook(() => useDevice(), { wrapper });
    expect(result.current.isMobile).toBe(false);
  });

  it("reports mobile when the query matches", () => {
    stubMatchMedia(true);
    const { result } = renderHook(() => useDevice(), { wrapper });
    expect(result.current.isMobile).toBe(true);
  });
});
