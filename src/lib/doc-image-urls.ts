/**
 * Rút mọi URL ảnh trong block JSON. Dùng cho sidecar `trashedMedia` (spec §5.4) —
 * KHÔNG dùng để sửa doc: doc là nguồn sự thật mà editor sẽ PUT ngược lại
 * (`BlockEditor.tsx:75` nạp, `:123` lưu), nên một transform trên đường đọc sẽ bị
 * autosave đóng đinh lên R2 và xoá vĩnh viễn URL gốc.
 *
 * Không `server-only`: cả route API và trang server-render của player đều gọi.
 */
export function collectImageUrls(doc: unknown): string[] {
  const out = new Set<string>();
  const walk = (node: unknown): void => {
    if (!node || typeof node !== "object") return;
    const n = node as { type?: string; attrs?: { src?: unknown }; content?: unknown };
    if (n.type === "contentImage" && typeof n.attrs?.src === "string" && n.attrs.src) {
      out.add(n.attrs.src);
    }
    if (Array.isArray(n.content)) for (const child of n.content) walk(child);
  };
  walk(doc);
  return [...out];
}
