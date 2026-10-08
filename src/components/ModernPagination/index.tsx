"use client";

import { MenuItem, Pagination, PaginationItem, Stack, TextField, Typography } from "@mui/material";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslation } from "@/contexts/LocaleContext";

interface ModernPaginationProps {
  /** Current page, 1-based. */
  page: number;
  pageSize: number;
  /** Total item count (not page count). */
  total: number;
  /** Route the pager links to, e.g. "/teach/students". */
  basePath: string;
  /** Current query params to preserve on every page link (exclude the page param). */
  params?: Record<string, string>;
  /** Name of the page query param. Default "page". */
  pageParam?: string;
  /** Name of the page-size query param. Default "pageSize". */
  pageSizeParam?: string;
  /** Hide the "x–y / z" count caption. */
  hideLabel?: boolean;
  /**
   * Show a per-page dropdown with these options (e.g. `[10,20,50,100]`).
   * Omit or pass an empty array to hide the selector.
   */
  pageSizeOptions?: readonly number[];
  /** The default page size — when selected the param is omitted from the URL. */
  defaultPageSize?: number;
  /**
   * Forwarded to every page `<Link>`. Default (omitted) keeps Next's behaviour. Pass
   * `false` when the list is not at the top of the page — e.g. two paged panels on one
   * page — otherwise Next pulls the page up and the list the reader just paged leaves
   * the screen (measured D-418: inbox top at y=970 in a 900px viewport).
   */
  scroll?: boolean;
}

/**
 * Shared, **server-side** pager — the standard for every list page (see
 * docs/design_philosophy.md §7.2). It is URL-driven: each page is a real
 * `<Link>` that re-runs the server query, preserving the other query params
 * (search, filters). Props are all serializable so it can be rendered directly
 * from a Server Component. Page 1 omits the param to keep canonical URLs clean.
 */
export default function ModernPagination({
  page,
  pageSize,
  total,
  basePath,
  params = {},
  pageParam = "page",
  pageSizeParam = "pageSize",
  hideLabel,
  pageSizeOptions,
  defaultPageSize,
  scroll,
}: ModernPaginationProps) {
  const { t } = useTranslation();
  const router = useRouter();

  if (total === 0) return null;

  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const from = (page - 1) * pageSize + 1;
  const to = Math.min(page * pageSize, total);

  /** Build an href for a given page number, preserving all other params. */
  const hrefFor = (p: number, size?: number) => {
    const sp = new URLSearchParams(params);
    if (p > 1) sp.set(pageParam, String(p));
    else sp.delete(pageParam);

    const effectiveSize = size ?? pageSize;
    const effectiveDefault = defaultPageSize ?? pageSize;
    if (effectiveSize !== effectiveDefault) {
      sp.set(pageSizeParam, String(effectiveSize));
    } else {
      sp.delete(pageSizeParam);
    }

    const qs = sp.toString();
    return qs ? `${basePath}?${qs}` : basePath;
  };

  /** When the user picks a new page size, navigate (resets to page 1). */
  const handlePageSizeChange = (newSize: number) => {
    router.push(hrefFor(1, newSize));
  };

  const showDropdown = pageSizeOptions && pageSizeOptions.length > 0 && pageSizeOptions.length > 1;

  return (
    <Stack
      direction="row"
      sx={{ alignItems: "center", justifyContent: "space-between", gap: 2, flexWrap: "wrap" }}
    >
      {/* Left: page info + optional page-size selector */}
      <Stack direction="row" sx={{ alignItems: "center", gap: 2, flexWrap: "wrap" }}>
        {!hideLabel && (
          <Typography variant="caption" color="text.secondary">
            {t("common.pageInfo", { from, to, total })}
          </Typography>
        )}

        {showDropdown && (
          <TextField
            select
            size="small"
            value={pageSize}
            onChange={(e) => handlePageSizeChange(Number(e.target.value))}
            label={t("common.rowsPerPage")}
            sx={{
              minWidth: 120,
              "& .MuiInputBase-root": { fontSize: "0.8rem", height: 32 },
              "& .MuiInputLabel-root": { fontSize: "0.8rem" },
            }}
          >
            {pageSizeOptions.map((opt) => (
              <MenuItem key={opt} value={opt} sx={{ fontSize: "0.8rem" }}>
                {opt}
              </MenuItem>
            ))}
          </TextField>
        )}
      </Stack>

      {/* Right: page numbers */}
      {pageCount > 1 ? (
        <Pagination
          page={page}
          count={pageCount}
          color="primary"
          shape="rounded"
          size="small"
          siblingCount={0}
          boundaryCount={1}
          renderItem={(item) =>
            item.page == null || item.disabled ? (
              <PaginationItem {...item} />
            ) : (
              <PaginationItem
                component={Link}
                href={hrefFor(item.page)}
                scroll={scroll}
                {...item}
              />
            )
          }
        />
      ) : null}
    </Stack>
  );
}
