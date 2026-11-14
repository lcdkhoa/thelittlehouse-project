"use client";

import NextLink from "next/link";
import Box from "@mui/material/Box";
import Link from "@mui/material/Link";
import Typography from "@mui/material/Typography";
import { ArrowIcon } from "@/components/icons";
import { useTranslation } from "@/contexts/LocaleContext";
import { formatVnd } from "@/utils/format";

export interface PlanSummary {
  key: string;
  name: string;
  seatCap: number | null;
  monthly: number | null;
}

export default function PlanSummaryStrip({
  plans,
  currentKey,
}: {
  plans: PlanSummary[];
  currentKey: string;
}) {
  const { t, locale } = useTranslation();

  return (
    <Box>
      <Typography component="h2" sx={{ fontSize: "var(--lh-text-lg)", fontWeight: 700, mb: 2 }}>
        {t("account.payment.plansTitle")}
      </Typography>
      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: {
            xs: "minmax(0, 1fr)",
            sm: `repeat(${plans.length}, minmax(0, 1fr))`,
          },
          gap: 2,
        }}
      >
        {plans.map((plan) => {
          const isCurrent = plan.key === currentKey;
          const price =
            plan.monthly != null && plan.monthly > 0
              ? `${formatVnd(plan.monthly, locale)}${t("account.payment.perMonth")}`
              : plan.key === "free"
                ? formatVnd(0, locale)
                : null;

          return (
            <Box
              key={plan.key}
              sx={{
                border: "1px solid",
                borderColor: isCurrent ? "primary.main" : "divider",
                borderRadius: "var(--lh-radius-md)",
                p: 2,
              }}
            >
              {isCurrent ? (
                <Typography
                  sx={{
                    fontSize: "var(--lh-text-xs)",
                    color: "primary.main",
                    fontWeight: 700,
                  }}
                >
                  {t("account.payment.inUse")}
                </Typography>
              ) : null}
              <Typography sx={{ fontWeight: 700 }}>{plan.name}</Typography>
              {plan.seatCap !== null ? (
                <Typography sx={{ fontSize: "var(--lh-text-sm)", color: "text.secondary" }}>
                  {t("account.payment.studentsN", { n: plan.seatCap })}
                </Typography>
              ) : null}
              {price !== null ? (
                <Typography sx={{ fontSize: "var(--lh-text-sm)", color: "text.secondary" }}>
                  {price}
                </Typography>
              ) : null}
            </Box>
          );
        })}
      </Box>
      <Link
        component={NextLink}
        href="/pricing"
        sx={{
          display: "inline-flex",
          alignItems: "center",
          gap: 1,
          mt: 2,
          color: "primary.main",
          fontSize: "var(--lh-text-sm)",
        }}
      >
        {t("account.payment.compareAll")}
        <ArrowIcon size={16} />
      </Link>
    </Box>
  );
}
