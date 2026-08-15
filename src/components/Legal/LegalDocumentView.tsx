// ─── Khung hiển thị một văn bản pháp lý (D-388) ──────────────────────────────
// Dùng chung cho `/terms` và `/privacy`. Thuần trình bày: nhận một
// `LegalDocument` đã chọn theo ngôn ngữ ở tầng trang, không tự chọn.
//
// Điều được ĐÁNH SỐ và có `id="dieu-<n>"` để dẫn chiếu được: khi có tranh chấp,
// người ta cần trỏ vào đúng một điều, và một đường dẫn tới đúng điều đó thì hơn
// hẳn câu "xem mục ở giữa trang".
import { Box, Container, Divider, Typography } from "@mui/material";
import ModernBreadcrumb from "@/components/ModernBreadcrumb";
import type { LegalDocument } from "./content";

export default function LegalDocumentView({
  doc,
  effectiveDate,
  homeLabel,
  contactEmail,
}: {
  doc: LegalDocument;
  /** Ngày hiệu lực đã định dạng theo ngôn ngữ đang đọc. */
  effectiveDate: string;
  homeLabel: string;
  /** Email liên hệ của brand; vắng ⇒ không in khối liên hệ. */
  contactEmail?: string;
}) {
  return (
    <Container maxWidth="md" sx={{ py: { xs: 4, md: 6 } }}>
      <ModernBreadcrumb
        items={[{ label: homeLabel, href: "/" }, { label: doc.title }]}
        sx={{ mb: 2 }}
      />

      <Typography variant="h1" sx={{ fontSize: { xs: "2rem", md: "2.5rem" } }}>
        {doc.title}
      </Typography>
      <Typography variant="body2" sx={{ mt: 1.5, color: "text.disabled" }}>
        {doc.effectiveLabel} {effectiveDate}
      </Typography>
      <Typography sx={{ mt: 3, color: "text.secondary", maxWidth: "70ch" }}>{doc.intro}</Typography>

      <Divider sx={{ my: 4 }} />

      <Box component="ol" sx={{ listStyle: "none", m: 0, p: 0, display: "grid", gap: 4.5 }}>
        {doc.sections.map((section) => (
          <Box component="li" key={section.number} id={`dieu-${section.number}`}>
            <Typography variant="h2" sx={{ fontSize: { xs: "1.2rem", md: "1.35rem" } }}>
              {section.number}. {section.heading}
            </Typography>

            {section.paragraphs.map((paragraph) => (
              <Typography key={paragraph} sx={{ mt: 1.75, maxWidth: "70ch", lineHeight: 1.75 }}>
                {paragraph}
              </Typography>
            ))}

            {section.bullets ? (
              <Box
                component="ul"
                sx={{ listStyle: "none", m: 0, mt: 2, p: 0, display: "grid", gap: 1.25 }}
              >
                {section.bullets.map((bullet) => (
                  <Box
                    component="li"
                    key={bullet}
                    sx={{ position: "relative", pl: 2.5, maxWidth: "70ch", lineHeight: 1.7 }}
                  >
                    <Box
                      aria-hidden
                      sx={{
                        position: "absolute",
                        left: 0,
                        top: "0.75em",
                        width: 10,
                        height: "1px",
                        bgcolor: "primary.200",
                      }}
                    />
                    {bullet}
                  </Box>
                ))}
              </Box>
            ) : null}
          </Box>
        ))}
      </Box>

      <Divider sx={{ my: 4 }} />

      <Typography variant="body2" sx={{ color: "text.secondary", maxWidth: "70ch" }}>
        {doc.closing}
      </Typography>

      {contactEmail ? (
        <Typography variant="body2" sx={{ mt: 2 }}>
          <Box component="a" href={`mailto:${contactEmail}`} sx={{ color: "primary.main" }}>
            {contactEmail}
          </Box>
        </Typography>
      ) : null}
    </Container>
  );
}
