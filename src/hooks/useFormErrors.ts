"use client";

import { useCallback, useState } from "react";
import type { Translator } from "@/i18n";
import { classifyApiError, type ApiErrorBody, type ParsedApiError } from "@/lib/api-error";
import { resolveFieldError, serverErrorText } from "@/lib/resolve-field-error";

export type UseFormErrorsOptions = {
  t: Translator;
  /** Tier-3 system errors (500 / network / bad JSON). */
  onSystemError?: (message: string) => void;
  /** Prefix for generated field `id`s. Default `"field"`. */
  idPrefix?: string;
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
    .map((n) => document.getElementById(fieldDomId(idPrefix, n)))
    .filter((el): el is HTMLElement => el instanceof HTMLElement);

  elements.sort((a, b) => {
    const pos = a.compareDocumentPosition(b);
    if (pos & Node.DOCUMENT_POSITION_FOLLOWING) return -1;
    if (pos & Node.DOCUMENT_POSITION_PRECEDING) return 1;
    return 0;
  });

  return elements;
}

function focusFirstError(elements: HTMLElement[]) {
  const el = elements[0];
  if (!el) return;
  if (typeof el.focus === "function") {
    el.focus();
  }
  // jsdom (and some non-input wrappers) may lack scrollIntoView.
  if (typeof el.scrollIntoView === "function") {
    el.scrollIntoView({ behavior: "smooth", block: "center" });
  }
}

/**
 * Shared form-error state for the 3-tier model. Forms call `submit` / `applyError`
 * instead of writing `if (!res.ok) throw`. `fieldProps(name, hint?)` always
 * returns an `id` (MUI only wires aria-describedby when id is set).
 */
export function useFormErrors({ t, onSystemError, idPrefix = "field" }: UseFormErrorsOptions) {
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);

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
    (parsed: ParsedApiError) => {
      if (parsed.tier === 3) {
        onSystemError?.(serverErrorText(t, parsed.error, t("errors.generic")));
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
            : serverErrorText(t, parsed.error, t("errors.validation")),
        );
        // Defer focus until after this state commit so inputs reflect error UI.
        queueMicrotask(() => focusFirstError(located));
        return;
      }

      // tier 2 — form banner
      setFormError(serverErrorText(t, parsed.error, t("errors.validation")));
    },
    [idPrefix, onSystemError, t],
  );

  const applyError = useCallback(
    (body: ApiErrorBody | unknown, status = 400) => {
      applyParsed(classifyApiError(status, body));
    },
    [applyParsed],
  );

  const submit = useCallback(
    async <T = unknown>(action: () => Promise<Response>): Promise<SubmitResult<T>> => {
      try {
        const res = await action();
        let json: unknown = null;
        try {
          json = await res.json();
        } catch {
          onSystemError?.(resolveFieldError(t, "errors.generic"));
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

        applyParsed(classifyApiError(res.status, json));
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
    fieldErrors,
    submit,
    clearField,
    setFieldError,
    reset,
    applyError,
  };
}
