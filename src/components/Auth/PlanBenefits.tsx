"use client";

import Link from "next/link";
import ModernMarginRow from "@/components/ModernMarginRow";
import { ArrowIcon, CheckIcon } from "@/components/icons";
import { Box, Typography } from "@mui/material";
import { FEATURE_CATEGORY_ORDER } from "@/configs/features";
import { useTranslation } from "@/contexts/LocaleContext";

/** A number this large or larger reads as "unlimited" — the same convention
 *  /pricing uses (PricingTable), so the two surfaces never disagree. */
const UNLIMITED_THRESHOLD = 999_999;

export interface PlanBenefit {
  key: string;
  category: string;
  valueType: "boolean" | "number" | "enum";
  unit: string | null;
  value: boolean | number | string;
}

export interface PlanBenefitsProps {
  tier: string;
  benefits: PlanBenefit[];
  seatsUsed?: number;
}

/**
 * "What does my plan actually give me" — the feature matrix column for the
 * user's own plan, grouped by category. Values are resolved server-side on the
 * plan (never with the admin bypass), so this shows the PLAN's entitlements.
 */
export default function PlanBenefits({ tier, benefits, seatsUsed }: PlanBenefitsProps) {
  const { t } = useTranslation();

  const groups = FEATURE_CATEGORY_ORDER.map((category) => ({
    category,
    items: benefits.filter((b) => b.category === category),
  })).filter((g) => g.items.length > 0);

  return (
    <Box>
      <Typography variant="h6" sx={{ fontWeight: 700, mb: 1 }}>
        {t("account.payment.benefitsTitle", { plan: tier.toUpperCase() })}
      </Typography>

      {groups.map((group) => (
        <Box key={group.category} sx={{ mt: 2.5 }}>
          <Typography
            variant="subtitle2"
            component="h3"
            color="text.secondary"
            sx={{ textTransform: "uppercase", fontWeight: 800, letterSpacing: "0.06em" }}
          >
            {t(`features.category.${group.category}`)}
          </Typography>
          <Box component="ul" sx={{ listStyle: "none", m: 0, p: 0 }}>
            {group.items.map((b) => (
              <ModernMarginRow key={b.key} component="li" margin={<BenefitValue benefit={b} />}>
                {t(`features.names.${b.key}`)}
                {b.key === "max_active_students" && seatsUsed != null ? (
                  <Box
                    component="span"
                    sx={{ color: "text.secondary", fontSize: "var(--lh-text-xs)" }}
                  >
                    {` · ${t("account.payment.inUseCount", { n: seatsUsed })}`}
                  </Box>
                ) : null}
              </ModernMarginRow>
            ))}
          </Box>
        </Box>
      ))}

      <Box sx={{ mt: 3 }}>
        <Typography
          component={Link}
          href="/pricing"
          variant="body2"
          sx={{
            display: "inline-flex",
            alignItems: "center",
            gap: 0.5,
            fontWeight: 700,
            color: "primary.main",
            textDecoration: "none",
          }}
        >
          {t("account.payment.comparePlans")}
          <ArrowIcon size={16} />
        </Typography>
      </Box>
    </Box>
  );
}

function BenefitValue({ benefit }: { benefit: PlanBenefit }) {
  const { t } = useTranslation();

  if (benefit.valueType === "boolean") {
    return benefit.value ? (
      <CheckIcon size={20} sx={{ color: "success.main" }} />
    ) : (
      <Typography variant="body2" color="text.disabled" sx={{ fontWeight: 600 }}>
        {t("account.payment.benefitNone")}
      </Typography>
    );
  }

  if (benefit.valueType === "number") {
    const n = Number(benefit.value);
    // The registry's `unit` is an English key ("student", "device"), not display
    // text — it goes through i18n or it leaks into the Vietnamese UI.
    const unit = benefit.unit ? t(`features.units.${benefit.unit}`) : "";
    return (
      <Typography variant="body2" sx={{ fontWeight: 700, color: "primary.main" }}>
        {n >= UNLIMITED_THRESHOLD ? t("pricing.unlimited") : `${n}${unit ? ` ${unit}` : ""}`}
      </Typography>
    );
  }

  return (
    <Typography variant="body2" sx={{ fontWeight: 700, color: "primary.main" }}>
      {String(benefit.value)}
    </Typography>
  );
}
