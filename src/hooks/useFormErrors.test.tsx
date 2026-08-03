import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createTranslator } from "@/i18n";
import { useFormErrors } from "./useFormErrors";

/**
 * useFormErrors — shared client path for the 3-tier form-error model.
 * Asserts what the form observes (fieldProps, formError, snackbar callback),
 * not mock call counts.
 */

describe("useFormErrors", () => {
  const t = createTranslator("en");

  afterEach(() => {
    document.body.innerHTML = "";
    vi.restoreAllMocks();
  });

  it("fieldProps always returns an id, keeps the hint when there is no error, and swaps in the error message when there is", () => {
    const { result } = renderHook(() => useFormErrors({ t }));

    expect(result.current.fieldProps("minOrderAmount", "Leave blank if unlimited")).toEqual({
      id: "field-minOrderAmount",
      error: false,
      helperText: "Leave blank if unlimited",
    });

    act(() => {
      // Register the field the way a form render would, then apply the error.
      result.current.fieldProps("minOrderAmount", "Leave blank if unlimited");
      result.current.applyError({
        success: false,
        error: "errors.validation",
        fields: { minOrderAmount: "errors.field.unique" },
      });
    });

    const props = result.current.fieldProps("minOrderAmount", "Leave blank if unlimited");
    expect(props.id).toBe("field-minOrderAmount");
    expect(props.error).toBe(true);
    expect(props.helperText).not.toBe("Leave blank if unlimited");
    expect(props.helperText).not.toBe("errors.field.unique");
  });

  it("maps nested paths to a stable id (dots → dashes)", () => {
    const { result } = renderHook(() => useFormErrors({ t }));
    expect(result.current.fieldProps("options.0.text").id).toBe("field-options-0-text");
  });

  it("applies a single field error without setting formError (tier 1, no toast)", () => {
    const onSystemError = vi.fn();
    // The input a real form would have rendered — the error has somewhere to land,
    // so the banner must stay off (D-318 G3: located by DOM id, not a registry).
    const codeInput = document.createElement("input");
    codeInput.id = "field-code";
    document.body.append(codeInput);

    const { result } = renderHook(() => useFormErrors({ t, onSystemError }));

    act(() => {
      result.current.applyError({
        success: false,
        error: "errors.field.unique",
        field: "code",
      });
    });

    expect(result.current.formError).toBeNull();
    expect(result.current.fieldProps("code").error).toBe(true);
    expect(onSystemError).not.toHaveBeenCalled();
  });

  it("shows a form banner when no errored field is on the page (never silent)", () => {
    // The form rendered `planKeys`, but zod reports the array index `planKeys.0`,
    // which matches no input. Painting nothing AND showing nothing would leave
    // the user staring at an unchanged form after pressing Save.
    const group = document.createElement("div");
    group.id = "field-planKeys";
    document.body.append(group);

    const { result } = renderHook(() => useFormErrors({ t }));

    act(() => {
      result.current.applyError({
        success: false,
        error: "errors.validation",
        fields: { "planKeys.0": "errors.field.required" },
      });
    });

    expect(result.current.fieldProps("planKeys").error).toBe(false);
    expect(result.current.formError).toBeTruthy();
    expect(result.current.formError).not.toBe("errors.validation");
  });

  it("keeps matched field reds and still shows a banner when some names are unlocatable", () => {
    const codeInput = document.createElement("input");
    codeInput.id = "field-code";
    document.body.append(codeInput);

    const { result } = renderHook(() => useFormErrors({ t }));

    act(() => {
      result.current.applyError({
        success: false,
        error: "errors.validation",
        fields: {
          code: "errors.field.unique",
          "planKeys.0": "errors.field.required",
        },
      });
    });

    expect(result.current.fieldProps("code").error).toBe(true);
    expect(result.current.formError).toBeTruthy();
  });

  /**
   * D-318 G2/G3: a field can be rendered yet unlocatable when its control never
   * received the `id` (ModernDateTimePicker before G2). "Has a field name" is not
   * proof the error is visible — only a DOM hit is.
   */
  it("raises the banner when the errored control is rendered but carries no id", () => {
    // Rendered date field, but the control put no id on any node.
    const noIdControl = document.createElement("div");
    document.body.append(noIdControl);

    const { result } = renderHook(() => useFormErrors({ t }));

    act(() => {
      result.current.applyError({
        success: false,
        error: "errors.field.endsAtAfterStarts",
        field: "endsAt",
      });
    });

    expect(result.current.formError).toBeTruthy();
    expect(result.current.formError).not.toBe("errors.field.endsAtAfterStarts");
  });

  it("sets formError for tier-2 bodies and does not paint a field", () => {
    const { result } = renderHook(() => useFormErrors({ t }));

    act(() => {
      result.current.applyError({ success: false, error: "DISCOUNT_IN_USE" }, 409);
    });

    expect(result.current.formError).toBeTruthy();
    expect(result.current.fieldProps("code").error).toBe(false);
  });

  it("preserves user-facing server prose in the tier-2 form banner", () => {
    const { result } = renderHook(() => useFormErrors({ t }));

    act(() => {
      result.current.applyError(
        { success: false, error: "Too many attempts, try again in 60s" },
        429,
      );
    });

    expect(result.current.formError).toBe("Too many attempts, try again in 60s");
  });

  it("calls onSystemError for tier-3 (500) and does not set formError or field errors", () => {
    const onSystemError = vi.fn();
    const { result } = renderHook(() => useFormErrors({ t, onSystemError }));

    act(() => {
      result.current.applyError({ success: false, error: "errors.generic" }, 500);
    });

    expect(onSystemError).toHaveBeenCalledOnce();
    expect(result.current.formError).toBeNull();
    expect(result.current.fieldProps("code").error).toBe(false);
  });

  it("clearField removes only that field's error", () => {
    const { result } = renderHook(() => useFormErrors({ t }));

    act(() => {
      result.current.fieldProps("code");
      result.current.fieldProps("value");
      result.current.applyError({
        success: false,
        error: "errors.validation",
        fields: { code: "errors.field.unique", value: "errors.validation" },
      });
    });

    act(() => result.current.clearField("code"));

    expect(result.current.fieldProps("code").error).toBe(false);
    expect(result.current.fieldProps("value").error).toBe(true);
  });

  it("reset clears field errors and formError", () => {
    const { result } = renderHook(() => useFormErrors({ t }));

    act(() => {
      result.current.applyError({ success: false, error: "DISCOUNT_IN_USE" }, 409);
    });
    act(() => result.current.reset());

    expect(result.current.formError).toBeNull();
  });

  it("focuses the first errored field in DOM order and calls scrollIntoView", async () => {
    const { result } = renderHook(() => useFormErrors({ t }));

    // Append name before code so DOM order is name → code, while Object.keys
    // order from the payload is code → name (server issue order).
    const nameInput = document.createElement("input");
    nameInput.id = "field-name";
    const codeInput = document.createElement("input");
    codeInput.id = "field-code";
    document.body.append(nameInput, codeInput);

    const nameScroll = vi.fn();
    const codeScroll = vi.fn();
    nameInput.scrollIntoView = nameScroll;
    codeInput.scrollIntoView = codeScroll;

    act(() => {
      result.current.fieldProps("code");
      result.current.fieldProps("name");
      result.current.applyError({
        success: false,
        error: "errors.validation",
        fields: {
          code: "errors.field.unique",
          name: "errors.field.required",
        },
      });
    });

    await waitFor(() => {
      expect(document.activeElement).toBe(nameInput);
      expect(nameScroll).toHaveBeenCalled();
    });
    expect(codeScroll).not.toHaveBeenCalled();
  });

  it("submit returns data on success and resets errors", async () => {
    const { result } = renderHook(() => useFormErrors({ t }));

    act(() => {
      result.current.applyError({ success: false, error: "DISCOUNT_IN_USE" }, 409);
    });

    let outcome: Awaited<ReturnType<typeof result.current.submit<{ id: string }>>> | undefined;
    await act(async () => {
      outcome = await result.current.submit(async () =>
        Response.json({ success: true, data: { id: "d1" } }),
      );
    });

    expect(outcome).toEqual({ ok: true, data: { id: "d1" } });
    expect(result.current.formError).toBeNull();
  });

  it("submit applies a tier-1 API error and returns ok:false (no system toast)", async () => {
    const onSystemError = vi.fn();
    const { result } = renderHook(() => useFormErrors({ t, onSystemError }));

    act(() => {
      result.current.fieldProps("code");
    });

    let outcome: Awaited<ReturnType<typeof result.current.submit>> | undefined;
    await act(async () => {
      // Re-register inside the same turn as submit's applyParsed (renderHook
      // re-renders clear the set between acts).
      result.current.fieldProps("code");
      outcome = await result.current.submit(async () =>
        Response.json(
          { success: false, error: "errors.field.unique", field: "code" },
          { status: 409 },
        ),
      );
    });

    expect(outcome).toEqual({ ok: false });
    expect(result.current.fieldProps("code").error).toBe(true);
    expect(onSystemError).not.toHaveBeenCalled();
  });

  it("submit treats a thrown network error as tier 3", async () => {
    const onSystemError = vi.fn();
    const { result } = renderHook(() => useFormErrors({ t, onSystemError }));

    await act(async () => {
      await result.current.submit(async () => {
        throw new TypeError("Failed to fetch");
      });
    });

    expect(onSystemError).toHaveBeenCalledOnce();
  });

  it("submit treats a non-JSON response body as tier 3", async () => {
    const onSystemError = vi.fn();
    const { result } = renderHook(() => useFormErrors({ t, onSystemError }));

    await act(async () => {
      await result.current.submit(async () => {
        const res = new Response("not-json", { status: 500 });
        return res;
      });
    });

    expect(onSystemError).toHaveBeenCalledOnce();
  });

  it("setFieldError paints a client-side field error (post-submit revalidate path)", () => {
    const { result } = renderHook(() => useFormErrors({ t }));

    act(() => result.current.setFieldError("code", "errors.field.unique"));

    expect(result.current.fieldProps("code").error).toBe(true);
  });
});
