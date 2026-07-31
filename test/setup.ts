import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach, vi } from "vitest";

/**
 * Global test setup, loaded before every test file (see vitest.config.ts).
 *
 *  - Registers jest-dom matchers (`toBeInTheDocument`, `toHaveClass`, …).
 *  - Unmounts React trees after each test to keep the jsdom DOM clean.
 *  - Mocks Next.js navigation hooks so client components that call
 *    `useRouter()` / `usePathname()` render without an App Router provider.
 *    Override per-test with `vi.mocked(useRouter).mockReturnValue(...)`.
 *  - Polyfills `ResizeObserver`, which jsdom doesn't implement, so components
 *    that observe container size (e.g. MatchingField's connector layout)
 *    mount without throwing.
 *  - Polyfills `Element.prototype.scrollTo`, another jsdom gap: `ClientWrapper`
 *    resets its scroll box on route change, so ANY test that mounts it (not just
 *    ClientWrapper's own, which installs its own spy) would throw
 *    "scrollTo is not a function".
 */

afterEach(() => {
  cleanup();
});

if (typeof globalThis.ResizeObserver === "undefined") {
  globalThis.ResizeObserver = class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
}

if (typeof Element !== "undefined" && typeof Element.prototype.scrollTo !== "function") {
  Element.prototype.scrollTo = function scrollTo() {};
}

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    refresh: vi.fn(),
    back: vi.fn(),
    forward: vi.fn(),
    prefetch: vi.fn(),
  }),
  usePathname: vi.fn(() => "/"),
  useSearchParams: () => new URLSearchParams(),
  useParams: () => ({}),
  redirect: vi.fn(),
  notFound: vi.fn(),
}));
