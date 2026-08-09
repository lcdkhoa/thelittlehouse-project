import type { ComponentType } from "react";
import {
  BookOpenIcon,
  BriefcaseIcon,
  CalculatorIcon,
  ClockIcon,
  DumbbellIcon,
  FlaskIcon,
  GlobeIcon,
  HeartIcon,
  type IconProps,
  LanguageIcon,
  LightbulbIcon,
  MonitorIcon,
  MusicIcon,
  PaletteIcon,
  ScalesIcon,
  SproutIcon,
  StackIcon,
  UsersIcon,
  AtomIcon,
} from "@/components/icons";

// ─── Bộ icon theo môn học (D-354 pha 6, D-362) ───────────────────────────────
// Cùng khuôn `HelpGuide/groupIcons.ts`: bảng ánh xạ KHOÁ → component nằm TRONG
// CODE. Cột `Category.icon` chỉ giữ khoá (ví dụ `"flask"`), không bao giờ giữ
// SVG — cho phép tải SVG lên là mở thẳng đường tiêm mã (`<script>`,
// `<foreignObject>`); bộ icon là dữ liệu code-owned, giống brand registry.
// ─────────────────────────────────────────────────────────────────────────────

export type IconComponent = ComponentType<IconProps>;

/** Khoá icon → component. Đây là tập khoá hợp lệ cho `Category.icon`. */
export const SUBJECT_ICONS: Record<string, IconComponent> = {
  atom: AtomIcon,
  flask: FlaskIcon,
  calculator: CalculatorIcon,
  sprout: SproutIcon,
  monitor: MonitorIcon,
  lightbulb: LightbulbIcon,
  book: BookOpenIcon,
  clock: ClockIcon,
  globe: GlobeIcon,
  scales: ScalesIcon,
  users: UsersIcon,
  language: LanguageIcon,
  music: MusicIcon,
  palette: PaletteIcon,
  dumbbell: DumbbellIcon,
  heart: HeartIcon,
  briefcase: BriefcaseIcon,
  stack: StackIcon,
};

/**
 * Mặc định theo `Category.slug`, dùng khi `Category.icon` còn trống.
 *
 * Vì sao có bảng này chứ không bắt backfill cột trước: cả 20 hàng `Category`
 * đang có `icon = NULL`, và một backfill chỉ để lặp lại đúng những gì bảng này
 * nói là dữ liệu thừa. Cột vẫn là nguồn ƯU TIÊN — admin ghi vào đó thì nó thắng.
 */
export const SUBJECT_ICON_BY_SLUG: Record<string, string> = {
  toan: "calculator",
  "vat-ly": "atom",
  "hoa-hoc": "flask",
  "sinh-hoc": "sprout",
  khtn: "atom",
  "tin-hoc": "monitor",
  "cong-nghe": "lightbulb",
  "ngu-van": "book",
  "lich-su": "clock",
  "dia-ly": "globe",
  "gdkt-pl": "scales",
  gdcd: "users",
  "tieng-anh": "language",
  "ngoai-ngu-khac": "language",
  "am-nhac": "music",
  "my-thuat": "palette",
  "the-chat": "dumbbell",
  "ky-nang-song": "heart",
  "huong-nghiep": "briefcase",
  "lien-mon": "stack",
};

/**
 * Component icon của một môn, hoặc `null` khi không biết.
 *
 * `null` là kết quả HỢP LỆ, không phải lỗi: admin thêm môn mới mà chưa có icon
 * thì bề mặt phải hiện đúng như trước khi có bộ icon, chứ không phải một ô
 * trống hay một icon "mặc định" sai nghĩa.
 */
export function subjectIcon(
  slug: string | null | undefined,
  iconKey?: string | null,
): IconComponent | null {
  if (iconKey && SUBJECT_ICONS[iconKey]) return SUBJECT_ICONS[iconKey];
  if (!slug) return null;
  const fallbackKey = SUBJECT_ICON_BY_SLUG[slug];
  return fallbackKey ? (SUBJECT_ICONS[fallbackKey] ?? null) : null;
}
