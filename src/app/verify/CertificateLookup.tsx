"use client";

// ─── Ô nhập mã chứng chỉ (D-388) ─────────────────────────────────────────────
// Trước đây chỉ có `/verify/[code]`: quét QR thì mở được, còn ai cầm tờ chứng
// chỉ IN RA và muốn gõ mã thì không có chỗ nào để gõ. Trang này lấp đúng chỗ đó.
//
// Báo lỗi theo mô hình 3 tầng (D-317→324): mã sai dạng là lỗi thuộc về ĐÚNG MỘT
// ô ⇒ viền đỏ + helper text ngay dưới ô, KHÔNG toast. Nút gửi không bị disable —
// disable giấu mất chỗ sai; bấm rồi mới hiện lỗi và đưa con trỏ về ô.
import { Box, Paper, Typography } from "@mui/material";
import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import ModernButton from "@/components/ModernButton";
import ModernTextField from "@/components/ModernTextField";
import { useTranslation } from "@/contexts/LocaleContext";
import { normalizeCertCode } from "@/lib/cert-code-format";

export default function CertificateLookup() {
  const { t } = useTranslation();
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [value, setValue] = useState("");
  const [error, setError] = useState(false);

  function submit(event: FormEvent) {
    event.preventDefault();
    const code = normalizeCertCode(value);
    if (!code) {
      setError(true);
      inputRef.current?.focus();
      return;
    }
    router.push(`/verify/${code}`);
  }

  return (
    <Paper
      component="form"
      onSubmit={submit}
      elevation={0}
      sx={{ p: 4, borderRadius: 1, border: "1px solid", borderColor: "divider" }}
    >
      <Typography variant="h5" sx={{ mb: 1 }}>
        {t("verify.lookupTitle")}
      </Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
        {t("verify.lookupDesc")}
      </Typography>

      <ModernTextField
        // `id` là bắt buộc: thiếu nó MUI không nối `aria-describedby`, và trình
        // đọc màn hình không đọc được câu lỗi (D-317).
        id="cert-code"
        inputRef={inputRef}
        labelPlacement="above"
        label={t("verify.lookupLabel")}
        placeholder={t("verify.lookupPlaceholder")}
        value={value}
        onChange={(e) => {
          setValue(e.target.value);
          // Đã đỏ rồi thì soát lại ngay khi gõ, để lỗi biến mất đúng lúc người
          // ta sửa xong — chứ không bắt bấm gửi lần nữa mới biết.
          if (error && normalizeCertCode(e.target.value)) setError(false);
        }}
        error={error}
        helperText={error ? t("verify.lookupInvalid") : t("verify.lookupHint")}
        fullWidth
        autoComplete="off"
        spellCheck={false}
        slotProps={{ htmlInput: { style: { textTransform: "uppercase" } } }}
      />

      <Box sx={{ mt: 3 }}>
        <ModernButton type="submit" withArrow>
          {t("verify.lookupSubmit")}
        </ModernButton>
      </Box>
    </Paper>
  );
}
