"use client";

import { Button } from "@mui/material";
import Link from "next/link";
import { useBrand } from "@/brands/BrandContext";
import { useAuth } from "@/contexts/AuthContext";
import { useTranslation } from "@/contexts/LocaleContext";

/**
 * Nút "Bảng giá" trong header.
 *
 * Brand có `flags.billing: false` thì KHÔNG render. Đây là **vệ sinh thương
 * hiệu, không phải ranh giới bảo mật** — RBAC/billing phía server vẫn
 * brand-agnostic (xem chú thích `flags` ở `src/brands/types.ts`).
 * Sau D-378 không brand nào đang tắt cờ này; nhánh giữ lại cho brand kế tiếp.
 *
 * Student role cũng ẩn: pricing/subscription là concept teacher-only SaaS —
 * học sinh không mua gói, không nâng cấp.
 *
 * Ẩn dưới `md`: ở màn hình hẹp mục này nằm trong drawer (HeaderMobileNav).
 */
export default function HeaderPricingLink() {
  const { t } = useTranslation();
  const brand = useBrand();
  const { user } = useAuth();

  if (!brand.flags.billing) return null;
  if (user?.role === "student") return null;

  return (
    <Button
      component={Link}
      href="/pricing"
      size="small"
      sx={{
        display: { xs: "none", md: "inline-flex" },
        color: "text.primary",
        fontWeight: 600,
        textTransform: "none",
        "&:hover": { color: "primary.main", backgroundColor: "action.hover" },
      }}
    >
      {t("header.pricing")}
    </Button>
  );
}
