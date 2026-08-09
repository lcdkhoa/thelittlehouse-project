"use client";

import { Box, Button, ClickAwayListener, Typography } from "@mui/material";
import Link from "next/link";
import { useEffect, useId, useRef } from "react";
import { ChevronIcon } from "@/components/icons";
import { subjectIcon } from "@/components/icons/subjectIcons";
import { FEATURES } from "@/configs/features";
import { useFeature } from "@/contexts/EntitlementContext";
import { useTranslation } from "@/contexts/LocaleContext";
import { categoryBrowseHref, levelBrowseHref } from "@/lib/browse-routes";
import type { NavCategoryGroup } from "@/lib/nav-categories";
import { COURSE_LEVELS } from "@/lib/validation";
import { radius } from "@/styles/brand.config";
import { resolveLocale } from "@/utils/resolve-locale";
import { HEADER_HEIGHT } from "../visibility";

/**
 * "Khám phá ▾" + mega-menu (D-355, pha 1 của D-354).
 *
 * Đây là DISCLOSURE, không phải dialog: `aria-expanded`/`aria-controls`, Tab đi
 * tiếp theo thứ tự DOM vào panel, Escape đóng và trả focus về nút, bấm ra ngoài
 * đóng. CỐ Ý không trap focus — trap trong menu điều hướng làm người dùng bàn
 * phím không thoát ra được cụm tiện ích.
 *
 * Hai trục TÁCH RIÊNG: cột = `Category` (môn), rãnh cuối = `CourseLevel` (cấp
 * học). Schema nói rõ chúng trực giao; gộp một danh sách là phản schema.
 *
 * Controlled: Header sở hữu `open` để bật chrome kính mờ khi panel bung.
 */
