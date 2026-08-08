import { mediaUsageKey } from "@/lib/media-usage-key";

/**
 * Rút URL media để dựng index (spec 2026-08-08 §7, pha C).
 *
 * KHÔNG `server-only`: script backfill chạy dưới tsx cũng gọi.
 *
 * Không hàm nào ở đây được phép SỬA doc/payload — chỉ đọc. `doc-image-urls.ts`
 * (sidecar ảnh trong thùng rác) cố ý KHÔNG dùng chung: nó chỉ cần ảnh, còn index
 * cần cả `videoEmbed`, và nới nó ra sẽ đổi hành vi placeholder của pha A.
 */

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object";
const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v : null);

/**
 * URL media nhúng trong block JSON: `contentImage.src` và `videoEmbed.url`.
 *
 * `videoEmbed` có mặt vì nó nhận URL tự do (`VideoNode.tsx`) — dán URL audio/video
 * R2 của chính mình vào đó là một ref THẬT mà tới trước pha C không chỗ nào đếm,
 * trong khi `usedMediaKeys` vẫn khai audio là "đã soi hết". Đó đúng là hình dạng
 * của lỗi "số 0 sai ⇒ purge mất tệp".
 */
export function collectBodyMediaUrls(doc: unknown): string[] {
  const out = new Set<string>();
  const walk = (node: unknown): void => {
    if (!isObj(node)) return;
    const attrs = isObj(node.attrs) ? node.attrs : undefined;
    if (node.type === "contentImage") {
      const src = str(attrs?.src);
      if (src) out.add(src);
    }
    if (node.type === "videoEmbed") {
      const url = str(attrs?.url);
      if (url) out.add(url);
    }
    if (Array.isArray(node.content)) for (const child of node.content) walk(child);
  };
  walk(doc);
  return [...out];
}

/**
 * Hai ổ media nằm trong `data` của MỘT câu hỏi (dùng lại cho cả con GROUP):
 * media của cặp MATCHING (`{ url, kind }`) và ảnh trên thẻ CLASSIFICATION.
 */
function payloadMediaUrls(data: unknown, out: Set<string>): void {
  if (!isObj(data)) return;
  const pairs = Array.isArray(data.pairs) ? data.pairs : [];
  for (const p of pairs) {
    if (!isObj(p)) continue;
    for (const side of ["leftMedia", "rightMedia"] as const) {
      const media = p[side];
      const url = isObj(media) ? str(media.url) : null;
      if (url) out.add(url);
    }
  }
  const classification = data.classification;
  const cards =
    isObj(classification) && Array.isArray(classification.cards) ? classification.cards : [];
  for (const c of cards) {
    const url = isObj(c) ? str(c.mediaUrl) : null;
    if (url) out.add(url);
  }
}

/**
 * Media nằm trong JSONB của một danh sách câu hỏi — tức những chỗ pha B KHÔNG
 * đọc được bằng SQL:
 *   • `data.classification.cards[].mediaUrl`
 *   • `data.pairs[].leftMedia/rightMedia.url`
 *   • `data.group.children[].options[].mediaUrl` — option của con GROUP nằm
 *     INLINE trong JSON, KHÔNG có row `QuestionOption` (validation.ts)
 *   • cùng hai ổ đầu, lặp lại bên trong mỗi con GROUP
 *
 * CỐ Ý BỎ QUA `mediaUrl` cấp câu hỏi và `options[].mediaUrl` cấp trên: pha B đã
 * đếm chúng từ cột SQL (`media-usage.ts`). Gom thêm ở đây là ĐẾM ĐÔI.
 */
export function collectQuestionMediaUrls(questions: unknown[]): string[] {
  const out = new Set<string>();
  for (const q of questions) {
    if (!isObj(q)) continue;
    payloadMediaUrls(q.data, out);
    const group = isObj(q.data) ? q.data.group : undefined;
    const children = isObj(group) && Array.isArray(group.children) ? group.children : [];
    for (const child of children) {
      if (!isObj(child)) continue;
      const options = Array.isArray(child.options) ? child.options : [];
      for (const o of options) {
        const url = isObj(o) ? str(o.mediaUrl) : null;
        if (url) out.add(url);
      }
      payloadMediaUrls(child.data, out);
    }
  }
  return [...out];
}

/** Chuẩn hoá + khử trùng + SẮP XẾP — thứ tự ổn định để so hai tập khoá. */
export function toUsageKeys(urls: (string | null | undefined)[]): string[] {
  const keys = new Set<string>();
  for (const u of urls) {
    const k = mediaUsageKey(u);
    if (k) keys.add(k);
  }
  return [...keys].sort();
}
