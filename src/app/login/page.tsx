"use client";

import { Link as MuiLink } from "@mui/material";
import Link from "next/link";
import { useEffect, useState } from "react";
import AuthShell from "@/components/Auth/AuthShell";
import LoginForm from "@/components/Auth/LoginForm";
import { AUTH } from "@/configs/constants";
import { useTranslation } from "@/contexts/LocaleContext";
import { readNextParam, safeNextPath } from "@/lib/safe-next";

/** Sign-in page — the shared LoginForm (also embedded by brand landings, D-154)
 *  inside the standard auth card. */
export default function LoginPage() {
  const { t } = useTranslation();
  const [signUpHref, setSignUpHref] = useState<string>(AUTH.routes.signUp);

  useEffect(() => {
    const safe = safeNextPath(readNextParam(window.location.search));
    if (safe) {
      setSignUpHref(`${AUTH.routes.signUp}?next=${encodeURIComponent(safe)}`);
    }
  }, []);

  return (
    <AuthShell
      panel="login"
      title={t("common.signIn")}
      subtitle={t("auth.login.subtitle")}
      footer={
        <>
          {t("auth.login.noAccount")}{" "}
          <MuiLink component={Link} href={signUpHref}>
            {t("common.signUp")}
          </MuiLink>
        </>
      }
    >
      <LoginForm />
    </AuthShell>
  );
}
