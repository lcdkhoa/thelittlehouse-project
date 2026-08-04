"use client";

import { Link as MuiLink } from "@mui/material";
import Link from "next/link";
import AuthShell from "@/components/Auth/AuthShell";
import LoginForm from "@/components/Auth/LoginForm";
import { AUTH } from "@/configs/constants";
import { useTranslation } from "@/contexts/LocaleContext";

/** Sign-in page — the shared LoginForm (also embedded by brand landings, D-154)
 *  inside the standard auth card. */
export default function LoginPage() {
  const { t } = useTranslation();

  return (
    <AuthShell
      panel="login"
      title={t("common.signIn")}
      subtitle={t("auth.login.subtitle")}
      footer={
        <>
          {t("auth.login.noAccount")}{" "}
          <MuiLink component={Link} href={AUTH.routes.signUp}>
            {t("common.signUp")}
          </MuiLink>
        </>
      }
    >
      <LoginForm />
    </AuthShell>
  );
}
