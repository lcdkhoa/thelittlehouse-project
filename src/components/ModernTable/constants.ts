/** Default number of rows per page when `pageSize` is not specified. */
export const DEFAULT_PAGE_SIZE = 10;

/** Available page-size options for the per-page dropdown. */
export const PAGE_SIZE_OPTIONS = [10, 20, 50, 100] as const;

const PAGE_SIZE_SET = new Set<number>(PAGE_SIZE_OPTIONS);

/**
 * Parse and validate a raw pageSize value (from URL searchParams).
 * Returns the value if it's in PAGE_SIZE_OPTIONS, otherwise DEFAULT_PAGE_SIZE.
 */
export function parsePageSize(raw: string | null | undefined): number {
  const n = Number(raw);
  return PAGE_SIZE_SET.has(n) ? n : DEFAULT_PAGE_SIZE;
}

/** Number of skeleton rows shown during the loading state. */
export const SKELETON_ROW_COUNT = 5;

/** Default row height for table cells to provide comfortable spacing. */
export const DEFAULT_ROW_HEIGHT = 65;
