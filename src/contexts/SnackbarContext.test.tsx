import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it } from "vitest";
import { SnackbarProvider, useSnackbar } from "./SnackbarContext";

/**
 * SnackbarContext — app-wide transient feedback. Renders a single ModernSnackbar
 * and exposes success/error/info/warning helpers.
 */

const wrapper = ({ children }: { children: ReactNode }) => (
  <SnackbarProvider>{children}</SnackbarProvider>
);

describe("SnackbarContext", () => {
  it("throws when used outside a provider", () => {
    expect(() => renderHook(() => useSnackbar())).toThrow(/within SnackbarProvider/);
  });

  it("exposes the severity helpers", () => {
    const { result } = renderHook(() => useSnackbar(), { wrapper });
    for (const fn of ["show", "success", "error", "info", "warning"] as const) {
      expect(typeof result.current[fn]).toBe("function");
    }
  });

  it("shows a message without throwing", () => {
    const { result } = renderHook(() => useSnackbar(), { wrapper });
    expect(() => act(() => result.current.success("Đã lưu"))).not.toThrow();
  });
});
