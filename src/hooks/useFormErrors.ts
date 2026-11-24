"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Translator } from "@/i18n";
import { classifyApiError, type ApiErrorBody, type ParsedApiError } from "@/lib/api-error";
import { resolveFieldError, serverErrorText } from "@/lib/resolve-field-error";

export type ErrorFallbacks = { form?: string; system?: string };

export type UseFormErrorsOptions = {
  t: Translator;
  /** Tier-3 system errors (500 / network / bad JSON). */
  onSystemError?: (message: string) => void;
  /** Prefix for generated field `id`s. Default `"field"`. */
  idPrefix?: string;
  /**
   * Contextual last resort when the server sends a machine token this build
   * cannot translate (spec §9b step 4). The caller is the only one that knows
   * WHICH action failed, so "Could not send the broadcast." beats the generic
   * "Invalid data." — pass the surface's own message here.
   *
   * Replaces only the generic PLACEHOLDERS (`errors.validation`,
   * `errors.generic`). `errors.network` is a diagnosis, not a placeholder — it
   * tells the user what to do about it, so it is never swapped out.
   * Omit to keep the pre-D-321 generic behaviour. A component whose actions
   * differ ("could not save" vs "could not delete") overrides this per call —
   * `submit(fn, { fallbacks })` / `applyError(body, status, fallbacks)`.
   */
  fallbacks?: ErrorFallbacks;
};

export type FieldProps = {
  id: string;
  error: boolean;
  helperText: string | undefined;
};

export type SubmitOk<T> = { ok: true; data: T };
export type SubmitFail = { ok: false };
export type SubmitResult<T> = SubmitOk<T> | SubmitFail;

function fieldDomId(idPrefix: string, name: string): string {
  return `${idPrefix}-${name.replace(/\./g, "-")}`;
}

/**
 * Elements actually on the page for the given field names, in **document order**
 * (not Object.keys order — server issue order can put a later input first, and
 * jumping past an earlier red field is confusing on long forms).
 *
 * A name yields nothing when the field is not rendered (conditional field such
 * as `code` while kind === "AUTO") or when its control never received the `id`.
 * Both cases mean the error has nowhere visible to land, so the caller must fall
 * back to the form banner — see the invariant in `applyParsed`.
 */
function locateFields(idPrefix: string, names: string[]): HTMLElement[] {
  const elements = names
    .map((n) => {
      const el = document.getElementById(fieldDomId(idPrefix, n));
      if (el) return el;
      const kebab = n.replace(/([a-z0-9])([A-Z])/g, "$1-$2").toLowerCase();
      return document.getElementById(fieldDomId(idPrefix, kebab));
    })
    .filter((el): el is HTMLElement => el instanceof HTMLElement);

  elements.sort((a, b) => {
    const pos = a.compareDocumentPosition(b);
    if (pos & Node.DOCUMENT_POSITION_FOLLOWING) return -1;
    if (pos & Node.DOCUMENT_POSITION_PRECEDING) return 1;
    return 0;
  });

  return elements;
}

/**
 * Keys that say "something is wrong" and nothing more. They translate fine, so
 * `serverErrorText` would happily return them — but when the caller supplied a
 * contextual message ("Could not send the broadcast.") that message is strictly
 * more useful, so a placeholder yields to it. Anything else (a real per-field
 * key, a translatable domain code, server prose) still wins over the fallback.
 */
const PLACEHOLDER_ERRORS = new Set(["errors.validation", "errors.generic"]);

function contextualText(
  t: Translator,
  raw: string,
  fallback: string | undefined,
  generic: string,
): string {
  if (fallback === undefined) return serverErrorText(t, raw, generic);
  if (PLACEHOLDER_ERRORS.has(raw)) return fallback;
  return serverErrorText(t, raw, fallback);
}

function scrollTo(el: Element | null | undefined) {
  // jsdom (and some non-input wrappers) may lack scrollIntoView.
  if (el && typeof (el as HTMLElement).scrollIntoView === "function") {
    (el as HTMLElement).scrollIntoView({ behavior: "smooth", block: "center" });
  }
}

function focusFirstError(elements: HTMLElement[]) {
  const el = elements[0];
  if (!el) return;
  if (typeof el.focus === "function") {
    el.focus();
  }
  scrollTo(el);
}

/**
 * A tier-2 banner has no input to focus, so on a long surface (the plans matrix,
 * the orders table) it could be set far above the viewport and never seen —
 * silent in practice. Located by DOM id for the same reason field errors are:
 * the banner is rendered by the caller, and a render-phase registry is the thing
 * D-319 removed. Forms opt in by spreading `formErrorProps` onto their banner;
 * one that does not simply gets no scroll.
 */
function scrollBanner(idPrefix: string) {
  scrollTo(document.getElementById(`${idPrefix}-form-error`));
}

/**
 * Shared form-error state for the 3-tier model. Forms call `submit` / `applyError`
 * instead of writing `if (!res.ok) throw`. `fieldProps(name, hint?)` always
 * returns an `id` (MUI only wires aria-describedby when id is set).
 */
