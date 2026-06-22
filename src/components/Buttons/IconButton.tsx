import { IconButton, type IconButtonProps, type SxProps, type Theme } from "@mui/material";
import type React from "react";

interface IconButtonWrapperProps extends Omit<IconButtonProps, "children"> {
  children: React.ReactNode;
  sx?: SxProps<Theme>;
}

export default function IconButtonWrapper({ children, sx, ...props }: IconButtonWrapperProps) {
  return (
    <IconButton
      {...props}
      sx={{
        background: "transparent",
        transition: "background 0.2s",
        "&:hover": {
          background: "#e6eefc",
        },
        borderRadius: "12px",
        p: 1.5,
        ...sx,
      }}
    >
      {children}
    </IconButton>
  );
}
