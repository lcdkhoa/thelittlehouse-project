"use client";

import {
  Box,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
} from "@mui/material";
import { Fragment, type ReactNode } from "react";

import ModernPagination from "@/components/ModernPagination";

import {
  DEFAULT_PAGE_SIZE,
  DEFAULT_ROW_HEIGHT,
  PAGE_SIZE_OPTIONS,
  SKELETON_ROW_COUNT,
} from "./constants";
import type { ModernTableColumn, ModernTableProps } from "./types";

// ── Helpers ────────────────────────────────────────────────────────────

/** Extract a unique string key from a row using either a property name or a function. */
function getRowKey<T>(row: T, rowKey: ModernTableProps<T>["rowKey"]): string {
  if (typeof rowKey === "function") return rowKey(row);
  return String(row[rowKey]);
}

/** Render a single cell value — use `renderFn` when provided, otherwise auto-render `row[key]`. */
function renderCellValue<T>(row: T, column: ModernTableColumn<T>): ReactNode {
  if (column.renderFn) return column.renderFn(row);
  const value = (row as Record<string, unknown>)[column.key];
  if (value === null || value === undefined) return "—";
  return String(value);
}

// ── Component ──────────────────────────────────────────────────────────

/**
 * ModernTable — a generic, reusable table component with built-in
 * URL-driven pagination, loading skeletons, empty state, and row click
 * support. Column rendering is configured declaratively via the
 * `columns` prop (with optional `renderFn` for custom cell content).
 *
 * Inspired by the CustomTable component from 360f-port-control, but
 * adapted for the littlehouse Next.js/MUI stack with server-side
 * pagination via `ModernPagination`.
 *
 * @example
 * ```tsx
 * <ModernTable
 *   columns={[
 *     { key: "name", title: "Name" },
 *     { key: "role", title: "Role", renderFn: (row) => <Chip label={row.role} /> },
 *   ]}
 *   data={users}
 *   rowKey="id"
 *   page={1}
 *   total={100}
 *   basePath="/admin/users"
 *   onRowClick={(u) => router.push(`/admin/users/${u.id}`)}
 * />
 * ```
 */
