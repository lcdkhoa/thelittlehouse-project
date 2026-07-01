"use client";

import type { ReactNode, ComponentProps } from "react";
import { Badge, type BadgeProps } from "@mui/material";
import { LockOutlined } from "@mui/icons-material";

export interface ModernPremiumFeatureProps extends Omit<BadgeProps, "children" | "badgeContent"> {
  icon: ReactNode;
  allowed: boolean;
  lockIconProps?: ComponentProps<typeof LockOutlined>;
}

/**
 * ModernPremiumFeature wraps an icon or content with a LockOutlined badge
 * when a premium feature is not allowed/entitled for the current plan.
 */
export default function ModernPremiumFeature({
  icon,
  allowed,
  lockIconProps,
  ...badgeProps
}: ModernPremiumFeatureProps) {
  if (allowed) {
    return <>{icon}</>;
  }

  return (
    <Badge
      badgeContent={
        <LockOutlined
          sx={{ fontSize: 10, color: "warning.main", ...lockIconProps?.sx }}
          {...lockIconProps}
        />
      }
      {...badgeProps}
    >
      {icon}
    </Badge>
  );
}
