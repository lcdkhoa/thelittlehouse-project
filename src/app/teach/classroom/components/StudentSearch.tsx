"use client";

import { InputAdornment } from "@mui/material";
import { useRouter } from "nextjs-toploader/app";
import { useEffect, useState } from "react";
import { SearchIcon } from "@/components/icons";
import ModernTextField from "@/components/ModernTextField";
import { useTranslation } from "@/contexts/LocaleContext";

/**
 * Tra cứu học viên trên mọi lớp, ngay ở tầng 1 của hub (D-283) — thay cho trang
 * `/teach/students` cũ đã bị gỡ.
 *
 * URL-driven, và cố ý GIỮ `?course=` đang có (link cũ từ `/teach/students`): nếu
 * giáo viên đã lọc về một lớp thì ô tìm kiếm phải tìm trong đúng lớp đó, chứ
 * không âm thầm mở rộng lại ra toàn bộ.
 *
 * Chỉ tìm khi bấm Enter (không tìm theo từng phím gõ): mỗi lần tìm là một vòng
 * server kèm tính tiến độ, gõ đến đâu bắn đến đó sẽ nặng vô ích.
 */
export default function StudentSearch({
  initialQuery,
  courseId,
}: {
  initialQuery: string;
  courseId?: string;
}) {
  const router = useRouter();
  const { t } = useTranslation();
  const [value, setValue] = useState(initialQuery);

  // Điều hướng bằng nút back/forward đổi URL mà không remount — đồng bộ lại ô nhập.
  useEffect(() => setValue(initialQuery), [initialQuery]);

  const submit = () => {
    const params = new URLSearchParams();
    if (courseId) params.set("course", courseId);
    const q = value.trim();
    if (q) params.set("q", q);
    const qs = params.toString();
    router.push(qs ? `/teach/classroom?${qs}` : "/teach/classroom");
  };

  return (
    <ModernTextField
      value={value}
      onChange={(e) => setValue(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === "Enter") submit();
      }}
      onBlur={() => {
        // Xoá hết chữ rồi rời ô = bỏ tìm kiếm; không bắt người dùng bấm Enter
        // vào một ô trống mới thấy lại trang bình thường.
        if (!value.trim() && initialQuery) submit();
      }}
      aria-label={t("teach.hub.studentSearch.placeholder")}
      placeholder={t("teach.hub.studentSearch.placeholder")}
      size="small"
      sx={{ minWidth: 240 }}
      slotProps={{
        // MUI spreads unknown props (incl. aria-label) onto the FormControl ROOT,
        // so labelling the box needs the htmlInput slot — and this field has no
        // visible <label>, so without it the input has no accessible name at all.
        htmlInput: { "aria-label": t("teach.hub.studentSearch.placeholder") },
        input: {
          startAdornment: (
            <InputAdornment position="start">
              <SearchIcon size={16} />
            </InputAdornment>
          ),
        },
      }}
    />
  );
}
