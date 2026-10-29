"use client";

import { Box, Stack, type SxProps, type Theme } from "@mui/material";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useTranslation } from "@/contexts/LocaleContext";
import { tokens } from "@/styles/color";

/**
 * Năm tab của khu quản lý một lớp. Cùng ngôn ngữ hình thức với `SectionNav`
 * (gạch chân 2px, chữ pine khi đang mở) — đây là nav cấp dưới nó, không phải một
 * kiểu tab thứ hai.
 *
 * Giữ `?class=` khi đổi tab — nếu không, sổ điểm / roster nhảy về lớp mặc định
 * dù ClassBar vẫn đang chọn lớp khác.
 */
export default function ClassroomTabs({
  courseId,
  pendingCount,
  sx,
}: {
  courseId: string;
  /** Số bài đang chờ chấm của lớp; 0 thì không hiện chấm đỏ. */
  pendingCount: number;
  sx?: SxProps<Theme>;
}) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { t } = useTranslation();
  const base = `/teach/classroom/${courseId}`;
  const classId = searchParams.get("class");
  const classQuery = classId ? `?class=${encodeURIComponent(classId)}` : "";

  const items = [
    { href: base, label: t("teach.hub.tabs.overview"), badge: 0 },
    { href: `${base}/lessons`, label: t("teach.hub.tabs.lessons"), badge: pendingCount },
    { href: `${base}/students`, label: t("teach.hub.tabs.students"), badge: 0 },
    { href: `${base}/gradebook`, label: t("teach.hub.tabs.gradebook"), badge: 0 },
    { href: `${base}/schedule`, label: t("teach.hub.tabs.schedule"), badge: 0 },
  ];

  // Tiền tố dài nhất thắng, nếu không tab Tổng quan (`base`) sẽ luôn sáng trên
  // mọi tab con — đúng cách SectionNav xử lý.
  const activeHref = items.reduce((best, it) => {
    const match = pathname === it.href || pathname.startsWith(`${it.href}/`);
    return match && it.href.length > best.length ? it.href : best;
  }, "");

  return (
    <Box
      sx={[
        { borderBottom: "1px solid", borderColor: "divider" },
        ...(Array.isArray(sx) ? sx : [sx]),
      ]}
    >
      <Stack direction="row" sx={{ alignItems: "center", columnGap: 0.5, flexWrap: "wrap" }}>
        {items.map((it) => {
          const active = it.href === activeHref;
          return (
            <Box
              key={it.href}
              component={Link}
              href={`${it.href}${classQuery}`}
              sx={{
                display: "inline-flex",
                alignItems: "center",
                gap: 0.75,
                py: 1.25,
                px: 1,
                mb: "-1px",
                borderBottom: "2px solid",
                borderColor: active ? "primary.main" : "transparent",
                color: active ? "primary.main" : "text.secondary",
                fontSize: "0.9rem",
                fontWeight: active ? 700 : 500,
                textDecoration: "none",
                whiteSpace: "nowrap",
                "&:hover": { color: active ? "primary.main" : "text.primary" },
                "&:focus-visible": {
                  outline: "2px solid",
                  outlineColor: "primary.main",
                  outlineOffset: "-2px",
                  borderRadius: `${tokens.radius.xs}px`,
                },
              }}
            >
              {it.label}
              {it.badge > 0 ? (
                <Box
                  component="span"
                  sx={{
                    minWidth: 18,
                    px: 0.5,
                    borderRadius: `${tokens.radius.pill}px`,
                    backgroundColor: "error.main",
                    color: "error.contrastText",
                    fontSize: 10,
                    fontWeight: 700,
                    lineHeight: "18px",
                    textAlign: "center",
                    fontVariantNumeric: "tabular-nums",
                  }}
                >
                  {it.badge}
                </Box>
              ) : null}
            </Box>
          );
        })}
      </Stack>
    </Box>
  );
}
