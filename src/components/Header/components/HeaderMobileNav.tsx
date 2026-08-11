"use client";

import { Box, Divider, Drawer, IconButton, Typography } from "@mui/material";
import Link from "next/link";
import { useState } from "react";
import { useBrand } from "@/brands/BrandContext";
import { MenuIcon } from "@/components/icons";
import { useAuth } from "@/contexts/AuthContext";
import { useTranslation } from "@/contexts/LocaleContext";
import { categoryBrowseHref, levelBrowseHref } from "@/lib/browse-routes";
import type { NavCategoryGroup } from "@/lib/nav-categories";
import { COURSE_LEVELS } from "@/lib/validation";
import { radius } from "@/styles/brand.config";
import { resolveLocale } from "@/utils/resolve-locale";

/**
 * Điều hướng cho `< md` (spec §3.5): "Khám phá" gộp vào nút menu, "Bảng giá"
 * xuống drawer. Ẩn/hiện bằng breakpoint CSS chứ không bằng `useDevice()` —
 * `useMediaQuery` trả false ở render đầu nên nav desktop sẽ nhấp nháy trên máy hẹp.
 *
 * `Drawer` KHÔNG `keepMounted`: nội dung chỉ tồn tại khi mở, nên ở jsdom (nơi
 * media query không chạy) không có link nào trùng tên với mega-menu desktop.
 *
 * Luật `flags.billing` + role-gate phải KHỚP với HeaderPricingLink — hai bề
 * mặt, một luật. Student role ẩn pricing (teacher-only SaaS concept).
 */
export default function HeaderMobileNav({ groups }: { groups: NavCategoryGroup[] }) {
  const { t, locale } = useTranslation();
  const brand = useBrand();
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const showPricing = brand.flags.billing && user?.role !== "student";
  const close = () => setOpen(false);

  const linkSx = {
    display: "block",
    py: 0.75,
    fontSize: "0.9rem",
    color: "text.primary",
    textDecoration: "none",
    "&:hover": { color: "primary.main" },
  } as const;

  return (
    <Box sx={{ display: { xs: "inline-flex", md: "none" } }}>
      <IconButton
        size="small"
        aria-label={t("header.openMenu")}
        aria-expanded={open}
        onClick={() => setOpen(true)}
        sx={{ color: "text.primary" }}
      >
        <MenuIcon size={22} />
      </IconButton>

      <Drawer anchor="left" open={open} onClose={close}>
        <Box sx={{ width: 280, p: 2 }} role="none">
          <Typography sx={{ fontWeight: 700, mb: 1 }}>{t("header.explore")}</Typography>

          {groups.length === 0 ? (
            <Typography variant="body2" sx={{ color: "text.secondary", mb: 1 }}>
              {t("header.exploreEmpty")}
            </Typography>
          ) : (
            groups.map((group) => (
              <Box key={group.group} sx={{ mb: 1.5 }}>
                <Typography
                  component="div"
                  sx={{
                    fontFamily: "var(--font-mono)",
                    fontSize: "0.63rem",
                    letterSpacing: "0.1em",
                    textTransform: "uppercase",
                    color: "text.secondary",
                    mb: 0.5,
                  }}
                >
                  {resolveLocale(group.groupName, locale)}
                </Typography>
                {group.items.map((item) => (
                  <Box
                    key={item.slug}
                    component={Link}
                    href={categoryBrowseHref(item.slug)}
                    onClick={close}
                    sx={linkSx}
                  >
                    {resolveLocale(item.name, locale)}
                  </Box>
                ))}
              </Box>
            ))
          )}

          <Divider sx={{ my: 1.5 }} />
          <Typography sx={{ fontWeight: 700, mb: 1 }}>{t("header.byLevel")}</Typography>
          <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1 }}>
            {COURSE_LEVELS.map((level) => (
              <Box
                key={level}
                component={Link}
                href={levelBrowseHref(level)}
                onClick={close}
                sx={{
                  fontSize: "0.78rem",
                  fontWeight: 600,
                  px: 1.5,
                  py: 0.625,
                  borderRadius: `${radius.pill}px`,
                  border: "1px solid",
                  borderColor: "divider",
                  color: "text.primary",
                  textDecoration: "none",
                }}
              >
                {t(`courses.index.levels.${level}`)}
              </Box>
            ))}
          </Box>

          {showPricing ? (
            <>
              <Divider sx={{ my: 1.5 }} />
              <Box
                component={Link}
                href="/pricing"
                onClick={close}
                sx={{ ...linkSx, fontWeight: 700 }}
              >
                {t("header.pricing")}
              </Box>
            </>
          ) : null}
        </Box>
      </Drawer>
    </Box>
  );
}
