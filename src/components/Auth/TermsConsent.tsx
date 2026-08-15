"use client";

// ─── Ô chấp nhận Điều khoản + Chính sách bảo mật khi đăng ký (D-389) ─────────
// Trước đó trang /signup không có bất kỳ ràng buộc nào: người ta tạo được tài
// khoản mà chưa từng được cho xem điều khoản, nên điều khoản không ràng buộc ai.
//
// Ba điều cố ý:
//  1. **Không disable nút gửi.** Theo mô hình báo lỗi 3 tầng (D-317→324), disable
//     giấu mất chỗ sai. Bấm gửi mà chưa tick ⇒ ô này đỏ + câu lỗi ngay dưới nó,
//     và con trỏ nhảy về đây.
//  2. **Hai đường dẫn mở tab mới.** Bấm vào điều khoản giữa lúc đang điền form mà
//     rời trang là mất sạch những gì đã gõ.
//  3. **Câu chữ cắt thành 5 mảnh trong bảng dịch** chứ không nội suy HTML: hai
//     đường dẫn nằm GIỮA câu, và vị trí của chúng khác nhau giữa tiếng Việt và
//     tiếng Anh ("với X và Y" vs "to the X and the Y").
import { Checkbox, FormHelperText, Link as MuiLink, Box } from "@mui/material";
import Link from "next/link";
import { useTranslation } from "@/contexts/LocaleContext";

export const TERMS_CONSENT_ID = "signup-terms-consent";

export default function TermsConsent({
  checked,
  onChange,
  error = false,
  disabled = false,
  inputRef,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  /** Đã bấm gửi mà chưa tick. */
  error?: boolean;
  disabled?: boolean;
  inputRef?: React.Ref<HTMLInputElement>;
}) {
  const { t } = useTranslation();
  const helperId = `${TERMS_CONSENT_ID}-helper-text`;
  const textId = `${TERMS_CONSENT_ID}-text`;

  const legalLink = (href: string, label: string) => (
    <MuiLink
      component={Link}
      href={href}
      // Bấm vào giữa lúc đang điền form mà rời trang là mất hết dữ liệu đã gõ.
      target="_blank"
      rel="noopener"
      sx={{ fontWeight: 600 }}
    >
      {label}
    </MuiLink>
  );

  return (
    <Box>
      <Box sx={{ display: "flex", alignItems: "flex-start" }}>
        <Checkbox
          id={TERMS_CONSENT_ID}
          checked={checked}
          disabled={disabled}
          onChange={(event) => onChange(event.target.checked)}
          // ⚠ `slotProps.input`, KHÔNG phải `inputProps`: `Checkbox` dựng trên
          // `SwitchBase`, và ở đó `inputProps` bị nuốt — thuộc tính không bao
          // giờ tới `<input>`. Đã đo lại bằng test ở đây (bẫy cũ, D-384).
          slotProps={{
            input: {
              // `ref` cũng phải đi đường này: MUI 9 bỏ `inputRef` khỏi
              // `CheckboxProps`, truyền vào là lỗi kiểu và bị nuốt lúc chạy.
              ref: inputRef,
              // Câu chữ nằm NGOÀI ô tick nên phải đặt tên cho ô bằng
              // `aria-labelledby`; thiếu `aria-describedby` thì trình đọc màn
              // hình không đọc được câu lỗi.
              "aria-labelledby": textId,
              "aria-describedby": error ? helperId : undefined,
              "aria-invalid": error || undefined,
            },
          }}
          sx={{ pt: 0.25, mr: 1, color: error ? "error.main" : undefined }}
        />
        {/* CỐ Ý không dùng `FormControlLabel`: nó bọc câu chữ trong `<label>`, và
            trình duyệt kích hoạt ô tick khi bấm vào BẤT KỲ đâu trong label — kể
            cả hai đường dẫn. Nghĩa là bấm để ĐỌC điều khoản lại vô tình thành
            ĐỒNG Ý với nó, đúng thứ tệ nhất có thể xảy ra ở một ô chấp nhận.
            `event.stopPropagation()` KHÔNG cứu được: kích hoạt label là hành vi
            gốc của trình duyệt, không phải sự kiện React lan lên (đo bằng test
            ngay cạnh file này). Đánh đổi: bấm vào chữ không còn tick được ô —
            chấp nhận, vì bản thân ô vẫn bấm được và chỗ bấm nhầm thì nguy hiểm
            hơn nhiều. */}
        <Box component="span" id={textId} sx={{ fontSize: "0.9rem", lineHeight: 1.6, pt: 1 }}>
          {t("auth.signup.consentPrefix")}
          {legalLink("/terms", t("auth.signup.consentTerms"))}
          {t("auth.signup.consentAnd")}
          {legalLink("/privacy", t("auth.signup.consentPrivacy"))}
          {t("auth.signup.consentSuffix")}
        </Box>
      </Box>
      {error ? (
        <FormHelperText id={helperId} error sx={{ mt: 0.5, ml: 0 }}>
          {t("auth.signup.consentRequired")}
        </FormHelperText>
      ) : null}
    </Box>
  );
}
