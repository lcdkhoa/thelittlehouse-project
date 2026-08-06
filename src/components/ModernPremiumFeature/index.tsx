"use client";

import type { ReactNode, ComponentProps } from "react";
import { Badge, type BadgeProps } from "@mui/material";
import { LockIcon } from "@/components/icons";

export interface ModernPremiumFeatureProps extends Omit<BadgeProps, "children" | "badgeContent"> {
  icon: ReactNode;
  allowed: boolean;
  lockIconProps?: ComponentProps<typeof LockIcon>;
}

/**
 * ModernPremiumFeature wraps an icon or content with a lock badge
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
        <LockIcon
          size={10}
          data-testid="lock-icon"
          sx={{ color: "warning.main", ...lockIconProps?.sx }}
          {...lockIconProps}
        />
      }
      {...badgeProps}
    >
      {icon}
    </Badge>
  );
}
