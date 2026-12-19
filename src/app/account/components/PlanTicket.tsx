"use client";

import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import { ArrowIcon, RotateRightIcon, SwapHorizontalIcon } from "@/components/icons";
import ModernMarginRow from "@/components/ModernMarginRow";
import ModernAlert from "@/components/ModernAlert";
import ModernButton from "@/components/ModernButton";
import ModernStubCard from "@/components/ModernStubCard";
import { useTranslation } from "@/contexts/LocaleContext";
import type { AccountTicketData } from "@/lib/account-ticket";
import { formatDate, formatVnd } from "@/utils/format";
import { ticketVariant } from "./ticket-variant";

const MS_PER_DAY = 86_400_000;
const EXPIRING_SOON_DAYS = 7;

export interface PlanTicketProps {
  data: AccountTicketData;
  planName: string;
  monthlyPrice: number | null;
}

export default function PlanTicket({ data, planName, monthlyPrice }: PlanTicketProps) {
  const { t, locale } = useTranslation();
  const [mounted, setMounted] = useState(false);

  useEffect(() => setMounted(true), []);

  const variant = ticketVariant(data);
  const expiresAt = data.tierExpiresAt ? new Date(data.tierExpiresAt) : null;
  const graceEnd = data.graceEndsAt ? new Date(data.graceEndsAt) : null;
  const daysRemaining =
    expiresAt && mounted
      ? Math.max(0, Math.ceil((expiresAt.getTime() - Date.now()) / MS_PER_DAY))
      : null;
  const expiringSoon =
    data.phase === "active" && daysRemaining !== null && daysRemaining <= EXPIRING_SOON_DAYS;

  if (variant !== "paid" && variant !== "free" && variant !== "admin") {
    return null;
  }

  const paidPrice =
    data.period !== null
      ? `${formatVnd(data.period.amount, locale)} / ${t(`pricing.interval.${data.period.interval}`)}`
      : variant === "paid" && monthlyPrice !== null
        ? `${formatVnd(monthlyPrice, locale)} / ${t("pricing.interval.MONTH")}`
        : null;

  let stub: ReactNode;
  if (variant === "paid") {
    stub = (
      <>
        {data.phase === "grace" && expiresAt ? (
          <ModernAlert severity="warning">
            {graceEnd
              ? t("account.payment.graceAlert", {
                  date: formatDate(expiresAt, locale),
                  graceEnd: formatDate(graceEnd, locale),
                })
              : t("account.payment.graceExpiredSoon", {
                  date: formatDate(expiresAt, locale),
                })}
          </ModernAlert>
        ) : null}
        <Typography
          sx={{
            fontFamily: "var(--font-display)",
            fontWeight: 800,
            fontSize: "var(--lh-text-lg)",
          }}
        >
          {planName}
        </Typography>
        {paidPrice ? (
          <Typography sx={{ fontSize: "var(--lh-text-sm)" }}>{paidPrice}</Typography>
        ) : null}
        <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1 }}>
          <ModernButton
            buttonVariant="primary"
            href={data.renewUrl ?? `/upgrade?plan=${data.planKey}`}
            startIcon={<RotateRightIcon size={16} />}
          >
            {t("account.payment.renew")}
          </ModernButton>
          <ModernButton
            buttonVariant="secondary"
            href="/pricing"
            startIcon={<SwapHorizontalIcon size={16} />}
          >
            {t("account.payment.changePlan")}
          </ModernButton>
        </Box>
      </>
    );
  } else if (variant === "free") {
    stub = (
      <>
        <Typography
          sx={{
            fontFamily: "var(--font-display)",
            fontWeight: 800,
            fontSize: "var(--lh-text-lg)",
          }}
        >
          {planName}
        </Typography>
        <Typography sx={{ fontSize: "var(--lh-text-sm)" }}>
          {t("account.payment.freeNudge")}
        </Typography>
        <ModernButton buttonVariant="primary" href="/pricing" startIcon={<ArrowIcon size={16} />}>
          {t("account.payment.register")}
        </ModernButton>
      </>
    );
  } else {
    stub = (
      <Typography sx={{ fontSize: "var(--lh-text-sm)" }}>
        {t("account.ticket.adminNoPlan")}
      </Typography>
    );
  }

  return (
    <ModernStubCard
      aria-label={t("account.payment.title")}
      tone={variant === "paid" ? "foil" : "plain"}
      {...(variant === "paid"
        ? { plan: data.planKey === "ultra" ? ("ultra" as const) : ("premium" as const) }
        : {})}
      stub={stub}
    >
      <Box component="ul" sx={{ listStyle: "none", m: 0, p: 0 }}>
        {variant === "admin" ? (
          <ModernMarginRow component="li" margin={t("account.role.label")}>
            {t("account.role.admin")}
          </ModernMarginRow>
        ) : (
          <>
            {data.period ? (
              <ModernMarginRow component="li" margin={t("account.payment.periodLabel")}>
                {`${t(`pricing.interval.${data.period.interval}`)} · ${formatVnd(
                  data.period.amount,
                  locale,
                )}`}
              </ModernMarginRow>
            ) : null}
            {data.tierStartedAt ? (
              <ModernMarginRow component="li" margin={t("account.payment.startedLabel")}>
                {formatDate(new Date(data.tierStartedAt), locale)}
              </ModernMarginRow>
            ) : null}
            {data.seats ? (
              <ModernMarginRow component="li" margin={t("account.payment.seatsLabel")}>
                {`${data.seats.used} / ${data.seats.limit}`}
              </ModernMarginRow>
            ) : null}
            {expiresAt ? (
              <ModernMarginRow
                component="li"
                tone={expiringSoon || data.phase === "grace" ? "warning" : "default"}
                margin={t("account.payment.expiresLabel")}
              >
                {data.phase === "active" && mounted && daysRemaining !== null
                  ? `${formatDate(expiresAt, locale)} · ${t("account.payment.daysRemaining", {
                      n: daysRemaining,
                    })}`
                  : formatDate(expiresAt, locale)}
              </ModernMarginRow>
            ) : null}
          </>
        )}
      </Box>
    </ModernStubCard>
  );
}
