"use client";

import { Box, MenuItem, Stack, TextField, Typography } from "@mui/material";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId } from "react";
import { ChevronIcon } from "@/components/icons";
import { useTranslation } from "@/contexts/LocaleContext";
import { pageItems } from "./page-items";

interface ModernPaginationProps {
  /** Current page, 1-based. */
  page: number;
  pageSize: number;
  /** Total item count (not page count). */
  total: number;
  /** Route the pager links to, e.g. "/teach/students". */
  basePath?: string;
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
  /** Client-mode page handler. When provided every control is a button. */
  onPageChange?: (page: number) => void;
  /** Client-mode page-size handler. */
  onPageSizeChange?: (size: number) => void;
}

/**
 * Shared pager — URL-driven by default; pass `onPageChange` for client-side lists.
 * In URL mode each page is a real `<Link>` that re-runs the server query,
 * preserving the other query params (search, filters). Props are all serializable
 * so it can be rendered directly from a Server Component. Page 1 omits the param
 * to keep canonical URLs clean.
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
  onPageChange,
  onPageSizeChange,
}: ModernPaginationProps) {
  const { t } = useTranslation();
  const router = useRouter();
  const selectId = useId();

  if (total === 0) return null;

  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const current = Math.min(Math.max(1, page), pageCount);
  const from = (current - 1) * pageSize + 1;
  const to = Math.min(current * pageSize, total);
  const isClient = Boolean(onPageChange);
  const sizeOptions = pageSizeOptions ?? [];
  const showDropdown = sizeOptions.length > 1;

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
    const path = basePath ?? "";
    return qs ? `${path}?${qs}` : path;
  };

  /** When the user picks a new page size, navigate or notify (resets to page 1). */
  const handlePageSizeChange = (newSize: number) => {
    if (onPageChange) {
      onPageSizeChange?.(newSize);
      return;
    }
    router.push(hrefFor(1, newSize));
  };

  const showing = t("common.pagination.showing", {
    range: "\uE000",
    total: "\uE001",
  });
  const [beforeRange, afterRange = ""] = showing.split("\uE000");
  const [between, afterTotal = ""] = afterRange.split("\uE001");

  const controlSx = {
    minWidth: 30,
    height: 30,
    px: 1,
    border: 0,
    borderRadius: "var(--lh-radius-sm)",
    bgcolor: "transparent",
    color: "text.primary",
    fontFamily: "inherit",
    fontSize: "var(--lh-text-sm)",
    lineHeight: 1,
    textDecoration: "none",
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    gap: 0.5,
    cursor: "pointer",
    "&:hover": { bgcolor: "action.hover" },
  } as const;

  const edgeSx = {
    ...controlSx,
    border: "1px solid",
    borderColor: "divider",
  };

  const renderPageControl = (p: number) => {
    if (p === current) {
      const currentLabel = t("common.pagination.current", { page: p });
      const currentSx = {
        ...controlSx,
        bgcolor: "primary.main",
        color: "primary.contrastText",
        cursor: "default",
        "&:hover": { bgcolor: "primary.main" },
      };
      if (isClient) {
        return (
          <Box
            key={p}
            component="span"
            aria-current="page"
            aria-label={currentLabel}
            sx={currentSx}
          >
            {p}
          </Box>
        );
      }
      return (
        <Box
          key={p}
          component={Link}
          href={hrefFor(p)}
          scroll={scroll}
          aria-current="page"
          aria-label={currentLabel}
          sx={currentSx}
        >
          {p}
        </Box>
      );
    }

    if (isClient) {
      return (
        <Box
          key={p}
          component="button"
          type="button"
          aria-label={t("common.pagination.goTo", { page: p })}
          onClick={() => onPageChange?.(p)}
          sx={controlSx}
        >
          {p}
        </Box>
      );
    }

    return (
      <Box
        key={p}
        component={Link}
        href={hrefFor(p)}
        scroll={scroll}
        aria-label={t("common.pagination.goTo", { page: p })}
        sx={controlSx}
      >
        {p}
      </Box>
    );
  };

  const prevDisabled = current <= 1;
  const nextDisabled = current >= pageCount;
  const prevContent = (
    <>
      <ChevronIcon size={16} aria-hidden sx={{ transform: "rotate(90deg)" }} />
      {t("common.pagination.prev")}
    </>
  );
  const nextContent = (
    <>
      {t("common.pagination.next")}
      <ChevronIcon size={16} aria-hidden sx={{ transform: "rotate(-90deg)" }} />
    </>
  );

  return (
    <Stack
      direction={{ xs: "column-reverse", sm: "row" }}
      sx={{ alignItems: "center", justifyContent: "space-between", gap: 2, flexWrap: "wrap" }}
    >
      {/* Left: page info + optional page-size selector */}
      <Stack direction="row" sx={{ alignItems: "center", gap: 2, flexWrap: "wrap" }}>
        {!hideLabel && (
          <Typography variant="body2" color="text.secondary">
            {beforeRange}
            <Box component="b" sx={{ color: "text.primary", fontWeight: 600 }}>
              {from}–{to}
            </Box>
            {between}
            <Box component="b" sx={{ color: "text.primary", fontWeight: 600 }}>
              {total}
            </Box>
            {afterTotal}
          </Typography>
        )}

        {showDropdown && (
          <TextField
            select
            size="small"
            id={selectId}
            value={pageSize}
            onChange={(e) => handlePageSizeChange(Number(e.target.value))}
            slotProps={{
              select: {
                inputProps: {
                  "aria-label": t("common.rowsPerPage"),
                },
              },
            }}
            sx={{
              minWidth: 120,
              "& .MuiInputBase-root": {
                height: 30,
                fontSize: "var(--lh-text-sm)",
              },
              "& .MuiSelect-select": { py: 0, display: "flex", alignItems: "center" },
              "& .MuiOutlinedInput-notchedOutline": { borderColor: "divider" },
            }}
          >
            {sizeOptions.map((opt) => (
              <MenuItem key={opt} value={opt} sx={{ fontSize: "var(--lh-text-sm)" }}>
                {t("common.pagination.rows", { n: opt })}
              </MenuItem>
            ))}
          </TextField>
        )}
      </Stack>

      {/* Right: page numbers */}
      {pageCount > 1 ? (
        <Stack
          component="nav"
          aria-label={t("common.pagination.label")}
          direction="row"
          sx={{ alignItems: "center", gap: 0.5 }}
        >
          {prevDisabled ? (
            <Box
              component="span"
              aria-disabled="true"
              sx={{
                ...edgeSx,
                color: "text.disabled",
                cursor: "default",
                "&:hover": { bgcolor: "transparent" },
              }}
            >
              {prevContent}
            </Box>
          ) : isClient ? (
            <Box
              component="button"
              type="button"
              onClick={() => onPageChange?.(current - 1)}
              sx={edgeSx}
            >
              {prevContent}
            </Box>
          ) : (
            <Box component={Link} href={hrefFor(current - 1)} scroll={scroll} sx={edgeSx}>
              {prevContent}
            </Box>
          )}

          <Box
            component="span"
            sx={{
              display: { xs: "inline-flex", sm: "none" },
              alignItems: "center",
              color: "text.secondary",
              fontSize: "var(--lh-text-sm)",
              px: 1,
            }}
          >
            {t("common.pagination.pageOf", { page: current, pageCount })}
          </Box>

          <Stack
            direction="row"
            sx={{ alignItems: "center", gap: 0.5, display: { xs: "none", sm: "flex" } }}
          >
            {pageItems(current, pageCount).map((item, index) =>
              item === "gap" ? (
                <Box
                  key={`gap-${index}`}
                  component="span"
                  aria-hidden
                  sx={{
                    minWidth: 30,
                    textAlign: "center",
                    color: "text.secondary",
                    fontSize: "var(--lh-text-sm)",
                  }}
                >
                  …
                </Box>
              ) : (
                renderPageControl(item)
              ),
            )}
          </Stack>

          {nextDisabled ? (
            <Box
              component="span"
              aria-disabled="true"
              sx={{
                ...edgeSx,
                color: "text.disabled",
                cursor: "default",
                "&:hover": { bgcolor: "transparent" },
              }}
            >
              {nextContent}
            </Box>
          ) : isClient ? (
            <Box
              component="button"
              type="button"
              onClick={() => onPageChange?.(current + 1)}
              sx={edgeSx}
            >
              {nextContent}
            </Box>
          ) : (
            <Box component={Link} href={hrefFor(current + 1)} scroll={scroll} sx={edgeSx}>
              {nextContent}
            </Box>
          )}
        </Stack>
      ) : null}
    </Stack>
  );
}
