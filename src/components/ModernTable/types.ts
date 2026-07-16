import type { ReactNode } from "react";
import type { SxProps, Theme } from "@mui/material";

/**
 * Column definition for ModernTable.
 *
 * Inspired by the CustomTable `Column` type from the 360f-port-control reference,
 * but simplified for the littlehouse project (no inline editing, no status/date
 * magic fields). Custom rendering is done via `renderFn`.
 */
export interface ModernTableColumn<T> {
  /** Field key in the data object. Used to auto-render `row[key]` when no `renderFn` is provided. */
  key: string;
  /** Header label displayed in the table head. */
  title: string;
  /** Optional column width, e.g. "15%", "200px". */
  width?: string;
  /** Optional text alignment. Defaults to "left". */
  align?: "left" | "center" | "right";
  /** Custom render function. Receives the full row and returns a ReactNode. */
  renderFn?: (row: T) => ReactNode;
}

/**
 * Props for the ModernTable component.
 *
 * Pagination is URL-driven (uses ModernPagination internally with Next.js Links),
 * matching the existing littlehouse server-side rendering pattern.
 */
export interface ModernTableProps<T> {
  /** Column definitions. */
  columns: ModernTableColumn<T>[];
  /** Row data array. */
  data: T[];
  /**
   * Unique key for each row — either a property name of T (e.g. "id")
   * or a function that extracts a unique string from each row.
   */
  rowKey: keyof T | ((row: T) => string);

  // ── Grouping (optional) ─────────────────────────────────────────────
  /**
   * Group rows under full-width section headers. Returns a group key per row;
   * consecutive rows sharing a key form one group (so pre-sort `data` by group).
   * Requires nothing else — falls back to showing the raw key as the header.
   */
  groupBy?: (row: T) => string;
  /** Custom render for a group's section-header row. Receives the key + its rows. */
  renderGroupHeader?: (groupKey: string, rows: T[]) => ReactNode;

  // ── Pagination (URL-driven; optional) ───────────────────────────────
  /**
   * Show the pager. Default true. Set false for short, fixed lists (e.g. a
   * settings matrix) — then `page`/`total`/`basePath` are not needed.
   */
  paginated?: boolean;
  /** Current page number (1-based). Required only when paginated. */
  page?: number;
  /** Total item count (not page count). Required only when paginated. */
  total?: number;
  /** Items per page. Defaults to `DEFAULT_PAGE_SIZE` (10). */
  pageSize?: number;
  /** Base route path for pagination links, e.g. "/admin/users". Required only when paginated. */
  basePath?: string;
  /** Extra query params to preserve across page links (exclude the page param). */
  params?: Record<string, string>;
  /**
   * Show a per-page dropdown with these sizes (e.g. `[10,20,50,100]`).
   * Omit to hide the selector. Import `PAGE_SIZE_OPTIONS` from constants for the default set.
   */
  pageSizeOptions?: readonly number[];

  // ── Optional features ───────────────────────────────────────────────
  /** Show loading skeleton rows instead of data. */
  loading?: boolean;
  /** Message shown when `data` is empty. */
  emptyMessage?: string;
  /** Callback when a row is clicked. Adds pointer cursor to rows. */
  onRowClick?: (row: T) => void;
  /** Stick the table header when scrolling. Defaults to false. */
  stickyHeader?: boolean;
  /**
   * Drop the table's own outer border / radius / background so it sits flush
   * inside a framed parent (e.g. `<ModernPanel bodyPadding={false}>`) without a
   * nested double border. Defaults to false (self-framed).
   */
  flush?: boolean;
  /** Extra sx overrides for the outer container Box. */
  sx?: SxProps<Theme>;
}
