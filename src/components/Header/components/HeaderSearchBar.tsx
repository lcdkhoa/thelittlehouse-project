"use client";

import { CloseOutlined, SearchOutlined } from "@mui/icons-material";
import { Box, IconButton, InputBase, useTheme } from "@mui/material";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { useTranslation } from "@/contexts/LocaleContext";

export default function HeaderSearchBar() {
  const { t } = useTranslation();
  const router = useRouter();
  const searchParams = useSearchParams();
  const theme = useTheme();
  const isDark = theme.palette.mode === "dark";
  const border = isDark ? "#30363D" : "#DDE4F5";

  const [value, setValue] = useState("");

  // Sync state with URL search param
  useEffect(() => {
    setValue(searchParams.get("q") ?? "");
  }, [searchParams]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const params = new URLSearchParams(searchParams.toString());
    if (value.trim()) {
      params.set("q", value.trim());
    } else {
      params.delete("q");
    }
    // Always navigate to /courses directory when searching from the header
    router.push(`/courses?${params.toString()}`);
  };

  const handleClear = () => {
    setValue("");
    const params = new URLSearchParams(searchParams.toString());
    params.delete("q");
    router.push(`/courses?${params.toString()}`);
  };

  return (
    <Box
      component="form"
      onSubmit={handleSubmit}
      sx={{
        display: { xs: "none", sm: "flex" },
        alignItems: "center",
        height: 36,
        px: 1.5,
        width: { sm: 180, md: 260, lg: 320 },
        borderRadius: "10px",
        border: `1px solid ${border}`,
        backgroundColor: isDark ? "rgba(255, 255, 255, 0.02)" : "rgba(0, 0, 0, 0.01)",
        transition: "all 0.2s ease",
        "&:hover": {
          borderColor: isDark ? "#388ED1" : "#1E88E5",
          backgroundColor: isDark ? "rgba(255, 255, 255, 0.04)" : "rgba(0, 0, 0, 0.02)",
        },
        "&:focus-within": {
          borderColor: "primary.main",
          backgroundColor: isDark ? "rgba(255, 255, 255, 0.05)" : "#fff",
          boxShadow: `0 0 0 2px ${theme.palette.primary.main}1a`,
        },
      }}
    >
      <SearchOutlined
        sx={{
          fontSize: 18,
          color: isDark ? "#8B949E" : "#3D5A8A",
          cursor: "pointer",
          transition: "color 0.2s ease",
          "&:hover": {
            color: theme.palette.primary.main,
          },
        }}
        onClick={handleSubmit}
      />
      <InputBase
        placeholder={t("courses.index.searchPlaceholder")}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        sx={{
          ml: 1,
          flex: 1,
          fontSize: "0.85rem",
          fontFamily: "var(--font-body)",
          color: "text.primary",
          "& input::placeholder": {
            color: isDark ? "#8B949E" : "#7E86A6",
            opacity: 1,
          },
        }}
      />
      {value ? (
        <IconButton
          onClick={handleClear}
          size="small"
          sx={{
            p: 0.25,
            color: isDark ? "#8B949E" : "#7E86A6",
            "&:hover": {
              color: "error.main",
            },
          }}
        >
          <CloseOutlined sx={{ fontSize: 16 }} />
        </IconButton>
      ) : null}
    </Box>
  );
}
