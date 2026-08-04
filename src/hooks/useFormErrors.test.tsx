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

  /**
   * Spec §9b step 4: an unresolvable machine token must fall back to the CALLER's
   * contextual message ("Could not send the broadcast."), not the generic
   * "Invalid data." — the caller is the only one that knows which action failed.
   */
  describe("contextual fallbacks", () => {
    it("uses fallbacks.form for a tier-2 code it cannot translate", () => {
      const { result } = renderHook(() =>
        useFormErrors({ t, fallbacks: { form: "Could not send the broadcast." } }),
      );

      act(() => {
        result.current.applyError({ success: false, error: "ADMIN_GRANT_MONTHS_REQUIRED" }, 400);
      });

      expect(result.current.formError).toBe("Could not send the broadcast.");
    });

    it("uses fallbacks.form for the never-silent banner when a field is unlocatable", () => {
      const { result } = renderHook(() =>
        useFormErrors({ t, fallbacks: { form: "Could not save the plan." } }),
      );

      act(() => {
        result.current.applyError({
          success: false,
          error: "errors.validation",
          fields: { "planKeys.0": "errors.field.required" },
        });
      });

      expect(result.current.formError).toBe("Could not save the plan.");
    });

    it("uses fallbacks.system for a tier-3 body it cannot translate", () => {
      const onSystemError = vi.fn();
      const { result } = renderHook(() =>
        useFormErrors({ t, onSystemError, fallbacks: { system: "Could not revoke." } }),
      );

      act(() => {
        result.current.applyError({ success: false, error: "SOME_UNMAPPED_CODE" }, 500);
      });

      expect(onSystemError).toHaveBeenCalledWith("Could not revoke.");
    });

    it("uses fallbacks.system when the response body is not JSON", async () => {
      const onSystemError = vi.fn();
      const { result } = renderHook(() =>
        useFormErrors({ t, onSystemError, fallbacks: { system: "Could not revoke." } }),
      );

      await act(async () => {
        await result.current.submit(async () => new Response("<html>502</html>", { status: 502 }));
      });

      expect(onSystemError).toHaveBeenCalledWith("Could not revoke.");
    });

    /**
     * `errors.network` is a DIAGNOSIS, not a placeholder — "Connection error, please
     * try again" tells the user what to do; the caller's "Could not save" does not.
     * Only the generic placeholders get replaced by caller context.
     */
    it("keeps the network diagnosis rather than the caller fallback", async () => {
      const onSystemError = vi.fn();
      const { result } = renderHook(() =>
        useFormErrors({ t, onSystemError, fallbacks: { system: "Could not revoke." } }),
      );

      await act(async () => {
        await result.current.submit(async () => {
          throw new TypeError("Failed to fetch");
        });
      });

      expect(onSystemError).toHaveBeenCalledWith(t("errors.network"));
    });

    /**
     * Pressing Save twice and getting the SAME message back leaves `formError`
     * string-identical, so an effect keyed on it alone never re-fires — and a
     * user who has scrolled down to the Save button sees nothing happen. That is
     * exactly the silent failure the epic invariant forbids.
     */
    it("scrolls the banner again when the identical error repeats", async () => {
      const banner = document.createElement("div");
      banner.id = "field-form-error";
      const scrollIntoView = vi.fn();
      banner.scrollIntoView = scrollIntoView;
      document.body.append(banner);

      const { result } = renderHook(() => useFormErrors({ t }));

      act(() => {
        result.current.applyError({ success: false, error: "Slow down" }, 429);
      });
      await waitFor(() => expect(scrollIntoView).toHaveBeenCalledTimes(1));

      act(() => {
        result.current.applyError({ success: false, error: "Slow down" }, 429);
      });
      await waitFor(() => expect(scrollIntoView).toHaveBeenCalledTimes(2));
    });

    it("does not scroll the banner when there is no banner to show", async () => {
      const banner = document.createElement("div");
      banner.id = "field-form-error";
      const scrollIntoView = vi.fn();
      banner.scrollIntoView = scrollIntoView;
      const codeInput = document.createElement("input");
      codeInput.id = "field-code";
      document.body.append(banner, codeInput);

      const { result } = renderHook(() => useFormErrors({ t }));

      act(() => {
        result.current.applyError({ success: false, error: "errors.field.unique", field: "code" });
      });

      await waitFor(() => expect(result.current.fieldProps("code").error).toBe(true));
      expect(scrollIntoView).not.toHaveBeenCalled();
    });

    it("still preserves server prose over the caller fallback", () => {
      const { result } = renderHook(() =>
        useFormErrors({ t, fallbacks: { form: "Could not save." } }),
      );

      act(() => {
        result.current.applyError(
          { success: false, error: "Too many attempts, try again in 60s" },
          429,
        );
      });

      expect(result.current.formError).toBe("Too many attempts, try again in 60s");
    });

    /**
     * One component, several actions (PlansManager saves AND deletes through the
     * same hook) — the hook-level fallback cannot tell them apart, so each call
     * may override it.
     */
    it("lets a single submit call override the hook-level fallback", async () => {
      const { result } = renderHook(() => useFormErrors({ t, fallbacks: { form: "Save failed" } }));

      await act(async () => {
        await result.current.submit(
          async () => Response.json({ success: false, error: "PLAN_IN_USE" }, { status: 409 }),
          { fallbacks: { form: "Delete failed" } },
        );
      });

      expect(result.current.formError).toBe("Delete failed");
    });

    it("lets applyError override the hook-level fallback", () => {
      const { result } = renderHook(() => useFormErrors({ t, fallbacks: { form: "Save failed" } }));

      act(() => {
        result.current.applyError({ success: false, error: "PLAN_IN_USE" }, 409, {
          form: "Delete failed",
        });
      });

      expect(result.current.formError).toBe("Delete failed");
    });

    it("keeps the hook-level fallback when a call passes none", async () => {
      const { result } = renderHook(() => useFormErrors({ t, fallbacks: { form: "Save failed" } }));

      await act(async () => {
        await result.current.submit(async () =>
          Response.json({ success: false, error: "PLAN_IN_USE" }, { status: 409 }),
        );
      });

      expect(result.current.formError).toBe("Save failed");
    });

    it("falls back to the generic messages when no fallbacks are given", () => {
      const { result } = renderHook(() => useFormErrors({ t }));

      act(() => {
        result.current.applyError({ success: false, error: "ADMIN_GRANT_MONTHS_REQUIRED" }, 400);
      });

      expect(result.current.formError).toBe(t("errors.validation"));
    });
  });

  it("setFieldError paints a client-side field error (post-submit revalidate path)", () => {
    const { result } = renderHook(() => useFormErrors({ t }));

    act(() => result.current.setFieldError("code", "errors.field.unique"));

    expect(result.current.fieldProps("code").error).toBe(true);
  });
});
