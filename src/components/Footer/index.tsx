"use client";

// ─── Chân trang của cả app (D-388, mở ra toàn app ở D-390) ───────────────────
// Trước đó chỉ có một dòng "© Ngôi Nhà Nhỏ". Chân trang thật cần đủ ba việc:
// dẫn tới các trang có thật, cho một đường liên hệ, và trỏ tới điều khoản +
// chính sách bảo mật.
//
// HAI QUY TẮC:
//  1. Đường dẫn viết MỘT lần ở `HREF` dưới đây, không nhân đôi theo ngôn ngữ —
//     copy chỉ giữ NHÃN. Nhân đôi href là cách chắc chắn để hai bản dịch lệch
//     nhau rồi một bản trỏ sai.
//  2. Thứ chưa có thì KHÔNG render link chết. Email và mạng xã hội đọc từ brand
//     (`support.email`, `social.*`); vắng mặt là trạng thái bình thường — mạng
//     xã hội thành biểu tượng mờ kèm chú thích "sắp có", email thì không hiện.
import { Box, Link as MuiLink, Typography } from "@mui/material";
import Image from "next/image";
import Link from "next/link";
import { useBrand } from "@/brands/BrandContext";
import { AUTH } from "@/configs/constants";
import { useLocale } from "@/contexts/LocaleContext";
import { FOOTER_COPY, type FooterLinkId } from "./content";

/** Nguồn duy nhất cho đường dẫn chân trang. Mọi đường ở đây đều mở được thật. */
const HREF: Record<FooterLinkId, string> = {
  courses: "/courses",
  pricing: "/pricing",
  signup: AUTH.routes.signUp,
  verify: "/verify",
  help: "/help",
  helpTeacher: "/help/getStarted",
  helpStudent: "/help/studentGetStarted",
  login: AUTH.routes.signIn,
  subscription: "/account/subscription",
};

type SocialKey = "facebook" | "zalo" | "youtube";

const SOCIAL_LABEL: Record<SocialKey, string> = {
  facebook: "Facebook",
  zalo: "Zalo",
  youtube: "YouTube",
};

const SOCIAL_PATH: Record<SocialKey, string> = {
  facebook:
    "M14 8.5V7a1.5 1.5 0 0 1 1.5-1.5H17V3h-2.2A3.8 3.8 0 0 0 11 6.8v1.7H9V11h2v10h3V11h2.2l.5-2.5H14Z",
  zalo: "M4 5.5h16v9a2 2 0 0 1-2 2H10l-6 4V5.5Z",
  youtube: "M10.5 9.5v5l4.2-2.5-4.2-2.5Z",
};

const SOCIAL_KEYS: SocialKey[] = ["facebook", "zalo", "youtube"];

function SocialMark({ mark, label, live }: { mark: SocialKey; label: string; live: boolean }) {
  return (
    <Box
      aria-hidden
      title={label}
      sx={{
        width: 32,
        height: 32,
        borderRadius: "var(--lh-radius-xs)",
        display: "grid",
        placeItems: "center",
        border: "1px",
        borderStyle: live ? "solid" : "dashed",
        borderColor: "divider",
        color: live ? "text.secondary" : "text.disabled",
      }}
    >
      <svg viewBox="0 0 24 24" width="16" height="16">
        {mark === "youtube" ? (
          <>
            <rect
              x="3"
              y="6"
              width="18"
              height="12"
              rx="3"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
            />
            <path d={SOCIAL_PATH.youtube} fill="currentColor" />
          </>
        ) : mark === "zalo" ? (
          <path
            d={SOCIAL_PATH.zalo}
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
        ) : (
          <path d={SOCIAL_PATH.facebook} fill="currentColor" />
        )}
      </svg>
    </Box>
  );
}

