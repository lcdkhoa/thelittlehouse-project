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
import type { ReactNode } from "react";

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
            borderRadius: 2,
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
            borderRadius: 2,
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
  return (
    <Box sx={sx}>
      <TableContainer
        sx={{
          border: "1px solid",
          borderColor: "divider",
          borderRadius: 2,
          overflowX: "auto",
          backgroundColor: (theme) => theme.palette.table.rowBg,
        }}
      >
        <Table size="small" stickyHeader={stickyHeader}>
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
            {data.map((row, rowIdx) => (
              <TableRow
                key={getRowKey(row, rowKey)}
                hover
                onClick={onRowClick ? () => onRowClick(row) : undefined}
                // Keyboard access for clickable rows: focusable + Enter/Space
                // activate, matching the pointer affordance.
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
                sx={{
                  height: DEFAULT_ROW_HEIGHT,
                  ...(onRowClick ? { cursor: "pointer" } : {}),
                }}
              >
                {columns.map((col) => (
                  <TableCell
                    key={col.key}
                    align={col.align ?? "left"}
                    sx={{
                      borderBottom: rowIdx === data.length - 1 ? "none" : "1px solid",
                      borderColor: "divider",
                    }}
                  >
                    {renderCellValue(row, col)}
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>

      <Box sx={{ mt: 2 }}>
        <ModernPagination
          page={page}
          pageSize={pageSize}
          total={total}
          basePath={basePath}
          params={params}
          pageSizeOptions={pageSizeOptions}
          defaultPageSize={DEFAULT_PAGE_SIZE}
        />
      </Box>
    </Box>
  );
}

export type { ModernTableColumn, ModernTableProps } from "./types";
export { parsePageSize } from "./constants";
