import type { ComponentType } from "react";

export interface RailItem {
  href: string;
  labelKey: string;
  icon: ComponentType<{ size?: number }>;
  badge?: number;
}

export interface RailGroup {
  labelKey?: string;
  items: RailItem[];
}