export default function SiteFooter({
  accent = "primary",
}: {
  /**
   * Màu nhấn cho link khi rê chuột. Mặc định `primary`; landing truyền màu của
   * làn đang chọn để chân trang đổi theo cùng cả trang (D-387).
   */
  accent?: "primary" | "secondary";
}) {
  const { locale } = useLocale();
  const brand = useBrand();
  const copy = FOOTER_COPY[locale];

  const email = brand.support?.email;
  const social = brand.social;

  const linkSx = {
    fontSize: "0.9rem",
    color: "text.secondary",
    textDecoration: "none",
    transition: "color 0.2s ease",
    "&:hover": { color: `${accent}.main` },
  } as const;

  return (
    <Box
      component="footer"
      sx={{ bgcolor: "background.body", borderTop: "1px solid", borderColor: "divider" }}
    >
      <Box sx={{ maxWidth: 1180, mx: "auto", px: { xs: 3, md: 6 } }}>
        <Box
          sx={{
            display: "grid",
            gridTemplateColumns: {
              xs: "minmax(0, 1fr)",
              sm: "repeat(2, minmax(0, 1fr))",
              md: "1.4fr repeat(3, 1fr)",
            },
            gap: { xs: 4, md: 6 },
            py: { xs: 5, md: 7 },
          }}
        >
          <Box sx={{ minWidth: 0 }}>
            <Box sx={{ display: "flex", alignItems: "center", gap: 1.25 }}>
              <Image
                src="/icon.ico"
                alt={brand.siteName}
                width={34}
                height={34}
                style={{ objectFit: "contain" }}
              />
              <Typography
                sx={{
                  fontFamily: "var(--font-display)",
                  fontWeight: 700,
                  fontSize: "var(--lh-text-lg)",
                  letterSpacing: "-0.02em",
                }}
              >
                {brand.siteName}
              </Typography>
            </Box>

            <Typography variant="body2" sx={{ mt: 2, color: "text.secondary", maxWidth: "34ch" }}>
              {copy.tagline}
            </Typography>

            {email ? (
              <Typography variant="body2" sx={{ mt: 2 }}>
                <Box component="span" sx={{ color: "text.secondary" }}>
                  {copy.contactLabel}:{" "}
                </Box>
                <MuiLink href={`mailto:${email}`} sx={{ ...linkSx, color: `${accent}.main` }}>
                  {email}
                </MuiLink>
              </Typography>
            ) : null}

            <Box sx={{ display: "flex", gap: 1, mt: 2.5 }}>
              {SOCIAL_KEYS.map((key) => {
                const url = social?.[key];
                const label = SOCIAL_LABEL[key];
                return url ? (
                  <MuiLink key={key} href={url} target="_blank" rel="noopener" aria-label={label}>
                    <SocialMark mark={key} label={label} live />
                  </MuiLink>
                ) : (
                  <SocialMark
                    key={key}
                    mark={key}
                    label={`${label} — ${copy.socialsSoon}`}
                    live={false}
                  />
                );
              })}
            </Box>
          </Box>

          {copy.columns.map((column) => (
            <Box component="nav" key={column.heading} sx={{ minWidth: 0 }}>
              <Typography
                variant="caption"
                component="h2"
                sx={{
                  display: "block",
                  fontWeight: 700,
                  letterSpacing: "0.12em",
                  textTransform: "uppercase",
                  color: "text.primary",
                }}
              >
                {column.heading}
              </Typography>
              <Box
                component="ul"
                sx={{ listStyle: "none", m: 0, mt: 2, p: 0, display: "grid", gap: 1.25 }}
              >
                {column.links.map((link) => (
                  <li key={`${column.heading}-${link.id}`}>
                    <MuiLink component={Link} href={HREF[link.id]} sx={linkSx}>
                      {link.label}
                    </MuiLink>
                  </li>
                ))}
              </Box>
            </Box>
          ))}
        </Box>

        <Box
          sx={{
            borderTop: "1px solid",
            borderColor: "divider",
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            gap: { xs: 1, sm: 2.5 },
            py: 2.5,
          }}
        >
          <Typography variant="body2" sx={{ color: "text.disabled" }}>
            © {new Date().getFullYear()} {brand.siteName}
          </Typography>
          <MuiLink component={Link} href="/terms" sx={{ ...linkSx, fontSize: "0.84rem" }}>
            {copy.terms}
          </MuiLink>
          <MuiLink component={Link} href="/privacy" sx={{ ...linkSx, fontSize: "0.84rem" }}>
            {copy.privacy}
          </MuiLink>
        </Box>
      </Box>
    </Box>
  );
}
