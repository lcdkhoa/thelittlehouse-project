"use client";

import { Box, Button, Container, Stack } from "@mui/material";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslation } from "@/contexts/LocaleContext";

/** Top nav for the admin console (Users / Courses), with active-link styling. */
export default function AdminNav() {
  const pathname = usePathname();
  const { t } = useTranslation();

  const items = [
    { href: "/admin/users", label: t("admin.nav.users") },
    { href: "/admin/courses", label: t("admin.nav.courses") },
    { href: "/admin/notifications", label: t("admin.nav.notifications") },
  ];

  return (
    <Box sx={{ borderBottom: "1px solid", borderColor: "divider" }}>
      <Container maxWidth="lg" sx={{ py: 1 }}>
        <Stack direction="row" spacing={1}>
          {items.map((it) => {
            const active = pathname === it.href || pathname.startsWith(`${it.href}/`);
            return (
              <Button
                key={it.href}
                component={Link}
                href={it.href}
                size="small"
                variant={active ? "contained" : "text"}
              >
                {it.label}
              </Button>
            );
          })}
        </Stack>
      </Container>
    </Box>
  );
}
