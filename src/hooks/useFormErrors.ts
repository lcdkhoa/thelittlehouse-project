"use client";

import { useCallback, useState } from "react";
import type { Translator } from "@/i18n";
import { classifyApiError, type ApiErrorBody, type ParsedApiError } from "@/lib/api-error";
import { resolveFieldError } from "@/lib/resolve-field-error";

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

function focusFirstError(idPrefix: string, names: string[]) {
  const first = names[0];
  if (!first) return;
  const el = document.getElementById(fieldDomId(idPrefix, first));
  if (!el) return;
  if (typeof (el as HTMLElement).focus === "function") {
    (el as HTMLElement).focus();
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
        onSystemError?.(resolveFieldError(t, parsed.error));
        return;
      }

      if (parsed.tier === 1) {
        const next: Record<string, string> =
          parsed.fields ?? (parsed.field ? { [parsed.field]: parsed.error } : {});
        setFieldErrors(next);
        setFormError(null);
        const names = Object.keys(next);
        // Defer so the errored inputs exist in the DOM after this state commit.
        queueMicrotask(() => focusFirstError(idPrefix, names));
        return;
      }

      // tier 2 — form banner
      setFormError(resolveFieldError(t, parsed.error));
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
