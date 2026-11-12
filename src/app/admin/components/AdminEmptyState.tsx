"use client";

import { Button } from "@mui/material";
import { SearchIcon, XIcon } from "@/components/icons";
import ModernEmptyState from "@/components/ModernEmptyState";
import { useTranslation } from "@/contexts/LocaleContext";

export interface AdminEmptyStateProps {
  message: string;
  onClearFilters?: () => void;
}

export default function AdminEmptyState({ message, onClearFilters }: AdminEmptyStateProps) {
  const { t } = useTranslation();

  return (
    <ModernEmptyState
      icon={<SearchIcon size={32} />}
      description={message}
      action={
        onClearFilters ? (
          <Button
            variant="outlined"
            size="small"
            onClick={onClearFilters}
            sx={{ display: "inline-flex", alignItems: "center", gap: 0.5 }}
          >
            <XIcon size={16} />
            {t("admin.empty.clearFilters")}
          </Button>
        ) : undefined
      }
    />
  );
}