export default function ModernTable<T>({
  columns,
  data,
  rowKey,
  groupBy,
  renderGroupHeader,
  paginated = true,
  page,
  total,
  pageSize = DEFAULT_PAGE_SIZE,
  basePath,
  params,
  pageSizeOptions = PAGE_SIZE_OPTIONS,
  loading = false,
  emptyMessage,
  onRowClick,
  stickyHeader = false,
  sx,
}: ModernTableProps<T>) {
  // ── Loading state ──────────────────────────────────────────────────
  if (loading) {
    return (
      <Box sx={sx}>
        <Box
          sx={{
            border: "1px solid",
            borderColor: "divider",
            borderRadius: 1,
            overflowX: "auto",
            backgroundColor: (theme) => theme.palette.table.rowBg,
          }}
        >
          <Table size="small">
            <TableHead>
              <TableRow>
                {columns.map((col) => (
                  <TableCell
                    key={col.key}
                    align={col.align ?? "left"}
                    sx={{
                      fontWeight: 600,
                      width: col.width,
                      backgroundColor: (theme) => theme.palette.table.headerBg,
                      color: (theme) => theme.palette.table.headerText,
                    }}
                  >
                    {col.title}
                  </TableCell>
                ))}
              </TableRow>
            </TableHead>
            <TableBody>
              {Array.from({ length: SKELETON_ROW_COUNT }).map((_, rowIdx) => (
                <TableRow key={rowIdx} sx={{ height: DEFAULT_ROW_HEIGHT }}>
                  {columns.map((col) => (
                    <TableCell
                      key={col.key}
                      sx={{
                        borderBottom: rowIdx === SKELETON_ROW_COUNT - 1 ? "none" : "1px solid",
                        borderColor: "divider",
                      }}
                    >
                      <Skeleton variant="rounded" width="80%" height={20} />
                    </TableCell>
                  ))}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Box>
      </Box>
    );
  }

  // ── Empty state ────────────────────────────────────────────────────
  if (!data || data.length === 0) {
    return (
      <Box sx={sx}>
        <Box
          sx={{
            border: "1px solid",
            borderColor: "divider",
            borderRadius: 1,
            overflowX: "auto",
            backgroundColor: (theme) => theme.palette.table.rowBg,
          }}
        >
          <Table size="small">
            <TableHead>
              <TableRow>
                {columns.map((col) => (
                  <TableCell
                    key={col.key}
                    align={col.align ?? "left"}
                    sx={{
                      fontWeight: 600,
                      width: col.width,
                      backgroundColor: (theme) => theme.palette.table.headerBg,
                      color: (theme) => theme.palette.table.headerText,
                    }}
                  >
                    {col.title}
                  </TableCell>
                ))}
              </TableRow>
            </TableHead>
            <TableBody>
              <TableRow>
                <TableCell colSpan={columns.length}>
                  <Typography variant="body2" color="text.secondary" sx={{ py: 2 }}>
                    {emptyMessage ?? "No data available."}
                  </Typography>
                </TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </Box>
      </Box>
    );
  }

  // ── Data table ─────────────────────────────────────────────────────
  // A single data row (shared by the flat and grouped renderers). `isLast`
  // drops the bottom border on the final row for a clean table edge.
  const renderRow = (row: T, isLast: boolean) => (
    <TableRow
      key={getRowKey(row, rowKey)}
      hover
      onClick={onRowClick ? () => onRowClick(row) : undefined}
      // Keyboard access for clickable rows: focusable + Enter/Space activate,
      // matching the pointer affordance.
      tabIndex={onRowClick ? 0 : undefined}
      onKeyDown={
        onRowClick
          ? (e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onRowClick(row);
              }
            }
          : undefined
      }
      sx={{ height: DEFAULT_ROW_HEIGHT, ...(onRowClick ? { cursor: "pointer" } : {}) }}
    >
      {columns.map((col) => (
        <TableCell
          key={col.key}
          align={col.align ?? "left"}
          sx={{
            borderBottom: isLast ? "none" : "1px solid",
            borderColor: "divider",
          }}
        >
          {renderCellValue(row, col)}
        </TableCell>
      ))}
    </TableRow>
  );

  // Fold rows into consecutive groups (caller pre-sorts by group key).
  const groups = groupBy
    ? data.reduce<{ key: string; rows: T[] }[]>((acc, row) => {
        const key = groupBy(row);
        const last = acc[acc.length - 1];
        if (last && last.key === key) last.rows.push(row);
        else acc.push({ key, rows: [row] });
        return acc;
      }, [])
    : null;

  const showPager = paginated && basePath != null;

  return (
    <Box sx={sx}>
      <TableContainer
        sx={{
          border: "1px solid",
          borderColor: "divider",
          borderRadius: 1.5,
          overflowX: "auto",
          backgroundColor: (theme) => theme.palette.table.rowBg,
        }}
      >
        <Table size="small" stickyHeader={stickyHeader} sx={{ fontVariantNumeric: "tabular-nums" }}>
          <TableHead>
            <TableRow>
              {columns.map((col) => (
                <TableCell
                  key={col.key}
                  align={col.align ?? "left"}
                  sx={{
                    fontWeight: 700,
                    textTransform: "uppercase",
                    letterSpacing: 0.4,
                    fontSize: "0.72rem",
                    width: col.width,
                    backgroundColor: (theme) => theme.palette.table.headerBg,
                    color: (theme) => theme.palette.table.headerText,
                  }}
                >
                  {col.title}
                </TableCell>
              ))}
            </TableRow>
          </TableHead>
          <TableBody>
            {groups
              ? (() => {
                  let seen = 0;
                  return groups.map((group) => (
                    <Fragment key={`group-${group.key}`}>
                      <TableRow>
                        <TableCell
                          colSpan={columns.length}
                          sx={{
                            backgroundColor: "action.hover",
                            fontWeight: 700,
                            textTransform: "uppercase",
                            letterSpacing: 0.5,
                            fontSize: "0.72rem",
                            color: "text.secondary",
                            py: 0.75,
                            borderBottom: "1px solid",
                            borderColor: "divider",
                          }}
                        >
                          {renderGroupHeader ? renderGroupHeader(group.key, group.rows) : group.key}
                        </TableCell>
                      </TableRow>
                      {group.rows.map((row) => renderRow(row, ++seen === data.length))}
                    </Fragment>
                  ));
                })()
              : data.map((row, rowIdx) => renderRow(row, rowIdx === data.length - 1))}
          </TableBody>
        </Table>
      </TableContainer>

      {showPager && (
        <Box sx={{ mt: 2 }}>
          <ModernPagination
            page={page ?? 1}
            pageSize={pageSize}
            total={total ?? data.length}
            basePath={basePath}
            params={params}
            pageSizeOptions={pageSizeOptions}
            defaultPageSize={DEFAULT_PAGE_SIZE}
          />
        </Box>
      )}
    </Box>
  );
}

export type { ModernTableColumn, ModernTableProps } from "./types";
export { parsePageSize } from "./constants";