export default function HeaderExploreMenu({
  groups,
  open,
  onOpenChange,
}: {
  groups: NavCategoryGroup[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t, locale } = useTranslation();
  // Bộ icon theo môn (D-362) là tính năng có phí; ở chrome nền tảng cổng giải
  // trên tier của CHÍNH người đang xem — ở đây không có chủ khoá học nào.
  const { allowed: showSubjectIcons } = useFeature(FEATURES.SUBJECT_ICON_PACK);
  const panelId = useId();
  const buttonRef = useRef<HTMLButtonElement>(null);

  // Escape đóng ở BẤT KỲ đâu trong panel (kể cả khi focus đang ở một link) và
  // trả focus về nút, nếu không người dùng bàn phím rơi vào khoảng không.
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      onOpenChange(false);
      buttonRef.current?.focus();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open, onOpenChange]);

  const label = t("header.explore");

  return (
    <ClickAwayListener onClickAway={() => open && onOpenChange(false)}>
      <Box sx={{ display: { xs: "none", md: "block" } }}>
        <Button
          ref={buttonRef}
          size="small"
          aria-expanded={open}
          aria-controls={open ? panelId : undefined}
          onClick={() => onOpenChange(!open)}
          endIcon={
            // `IconProps` KHÔNG có prop `style` (`src/components/icons/types.ts:5-17`)
            // — chỉ `size`/`title`/`animate`/`className`/`sx`/`data-testid`.
            // Xoay bằng `sx`, `style` sẽ đỏ kiểu.
            <ChevronIcon
              size={16}
              sx={{
                transform: open ? "rotate(180deg)" : undefined,
                transition: "transform 200ms cubic-bezier(0.2,0.8,0.2,1)",
              }}
            />
          }
          sx={{
            color: open ? "primary.main" : "text.primary",
            fontWeight: 600,
            textTransform: "none",
            "&:hover": { color: "primary.main", backgroundColor: "action.hover" },
          }}
        >
          {label}
        </Button>

        {open ? (
          <Box
            component="nav"
            id={panelId}
            aria-label={label}
            sx={{
              position: "fixed",
              top: HEADER_HEIGHT,
              left: 0,
              right: 0,
              maxHeight: `calc(100dvh - ${HEADER_HEIGHT}px)`,
              overflowY: "auto",
              px: { xs: 2, sm: 3 },
              py: 3,
              backgroundColor: "background.paper",
              borderBottom: "1px solid",
              borderColor: "divider",
              boxShadow: "0 26px 44px -28px rgba(var(--lh-shadow-rgb),0.45)",
            }}
          >
            {groups.length === 0 ? (
              <Box sx={{ py: 1 }}>
                <Typography variant="body2" sx={{ color: "text.secondary" }}>
                  {t("header.exploreEmpty")}
                </Typography>
                <Box
                  component={Link}
                  href="/courses"
                  onClick={() => onOpenChange(false)}
                  sx={{ color: "primary.main", fontWeight: 600, fontSize: "0.875rem" }}
                >
                  {t("header.exploreEmptyCta")}
                </Box>
              </Box>
            ) : (
              <Box
                sx={{
                  display: "grid",
                  gap: { xs: 2, md: "22px 26px" },
                  // auto-fit chứ không phải "5 cột cứng": tên môn tiếng Việt dài
                  // ("Giáo dục kinh tế & pháp luật") cần cột co giãn, và số nhóm
                  // là dữ liệu chứ không phải hằng số.
                  gridTemplateColumns: "repeat(auto-fit, minmax(178px, 1fr))",
                }}
              >
                {groups.map((group) => (
                  <Box key={group.group}>
                    <Typography
                      component="div"
                      sx={{
                        fontFamily: "var(--font-mono)",
                        fontSize: "0.63rem",
                        letterSpacing: "0.1em",
                        textTransform: "uppercase",
                        color: "text.secondary",
                        mb: 1.25,
                        pb: 0.875,
                        borderBottom: "1px solid",
                        borderColor: "divider",
                      }}
                    >
                      {resolveLocale(group.groupName, locale)}
                    </Typography>
                    <Box component="ul" sx={{ listStyle: "none", m: 0, p: 0 }}>
                      {group.items.map((item) => (
                        <Box component="li" key={item.slug}>
                          <Box
                            component={Link}
                            href={categoryBrowseHref(item.slug)}
                            onClick={() => onOpenChange(false)}
                            sx={{
                              display: "flex",
                              alignItems: "center",
                              px: 0.875,
                              ml: "-7px",
                              py: 0.625,
                              borderRadius: `${radius.xs}px`,
                              fontSize: "0.855rem",
                              color: "text.primary",
                              textDecoration: "none",
                              "&:hover": {
                                backgroundColor: "action.hover",
                                color: "primary.main",
                              },
                            }}
                          >
                            {showSubjectIcons
                              ? (() => {
                                  const Icon = subjectIcon(item.slug, item.icon);
                                  return Icon ? (
                                    <Icon size={16} sx={{ mr: 0.875, opacity: 0.75 }} />
                                  ) : null;
                                })()
                              : null}
                            {resolveLocale(item.name, locale)}
                          </Box>
                        </Box>
                      ))}
                    </Box>
                  </Box>
                ))}
              </Box>
            )}

            {/* Rãnh cấp học — trục thứ hai, KHÔNG trộn vào các cột môn. */}
            <Box
              sx={{
                mt: 2.5,
                pt: 1.875,
                borderTop: "1px solid",
                borderColor: "divider",
                display: "flex",
                flexWrap: "wrap",
                alignItems: "center",
                gap: 1.125,
              }}
            >
              <Typography
                component="span"
                sx={{
                  fontFamily: "var(--font-mono)",
                  fontSize: "0.72rem",
                  color: "text.secondary",
                }}
              >
                {t("header.byLevel")}
              </Typography>
              {COURSE_LEVELS.map((level) => (
                <Box
                  key={level}
                  component={Link}
                  href={levelBrowseHref(level)}
                  onClick={() => onOpenChange(false)}
                  sx={{
                    fontSize: "0.78rem",
                    fontWeight: 600,
                    px: 1.625,
                    py: 0.75,
                    borderRadius: `${radius.pill}px`,
                    border: "1px solid",
                    borderColor: "divider",
                    color: "text.primary",
                    textDecoration: "none",
                    "&:hover": {
                      borderColor: "primary.main",
                      color: "primary.main",
                      backgroundColor: "action.hover",
                    },
                  }}
                >
                  {t(`courses.index.levels.${level}`)}
                </Box>
              ))}
            </Box>
          </Box>
        ) : null}
      </Box>
    </ClickAwayListener>
  );
}
