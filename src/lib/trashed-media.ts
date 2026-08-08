import "server-only";
import { collectImageUrls } from "@/lib/doc-image-urls";
import { prisma } from "@/lib/prisma";

/**
 * Sidecar của thân bài học: những URL ảnh trong `doc` đang nằm trong thùng rác.
 *
 * Cố ý là một file riêng chứ không nằm trong `media-trash.ts`: file đó kéo theo
 * cloudinary + bunny-stream cho đường purge, còn hai nơi gọi hàm này (route
 * nội dung và trang player) không cần một byte nào của chúng.
 *
 * KHÔNG bao giờ dùng kết quả này để sửa doc — xem `doc-image-urls.ts`.
 */
export async function findTrashedImageUrls(doc: unknown): Promise<string[]> {
  const urls = collectImageUrls(doc);
  // Bài không có ảnh là trường hợp phổ biến nhất; đừng bắt DB trả lời câu hỏi rỗng.
  if (!urls.length) return [];
  const rows = await prisma.mediaAsset.findMany({
    where: { url: { in: urls }, deletedAt: { not: null } },
    select: { url: true },
  });
  return rows.map((r) => r.url).filter((u): u is string => !!u);
}
