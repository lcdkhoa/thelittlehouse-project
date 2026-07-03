"use client";

import { CloseOutlined, SearchOutlined } from "@mui/icons-material";
import { Box, IconButton, InputBase } from "@mui/material";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { useTranslation } from "@/contexts/LocaleContext";

export default function HeaderSearchBar() {
  const { t } = useTranslation();
  const router = useRouter();
  const searchParams = useSearchParams();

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
      sx={(theme) => ({
        display: { xs: "none", sm: "flex" },
        alignItems: "center",
        height: 36,
        px: 1.5,
        width: { sm: 180, md: 260, lg: 320 },
        borderRadius: "10px",
        border: "1px solid",
        borderColor: "divider",
        backgroundColor: "rgba(0, 0, 0, 0.01)",
        transition: "all 0.2s ease",
        "&:hover": {
          borderColor: "primary.main",
          backgroundColor: "rgba(0, 0, 0, 0.02)",
        },
        "&:focus-within": {
          borderColor: "primary.main",
          backgroundColor: "background.paper",
          boxShadow: `0 0 0 2px rgba(${(theme.vars || theme).palette.primary.mainChannel} / 0.1)`,
        },
        ...theme.applyStyles("dark", {
          backgroundColor: "rgba(255, 255, 255, 0.02)",
          "&:hover": {
            borderColor: "primary.main",
            backgroundColor: "rgba(255, 255, 255, 0.04)",
          },
          "&:focus-within": {
            borderColor: "primary.main",
            backgroundColor: "rgba(255, 255, 255, 0.05)",
            boxShadow: `0 0 0 2px rgba(${(theme.vars || theme).palette.primary.mainChannel} / 0.1)`,
          },
        }),
      })}
    >
      <SearchOutlined
        sx={{
          fontSize: 18,
          color: "text.secondary",
          cursor: "pointer",
          transition: "color 0.2s ease",
          "&:hover": {
            color: "primary.main",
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
            color: "text.disabled",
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
            color: "text.secondary",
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
