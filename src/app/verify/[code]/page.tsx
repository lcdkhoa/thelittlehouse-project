import type { Metadata } from "next";
import { headers } from "next/headers";
import { BanIcon, VerifiedBadgeIcon } from "@/components/icons";
import { Box, Chip, Container, Paper, Stack, Typography } from "@mui/material";
import ModernBreadcrumb from "@/components/ModernBreadcrumb";
import { getLocale, getT } from "@/i18n/server";
import { clientIpFromHeaders } from "@/lib/client-ip";
import { prisma } from "@/lib/prisma";
import { enforceRateLimit, RateLimitError } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ code: string }>;
}): Promise<Metadata> {
  const { code } = await params;
  const t = await getT();
  return { title: `${t("verify.pageTitle")} ${code}` };
}

export default async function VerifyPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const t = await getT();
  const locale = await getLocale();

  const ip = clientIpFromHeaders(await headers());
  let rateLimited = false;
  try {
    await enforceRateLimit("verify-cert:" + ip, { name: "verify-cert", limit: 60, windowSec: 60 });
  } catch (err) {
    if (err instanceof RateLimitError) {
      rateLimited = true;
    } else {
      throw err;
    }
  }

  const cert = rateLimited
    ? null
    : await prisma.certificate.findUnique({
        where: { code },
        select: {
          studentName: true,
          courseTitle: true,
          issuerName: true,
          issuedAt: true,
          revoked: true,
        },
      });

  const dateFmt = new Intl.DateTimeFormat(locale === "vi" ? "vi-VN" : "en-US", {
    dateStyle: "long",
  });

  return (
    <Container maxWidth="sm" sx={{ py: 6 }}>
      <ModernBreadcrumb
        items={[{ label: t("common.home"), href: "/" }, { label: t("verify.pageTitle") }]}
        sx={{ mb: 2 }}
      />
      <Paper
        elevation={0}
        sx={{
          p: 4,
          borderRadius: "var(--lh-radius-md)",
          border: "1px solid",
          borderColor: "divider",
        }}
      >
        {rateLimited ? (
          <Stack spacing={1} sx={{ alignItems: "center" }}>
            <BanIcon size={48} sx={{ color: "error.main" }} />
            <Typography variant="h6" sx={{ fontWeight: 700 }}>
              {t("verify.rateLimited")}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              {t("verify.rateLimitedDesc")}
            </Typography>
            <Typography variant="caption" color="text.secondary">
              {t("verify.credential")}: {code}
            </Typography>
          </Stack>
        ) : !cert ? (
          <Stack spacing={1} sx={{ alignItems: "center" }}>
            <BanIcon size={48} sx={{ color: "error.main" }} />
            <Typography variant="h6" sx={{ fontWeight: 700 }}>
              {t("verify.notFound")}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              {t("verify.notFoundDesc")}
            </Typography>
            <Typography variant="caption" color="text.secondary">
              {t("verify.credential")}: {code}
            </Typography>
          </Stack>
        ) : cert.revoked ? (
          <Stack spacing={1.5} sx={{ alignItems: "center" }}>
            <BanIcon size={48} sx={{ color: "error.main" }} />
            <Chip color="error" label={t("verify.revoked")} />
            <Typography variant="h5" sx={{ fontWeight: 700 }}>
              {cert.studentName}
            </Typography>
            <Typography color="text.secondary">{cert.courseTitle}</Typography>
            <Typography variant="caption" color="text.secondary">
              {t("verify.credential")}: {code}
            </Typography>
          </Stack>
        ) : (
          <Stack spacing={1.5} sx={{ alignItems: "center" }}>
            <VerifiedBadgeIcon size={48} sx={{ color: "success.main" }} />
            <Chip color="success" label={t("verify.valid")} />
            <Typography variant="h5" sx={{ fontWeight: 700, textAlign: "center" }}>
              {cert.studentName}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              {t("verify.completed")}
            </Typography>
            <Typography sx={{ fontWeight: 600, textAlign: "center" }}>
              {cert.courseTitle}
            </Typography>
            <Box sx={{ textAlign: "center", mt: 1 }}>
              <Typography variant="body2" color="text.secondary">
                {t("verify.issuedOn")} {dateFmt.format(cert.issuedAt)}
              </Typography>
              {cert.issuerName && (
                <Typography variant="body2" color="text.secondary">
                  {t("verify.issuedBy")} {cert.issuerName}
                </Typography>
              )}
              <Typography variant="caption" color="text.secondary">
                {t("verify.credential")}: {code}
              </Typography>
            </Box>
          </Stack>
        )}
      </Paper>
    </Container>
  );
}