export function useFormErrors({
  t,
  onSystemError,
  idPrefix = "field",
  fallbacks,
}: UseFormErrorsOptions) {
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);

  // Read through refs so a caller passing an inline object literal (the common
  // case) does not invalidate every callback on each render.
  const fallbackFormRef = useRef(fallbacks?.form);
  const fallbackSystemRef = useRef(fallbacks?.system);
  fallbackFormRef.current = fallbacks?.form;
  fallbackSystemRef.current = fallbacks?.system;

  /**
   * Bumped whenever a banner is raised; the scroll effect keys on THIS, not on
   * `formError`. Pressing Save twice and getting the same message back leaves
   * the string identical, so an effect keyed on the message alone would not
   * re-fire — and a user who scrolled down to the button would see nothing
   * happen at all. Set in the same handler as `setFormError`, so React batches
   * both into one render.
   *
   * Unlike the inputs, the banner does NOT exist yet at `applyParsed` time — it
   * is created by this very update — so it can only be found after React
   * commits. This is the one place the "reading the DOM here is safe" note in
   * §9b does not apply.
   */
  const [bannerTick, setBannerTick] = useState(0);

  useEffect(() => {
    if (bannerTick === 0) return;
    scrollBanner(idPrefix);
  }, [bannerTick, idPrefix]);

  const reset = useCallback(() => {
    setFieldErrors({});
    setFormError(null);
  }, []);

  const clearField = useCallback((name: string) => {
    setFieldErrors((prev) => {
      if (!(name in prev)) return prev;
      const next = { ...prev };
      delete next[name];
      return next;
    });
  }, []);

  const setFieldError = useCallback((name: string, key: string) => {
    setFieldErrors((prev) => ({ ...prev, [name]: key }));
  }, []);

  const fieldProps = useCallback(
    (name: string, hint?: string): FieldProps => {
      const key = fieldErrors[name];
      const hasError = Boolean(key);
      return {
        id: fieldDomId(idPrefix, name),
        error: hasError,
        helperText: hasError ? resolveFieldError(t, key) : hint,
      };
    },
    [fieldErrors, idPrefix, t],
  );

  const applyParsed = useCallback(
    (parsed: ParsedApiError, override?: ErrorFallbacks) => {
      const formFallback = override?.form ?? fallbackFormRef.current;
      const systemFallback = override?.system ?? fallbackSystemRef.current;

      if (parsed.tier === 3) {
        onSystemError?.(contextualText(t, parsed.error, systemFallback, t("errors.generic")));
        return;
      }

      if (parsed.tier === 1) {
        const next: Record<string, string> =
          parsed.fields ?? (parsed.field ? { [parsed.field]: parsed.error } : {});
        const names = Object.keys(next);
        setFieldErrors(next);
        // INVARIANT: never leave an API error with no UI signal.
        // "Has a field" is not enough — the field must be findable on the page.
        // A name that is conditionally hidden, or whose control never received
        // the `id`, would paint nothing, so anything unlocated also raises the
        // banner. Reading the DOM here is safe: it still reflects the previous
        // commit, and those inputs are already mounted (only their red state is
        // pending). Deliberately NOT a render-phase registry — writing a ref
        // during render breaks under a restarted/discarded concurrent render,
        // and silently empties if a form ever memoizes its field subtree.
        const located = locateFields(idPrefix, names);
        setFormError(
          located.length === names.length
            ? null
            : contextualText(t, parsed.error, formFallback, t("errors.validation")),
        );
        // Defer focus until after this state commit so inputs reflect error UI.
        // A red field wins over the banner: it is the more specific target, and
        // the banner sits above it anyway.
        if (located.length > 0) queueMicrotask(() => focusFirstError(located));
        else setBannerTick((n) => n + 1);
        return;
      }

      // tier 2 — form banner
      setFormError(contextualText(t, parsed.error, formFallback, t("errors.validation")));
      setBannerTick((n) => n + 1);
    },
    [idPrefix, onSystemError, t],
  );

  const applyError = useCallback(
    (body: ApiErrorBody | unknown, status = 400, fallbacks?: ErrorFallbacks) => {
      applyParsed(classifyApiError(status, body), fallbacks);
    },
    [applyParsed],
  );

  const submit = useCallback(
    async <T = unknown>(
      action: () => Promise<Response>,
      opts?: { fallbacks?: ErrorFallbacks },
    ): Promise<SubmitResult<T>> => {
      try {
        const res = await action();
        let json: unknown = null;
        try {
          json = await res.json();
        } catch {
          // Unparseable body — nothing came back to say what went wrong, so the
          // caller's context is all we have.
          onSystemError?.(
            opts?.fallbacks?.system ??
              fallbackSystemRef.current ??
              resolveFieldError(t, "errors.generic"),
          );
          return { ok: false };
        }

        if (
          res.ok &&
          json &&
          typeof json === "object" &&
          (json as { success?: boolean }).success === true
        ) {
          reset();
          return { ok: true, data: (json as { data: T }).data };
        }

        applyParsed(classifyApiError(res.status, json), opts?.fallbacks);
        return { ok: false };
      } catch {
        onSystemError?.(resolveFieldError(t, "errors.network"));
        return { ok: false };
      }
    },
    [applyParsed, onSystemError, reset, t],
  );

  return {
    fieldProps,
    formError,
    /** Spread onto the tier-2 banner so the hook can scroll it into view. */
    formErrorProps: { id: `${idPrefix}-form-error` },
    fieldErrors,
    submit,
    clearField,
    setFieldError,
    reset,
    applyError,
  };
}
