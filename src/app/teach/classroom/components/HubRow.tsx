"use client";

import { Box, Stack, Typography } from "@mui/material";
import type { ReactNode } from "react";

export type RowTone = "info" | "warning" | "error";

/**
 * Một dòng trong hàng đợi của khu quản lý (mockup: "Cần chấm" / "Cần chú ý").
 *
 * Cả dòng bấm được cho tiện chuột, nhưng bản thân dòng KHÔNG mang `role="button"`
 * và không nhận focus: mỗi dòng đã chứa một nút hành động thật ở bên phải, và một
 * control tương tác lồng trong một control tương tác khác là ARIA sai — trình đọc
 * màn hình sẽ đọc thành hai nút chồng nhau. Người dùng bàn phím / trình đọc màn
 * hình đi qua nút bên phải; vùng click rộng chỉ là tiện ích cho chuột.
 */
export default function HubRow({
  tone,
  avatar,
  title,
  meta,
  side,
  onOpen,
}: {
  tone: RowTone;
  avatar: ReactNode;
  title: ReactNode;
  meta: ReactNode;
  side: ReactNode;
  onOpen: () => void;
}) {
  return (
    <Box
      onClick={onOpen}
      sx={{
        display: "grid",
        gridTemplateColumns: "34px 1fr auto",
        alignItems: "center",
        gap: 1.5,
        px: { xs: 2, sm: 2.5 },
        py: 1.5,
        cursor: "pointer",
        borderLeft: "3px solid",
        borderLeftColor: `${tone}.main`,
        borderBottom: "1px solid",
        borderBottomColor: "divider",
        "&:last-of-type": { borderBottom: 0 },
        "&:hover": { backgroundColor: "action.hover" },
        // Nút bên trong tự lo trạng thái focus của nó.
        "&:focus-within": { backgroundColor: "action.hover" },
      }}
    >
      {avatar}
      <Box sx={{ minWidth: 0 }}>
        <Typography variant="body2" sx={{ fontWeight: 600, lineHeight: 1.35 }}>
          {title}
        </Typography>
        <Stack
          direction="row"
          sx={{
            alignItems: "center",
            gap: 0.75,
            flexWrap: "wrap",
            mt: 0.25,
            color: "text.secondary",
            fontSize: "0.78rem",
          }}
        >
          {meta}
        </Stack>
      </Box>
      <Stack direction="row" sx={{ alignItems: "center", gap: 1.25, flexShrink: 0 }}>
        {side}
      </Stack>
    </Box>
  );
}

/** Dấu chấm ngăn cách giữa các mẩu meta trên cùng một dòng. */
export function MetaDot() {
  return (
    <Box component="span" aria-hidden sx={{ color: "divider" }}>
      ·
    </Box>
  );
}
