"use client";

import { Box, MenuItem, Paper, Select, SelectChangeEvent, Typography } from "@mui/material";
import { useTranslation } from "@/contexts/LocaleContext";
import { useTheme } from "@/contexts/ThemeContext";

/**
 * Appearance settings card on the account page.
 * Lets users switch between Light and Dark themes.
 */
export default function AppearanceSection() {
  const { theme, toggleTheme } = useTheme();
  const { t } = useTranslation();

  const handleChange = (e: SelectChangeEvent<"light" | "dark">) => {
    const val = e.target.value;
    if (val !== theme) {
      toggleTheme();
    }
  };

  return (
    <Paper
      elevation={1}
      sx={{ p: 3, mt: 3, borderRadius: "16px", border: "1px solid", borderColor: "divider" }}
    >
      <Box
        sx={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: 2,
        }}
      >
        <Box>
          <Typography variant="h6" sx={{ mb: 0.5 }}>
            {t("account.appearance.title")}
          </Typography>
          <Typography variant="body2" color="text.secondary">
            {t("account.appearance.description")}
          </Typography>
        </Box>
        <Select
          value={theme}
          onChange={handleChange}
          size="small"
          sx={{
            minWidth: 160,
            borderRadius: "10px",
            "& .MuiOutlinedInput-notchedOutline": {
              borderColor: "divider",
            },
          }}
        >
          <MenuItem value="light">{t("account.appearance.light")}</MenuItem>
          <MenuItem value="dark">{t("account.appearance.dark")}</MenuItem>
        </Select>
      </Box>
    </Paper>
  );
}
