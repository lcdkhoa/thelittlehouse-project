"use client";

import { Pagination, PaginationItem, Stack, Typography } from "@mui/material";
import Link from "next/link";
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
  /** Hide the "x–y / z" count caption. */
  hideLabel?: boolean;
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
  hideLabel,
}: ModernPaginationProps) {
  const { t } = useTranslation();

  if (total === 0) return null;

  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const from = (page - 1) * pageSize + 1;
  const to = Math.min(page * pageSize, total);

  const hrefFor = (p: number) => {
    const sp = new URLSearchParams(params);
    if (p > 1) sp.set(pageParam, String(p));
    else sp.delete(pageParam);
    const qs = sp.toString();
    return qs ? `${basePath}?${qs}` : basePath;
  };

  return (
    <Stack
      direction="row"
      sx={{ alignItems: "center", justifyContent: "space-between", gap: 2, flexWrap: "wrap" }}
    >
      {hideLabel ? (
        <span />
      ) : (
        <Typography variant="caption" color="text.secondary">
          {t("common.pageInfo", { from, to, total })}
        </Typography>
      )}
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
              <PaginationItem component={Link} href={hrefFor(item.page)} {...item} />
            )
          }
        />
      ) : null}
    </Stack>
  );
}
