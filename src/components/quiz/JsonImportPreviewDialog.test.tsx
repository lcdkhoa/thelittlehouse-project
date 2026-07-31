import { describe, expect, it, vi } from "vitest";
import userEvent from "@testing-library/user-event";
import { renderWithProviders, screen } from "../../../test/render";
import JsonImportPreviewDialog, {
  JSON_IMPORT_FILE_ERROR_CODES,
  type JsonImportReportView,
} from "./JsonImportPreviewDialog";

/**
 * The teacher's decision point for a JSON question import (D-248): invalid items
 * are skipped rather than fatal, so this dialog is what tells them WHAT was
 * skipped before anything is written. Both callers (question bank, lesson quiz)
 * hand it the same report and differ only in what confirm does.
 */

const report = (over: Partial<JsonImportReportView> = {}): JsonImportReportView => ({
  total: 3,
  validCount: 3,
  usesMedia: false,
  errors: [],
  warnings: [],
  ...over,
});

const props = {
  open: true,
  fileName: "de-thi.json",
  onCancel: vi.fn(),
  onConfirm: vi.fn(),
};

describe("JsonImportPreviewDialog", () => {
  it("renders nothing before a report exists, even when open", () => {
    const { container } = renderWithProviders(
      <JsonImportPreviewDialog {...props} report={null} />,
      { locale: "en" },
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("summarises the file and counts only the buckets that have entries", () => {
    renderWithProviders(<JsonImportPreviewDialog {...props} report={report()} />, { locale: "en" });
    expect(screen.getByText("Read 3 question(s) from de-thi.json")).toBeInTheDocument();
    expect(screen.getByText("✅ 3 valid")).toBeInTheDocument();
    expect(screen.queryByText(/skipped/)).not.toBeInTheDocument();
    expect(screen.queryByText(/note\(s\)/)).not.toBeInTheDocument();
  });

  it("lists each skipped and each noted item with its 1-based index and reason", () => {
    renderWithProviders(
      <JsonImportPreviewDialog
        {...props}
        report={report({
          total: 3,
          validCount: 1,
          errors: [{ index: 2, code: "MISSING_QUESTION" }],
          warnings: [{ index: 3, code: "UNKNOWN_FIELD", params: { field: "level" } }],
        })}
      />,
      { locale: "en" },
    );
    expect(screen.getByText("❌ 1 skipped")).toBeInTheDocument();
    expect(screen.getByText("⚠️ 1 note(s)")).toBeInTheDocument();
    expect(screen.getByText("Question 2 — The question text is missing.")).toBeInTheDocument();
    // Params reach the translation, so the teacher sees WHICH field was ignored.
    expect(
      screen.getByText('Question 3 — Ignored an unrecognised field: "level".'),
    ).toBeInTheDocument();
  });

  it("counts the confirm button by valid items, not by file size", async () => {
    const onConfirm = vi.fn();
    const u = userEvent.setup();
    renderWithProviders(
      <JsonImportPreviewDialog
        {...props}
        onConfirm={onConfirm}
        report={report({ total: 5, validCount: 2, errors: [{ index: 1, code: "INVALID_ITEM" }] })}
      />,
      { locale: "en" },
    );
    const confirm = screen.getByRole("button", { name: "Import 2 question(s)" });
    await u.click(confirm);
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it("blocks confirm and explains why when nothing in the file is usable", () => {
    renderWithProviders(
      <JsonImportPreviewDialog
        {...props}
        report={report({ validCount: 0, errors: [{ index: 1, code: "INVALID_ITEM" }] })}
      />,
      { locale: "en" },
    );
    expect(screen.getByRole("button", { name: /^Import 0 question/ })).toBeDisabled();
    expect(screen.getByText("No valid questions to import.")).toBeInTheDocument();
  });

  it("blocks both actions while the import is in flight (no double-commit)", () => {
    renderWithProviders(<JsonImportPreviewDialog {...props} report={report()} busy />, {
      locale: "en",
    });
    expect(screen.getByRole("button", { name: /^Import 3 question/ })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Cancel" })).toBeDisabled();
  });

  it("shows the caller's context note and the media caution only when asked", () => {
    const { unmount } = renderWithProviders(
      <JsonImportPreviewDialog {...props} report={report()} note="The bank will use 8 of 50." />,
      { locale: "en" },
    );
    expect(screen.getByText("The bank will use 8 of 50.")).toBeInTheDocument();
    expect(screen.queryByText(/needs a higher plan/)).not.toBeInTheDocument();
    unmount();

    renderWithProviders(
      <JsonImportPreviewDialog {...props} report={report({ usesMedia: true })} mediaWarning />,
      { locale: "en" },
    );
    // The gate is resolved on the OWNER's tier server-side; here it is only a
    // heads-up, so it must not block confirm.
    expect(screen.getByText(/needs a higher plan/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Import 3 question/ })).toBeEnabled();
  });

  it("cancels without importing", async () => {
    const onCancel = vi.fn();
    const onConfirm = vi.fn();
    const u = userEvent.setup();
    renderWithProviders(
      <JsonImportPreviewDialog
        {...props}
        onCancel={onCancel}
        onConfirm={onConfirm}
        report={report()}
      />,
      { locale: "en" },
    );
    await u.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onConfirm) /* nothing written on cancel */
      .not.toHaveBeenCalled();
  });

  it("exports every file-level code its callers translate directly", () => {
    // Callers map a failed response's `error` through this set; a code missing
    // here silently degrades to the generic "could not import" message.
    for (const code of [
      "MISSING_FILE",
      "EMPTY_FILE",
      "FILE_TOO_LARGE",
      "BAD_FILE_TYPE",
      "INVALID_JSON",
      "NOT_AN_ARRAY",
      "NO_QUESTIONS",
      "TOO_MANY_ITEMS",
      "NO_VALID_QUESTIONS",
    ]) {
      expect(JSON_IMPORT_FILE_ERROR_CODES.has(code)).toBe(true);
    }
    // Per-item codes are NOT file-level: they belong to the report list.
    expect(JSON_IMPORT_FILE_ERROR_CODES.has("MISSING_QUESTION")).toBe(false);
  });
});
