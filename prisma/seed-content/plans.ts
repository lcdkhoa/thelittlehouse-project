/** Reference subscription catalog. Admin-editable later via /admin/plans. */

export const SEED_PLANS = [
  { key: "free", name: "Gói Miễn phí", rank: 0, priceAmount: null, badge: null, order: 0, isActive: true,
    description: "Bắt đầu học và dạy miễn phí." },
  { key: "premium", name: "Gói Premium", rank: 1, priceAmount: 99000, badge: "Phổ biến", order: 1, isActive: true,
    description: "Mở khóa toàn bộ công cụ học tập và giảng dạy." },
  { key: "ultra", name: "Gói Ultra", rank: 2, priceAmount: 199000, badge: "Tốt nhất", order: 2, isActive: true,
    description: "Tất cả của Premium, cộng phân tích nâng cao và xuất dữ liệu." },
] as const;

export const SEED_FEATURES = [
  { key: "rich_editor_math", name: "Soạn nội dung nâng cao (công thức toán / ký hiệu / màu)",
    category: "Giảng dạy", icon: "FunctionsOutlined", order: 0,
    valueType: "boolean", enumOptions: [] as string[], unit: null as string | null },
  { key: "device_limit", name: "Số thiết bị đăng nhập đồng thời",
    category: "Tài khoản", icon: "DevicesOutlined", order: 1,
    valueType: "number", enumOptions: [] as string[], unit: "thiết bị" },
] as const;

/** Explicit matrix. boolean → { enabled }. number/enum → { enabled, value }. */
export const SEED_MATRIX: Record<string, Record<string, { enabled: boolean; value?: string }>> = {
  free: { device_limit: { enabled: true, value: "2" } },
  premium: { rich_editor_math: { enabled: true }, device_limit: { enabled: true, value: "5" } },
  ultra: { rich_editor_math: { enabled: true }, device_limit: { enabled: true, value: "10" } },
};
