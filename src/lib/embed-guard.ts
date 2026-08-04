import { resolveEmbedSource } from "./embed-source";

interface MaybeNode {
  type?: unknown;
  attrs?: { url?: unknown };
  content?: unknown;
}

/**
 * Quét document ProseMirror, trả về mọi URL của node `externalEmbed` KHÔNG nằm
 * trong allowlist (kể cả nguồn đã khai nhưng chưa `verified`).
 *
 * Đây là gate AN TOÀN — áp dụng vô điều kiện, kể cả chủ khoá ultra và admin.
 * Gate THƯƠNG MẠI (`external_embed`) cố ý KHÔNG kiểm ở đây: quyết định của owner
 * là chỉ ẩn nút phía client, để chủ khoá xuống hạng không bị mất nội dung cũ khi
 * lưu lại bài (spec 2026-08-04 §6.2/§9.6).
 */
export function collectBlockedEmbedUrls(doc: unknown): string[] {
  const blocked: string[] = [];
  const seen = new WeakSet<object>();

  const walk = (node: unknown) => {
    if (!node || typeof node !== "object") return;
    if (seen.has(node as object)) return;
    seen.add(node as object);

    const n = node as MaybeNode;
    if (n.type === "externalEmbed") {
      const url = typeof n.attrs?.url === "string" ? n.attrs.url : "";
      if (url && !resolveEmbedSource(url)) blocked.push(url);
    }
    if (Array.isArray(n.content)) n.content.forEach(walk);
  };

  walk(doc);
  return blocked;
}
