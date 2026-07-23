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

// Global next/headers mock: `getRequestTenant()` (via the withTenant/
// runRequestTenant boundary wrappers, P1c) calls `headers()`, which throws
// outside a real request. Override ONLY `headers` to return an empty Headers
// (→ no Host → root-tenant fallback in resolve.ts); keep `cookies` and the rest
// real via importOriginal. Per-test `vi.mock("next/headers", …)` still wins.
vi.mock("next/headers", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/headers")>()),
  headers: async () => new Headers(),
}));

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
