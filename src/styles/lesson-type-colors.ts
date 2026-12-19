// ─── Màu 6 loại bài, SUY từ ramp của skin (D-383) ────────────────────────────
// Vì sao không dùng token semantic (primary/error/info/…): đo được ở D-382 là
// KHÔNG ĐỦ HUE. AUDIO và ASSIGNMENT cùng trỏ `info` nên trùng hue tuyệt đối, và
// `tia-sang` khai `primary[600]` === `info[600]` === "#026597" (tia-sang.ts:18
// và :98) nên chỉ có 5 hue phân biệt cho 6 loại bài — bất khả thi, không phải
// khó. Nên lưới hue phải ĐỘC LẬP với token semantic.
//
// Hue là lưới CỐ ĐỊNH (không quay theo primary) để giữ quy ước người dùng đã
// biết: video đỏ, thảo luận xanh lá, bài nghe xanh dương — ở MỌI skin. Phần
// "theo skin" nằm ở ĐỘ SÁNG và KHẨU VỊ BÃO HOÀ, suy từ `ramps.primary[600]`.
import type { BrandConfig } from "@/brands/types";
// CHỈ import TYPE: `@/lib/validation` kéo zod + ~14 module lib/* vào đường client
// của mọi trang qua semantic.ts → theme.ts. `import type` bị xoá lúc biên dịch nên
// không tạo cạnh runtime. Danh sách khoá lấy từ LESSON_TYPE_HUE bên dưới.
import type { LessonType } from "@/lib/validation";
import { blend, contrast, hexToRgb, maxChroma, oklchToHex, srgbToOklch } from "./oklch";

export type LessonColorSkin = Pick<BrandConfig, "semantic" | "ramps">;

/**
 * Lưới hue cách đều 60° — tách nhau bảo đảm bởi CẤU TRÚC, ở mọi skin.
 * Đây cũng là NGUỒN KHOÁ ở runtime (thay cho `LESSON_TYPES`). Kiểu
 * `Record<LessonType, number>` vẫn làm "thêm loại bài mà quên ở đây" thành lỗi
 * biên dịch, nên bảo đảm D-282 không mất.
 */
export const LESSON_TYPE_HUE: Record<LessonType, number> = {
  VIDEO: 20,
  ASSIGNMENT: 80,
  DISCUSSION: 140,
  READING: 200,
  AUDIO: 260,
  QUIZ: 320,
};

const ALL_TYPES = Object.keys(LESSON_TYPE_HUE) as LessonType[];

const slug = (t: LessonType) => t.toLowerCase();
const varMap = (suffix: string) =>
  Object.fromEntries(ALL_TYPES.map((t) => [t, `--lh-lesson-${slug(t)}${suffix}`])) as Record<
    LessonType,
    string
  >;

export const LESSON_TYPE_COLOR_VAR = varMap("");
export const LESSON_TYPE_WASH_VAR = varMap("-wash");
/**
 * Bộ ba kênh `"r g b"` để call site tự chọn alpha — thay cho
 * `palette[x].mainChannel` của MUI mà biến CSS không có. Cùng khuôn với
 * `--lh-shadow-rgb` đã có trong `semantic.ts`.
 *
 * Dùng cho tint TRANG TRÍ ở alpha tuỳ ý (ví dụ bộ chọn loại bài trong
 * CourseEditor: 0.08 nền, 0.16 vòng focus). KHÔNG dùng nó thay `-wash` cho tile:
 * `-wash` là hex ĐẶC đã trộn sẵn lên thẻ, nên bảo đảm AA của nó là xác định;
 * một lớp `rgba()` trong suốt thì màu thật phụ thuộc thứ nằm sau tile, tức bảo
 * đảm AA sẽ không còn kiểm được.
 */
export const LESSON_TYPE_RGB_VAR = varMap("-rgb");

/** Độ mờ của tile trong `ModernLessonTypeIcon` — wash phải khớp con số này. */
const WASH_ALPHA = 0.12;
const AA = 4.5;
/** Kẹp độ sáng: dưới 0.42 thì skin tối (Bảng Xanh L 0.333) ra cả 6 màu gần ĐEN. */
const L_MIN = 0.42;
const L_MAX = 0.56;

/**
 * Một màu loại bài. `L` lấy từ `primary[600]` của skin (độ trầm/tươi của nó),
 * `C` là "khẩu vị bão hoà" — TỈ LỆ chroma mà ramp của skin thực sự tiêu — được
 * tiêu lại ở hue mới. Lấy chroma THÔ sẽ ra màu bùn với skin ít bão hoà.
 * Sau đó chỉ ĐẬM dần (không bao giờ nhạt đi) tới khi AA đạt trên CẢ BỐN nền.
 *
 * `body` (`neutral[100]`) là nền TỐI NHẤT trong ba mặt sáng và là nền thực sự
 * RÀNG BUỘC — bỏ sót nó làm 3 màu của Trời Xanh tụt xuống 4.22–4.44.
 * Ngược lại `wash` gần như KHÔNG bao giờ ràng buộc (đo được: `contrast(màu, wash)`
 * bằng `contrast(màu, thẻ)` tới 2 chữ số ở cả 36 ca) — giữ lại vì rẻ và đúng,
 * nhưng đừng tưởng nó là lưới an toàn.
 */
function deriveOne(
  appetite: number,
  L0: number,
  hue: number,
  card: string,
  page: string,
  body: string,
) {
  let L = Math.min(L_MAX, Math.max(L_MIN, L0));
  for (let i = 0; i < 400; i++) {
    const color = oklchToHex(L, appetite * maxChroma(L, hue), hue);
    const wash = blend(color, card, WASH_ALPHA);
    const ok =
      contrast(color, card) >= AA &&
      contrast(color, page) >= AA &&
      contrast(color, body) >= AA &&
      contrast(color, wash) >= AA;
    // Chốt an toàn để vòng lặp luôn kết thúc; với 6 skin hiện tại không bao giờ
    // chạm (đậm thêm nhiều nhất là ΔL 0.025, ở Trời Xanh/DISCUSSION).
    if (ok || L <= 0.2) {
      const rgb = hexToRgb(color)
        .map((v) => Math.round(v * 255))
        .join(" ");
      return { color, wash, rgb };
    }
    L -= 0.005;
  }
  /* c8 ignore next 2 -- vòng lặp trên luôn return trước khi cạn 400 bước */
  throw new Error("lessonTypeColors: không hội tụ");
}

/** 6 màu + wash + bộ ba kênh cho một skin. Thuần: cùng input luôn cùng output. */
export function lessonTypeColors(
  skin: LessonColorSkin,
): Record<LessonType, { color: string; wash: string; rgb: string }> {
  const card = skin.semantic.background.paper;
  const page = skin.semantic.background.default;
  const body = skin.semantic.background.body;
  const base = srgbToOklch(skin.ramps.primary[600]);
  const appetite = base.C / maxChroma(base.L, base.h);
  return Object.fromEntries(
    ALL_TYPES.map((t) => [t, deriveOne(appetite, base.L, LESSON_TYPE_HUE[t], card, page, body)]),
  ) as Record<LessonType, { color: string; wash: string; rgb: string }>;
}
