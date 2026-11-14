"use client";

import { Box, Typography } from "@mui/material";
import Image from "next/image";
import { useEffect, useState } from "react";
import { useBrand } from "@/brands/BrandContext";
import UtilityControls from "@/components/Header/components/UtilityControls";
import MascotFigure from "@/components/Landing/MascotFigure";
import WeatherScene from "@/components/Landing/WeatherScene";

/**
 * Khung toàn màn hình dùng chung cho MỌI màn hình "cửa vào bằng link chia sẻ":
 * `GuestGate` (D-237), `ShareClaimGate` và `ShareLinkNotice` (2026-08-16).
 *
 * Tách ra vì ba màn hình chỉ khác nhau ở nội dung thẻ trắng; chép khung ba lần
 * là cách chắc chắn để chúng trôi khỏi nhau.
 *
 * Khung phủ kín player (`fixed inset-0`, `zIndex 1400`) và CỐ Ý không dùng MUI
 * Modal — nội dung phía sau không được lộ ra hay bấm được. Ngôn ngữ thị giác
 * chung với hero của trang chủ: nền `WeatherScene` sáng theo giờ trong ngày,
 * mascot nguyên hình bên cạnh thẻ (D-237).
 */
export default function ShareEntryShell({ children }: { children: React.ReactNode }) {
  const brand = useBrand();
  const clip = brand.assets.mascotClip ?? "/clips/hi.webm";
  const logoSrc = brand.assets.logo ?? brand.assets.favicon;

  // Giờ trong ngày cho lớp tint của WeatherScene — chỉ giải ở client (mặc định
  // ban ngày) để khung không bao giờ gây lệch hydrate.
  const [isDay, setIsDay] = useState(true);
  useEffect(() => {
    const hour = new Date().getHours();
    setIsDay(hour >= 5 && hour < 18);
  }, []);

  return (
    <Box
      sx={{
        position: "fixed",
        inset: 0,
        zIndex: 1400,
        overflow: "hidden",
        bgcolor: "background.default",
      }}
    >
      {/* Light, time-reactive background shared with the landing hero. */}
      <WeatherScene isDay={isDay} />

      <Box
        sx={{
          position: "relative",
          zIndex: 3,
          height: "100%",
          display: "flex",
          flexDirection: "column",
        }}
      >
        {/* Top bar — same chrome as the signed-out landing (logo + language). */}
        <Box
          component="header"
          sx={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            px: { xs: 2.5, sm: 5 },
            py: 2.5,
            flexShrink: 0,
          }}
        >
          <Box sx={{ display: "flex", alignItems: "center", gap: 1.25 }}>
            <Image
              src={logoSrc}
              alt={brand.siteName}
              width={60}
              height={60}
              style={{ objectFit: "contain" }}
            />
            <Typography
              sx={{
                fontFamily: "var(--font-display)",
                fontWeight: 800,
                fontSize: "1.1rem",
                letterSpacing: "-0.02em",
              }}
            >
              {brand.siteName}
            </Typography>
          </Box>

          <UtilityControls notifications={false} account={false} frosted sx={{ gap: 1.25 }} />
        </Box>

        {/* Foreground: card beside the full-figure mascot (stacked on mobile,
            card first). */}
        <Box
          sx={{
            flex: 1,
            minHeight: 0,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            px: { xs: 2.5, md: 6 },
            py: { xs: 3, md: 4 },
          }}
        >
          <Box
            sx={{
              width: "100%",
              maxWidth: 1040,
              display: "flex",
              flexDirection: { xs: "column-reverse", md: "row" },
              alignItems: "center",
              justifyContent: "center",
              gap: { xs: 2.5, md: 8 },
            }}
          >
            <Box
              sx={{
                position: "relative",
                width: "100%",
                maxWidth: 460,
                flexShrink: 0,
                borderRadius: "var(--lh-radius-lg)",
                bgcolor: "background.paper",
                border: "1px solid",
                borderColor: "divider",
                boxShadow: "0 20px 60px rgba(0,0,0,0.12)",
                p: { xs: 3, sm: 4 },
              }}
            >
              {children}
            </Box>

            {/* Full-figure mascot — the same character as the landing hero.
                Hidden on the smallest screens so the card always fits. */}
            <MascotFigure
              src={clip}
              label={`${brand.siteName} mascot`}
              sx={{
                display: { xs: "none", sm: "flex" },
                width: { xs: "min(70vw, 300px)", md: "clamp(300px, 30vw, 440px)" },
                height: { xs: "min(42vh, 340px)", md: "min(72vh, 560px)" },
              }}
            />
          </Box>
        </Box>
      </Box>
    </Box>
  );
}
