export type PageItem = number | "gap";

export function pageItems(page: number, pageCount: number): PageItem[] {
  const count = Math.max(1, pageCount);
  const current = Math.min(Math.max(1, page), count);
  const pages = Array.from(
    new Set([1, count, current - 1, current, current + 1].filter((p) => p >= 1 && p <= count)),
  ).sort((a, b) => a - b);

  const items: PageItem[] = [];
  pages.forEach((p, index) => {
    items.push(p);
    const next = pages[index + 1];
    if (next === undefined) return;

    const hidden = next - p - 1;
    if (hidden === 1) items.push(p + 1);
    else if (hidden > 1) items.push("gap");
  });

  return items;
}
