"use client";

import { Box, Popover, Stack, Typography } from "@mui/material";
import { useId, useRef, useState, type ReactNode } from "react";
import ModernButton from "@/components/ModernButton";
import {
  ChatIcon,
  ChevronIcon,
  LockIcon,
  MedalIcon,
  EyeIcon,
  RestoreIcon,
  SparkleIcon,
} from "@/components/icons";
import { useTranslation } from "@/contexts/LocaleContext";
import { tokens } from "@/styles/color";

export interface CourseOpsSummary {
  coTeachers: number;
  announcements: number;
  certEnabled: boolean;
  certIssued: number;
  proctorEnabled: boolean;
  attachments: number;
}

/**
 * Bảng "Quản lí khoá" ở đầu trình soạn khoá (D-330).
 *
 * Gom 4 việc chỉ làm lúc DỰNG khoá (thông báo/trợ giảng, chứng chỉ, giám sát,
 * sao lưu) ra khỏi thanh công cụ, để thanh còn lại đúng những thứ chạm tới khi
 * SOẠN bài. Đổi lại một cú bấm, mỗi ô nói luôn trạng thái — thứ mà thanh cũ bắt
 * mở từng hộp thoại mới biết.
 *
 * `summary === null` nghĩa là số liệu chưa về (hoặc gọi hỏng). CỐ Ý vẫn cho bấm:
 * mấy con số chỉ để tham khảo, chặn thao tác vì chúng chưa tải xong là biến một
 * tiện ích thành chướng ngại.
 *
 * Ba ô chỉ dành cho chủ khoá được ẨN chứ không disable, khớp với cách thanh cũ
 * làm (`isOwner ? … : null`) và với việc server chặn thật. Nhưng có một dòng nói
 * vì sao chúng vắng mặt — trợ giảng nhìn vào không phải đoán.
 */
export default function CourseActionMenu({
  isOwner,
  summary,
  onOpenClassroom,
  onOpenCert,
  onOpenProctor,
  onOpenBackup,
}: {
  isOwner: boolean;
  summary: CourseOpsSummary | null;
  onOpenClassroom: () => void;
  onOpenCert: () => void;
  onOpenProctor: () => void;
  onOpenBackup: () => void;
}) {
  const { t } = useTranslation();
  // Neo Popover vào span bọc ngoài, không vào nút — xem ghi chú ở JSX bên dưới.
  const anchorRef = useRef<HTMLSpanElement>(null);
  const [open, setOpen] = useState(false);
  const panelId = useId();

  /** Chọn xong là đóng: bảng đã làm xong việc của nó, để mở là che mất hộp thoại vừa bật. */
  const pick = (fn: () => void) => () => {
    setOpen(false);
    fn();
  };

  return (
    <>
      {/* ĐÃ KIỂM: ModernButton KHÔNG bọc forwardRef (src/components/ModernButton/index.tsx:91
          — hàm nhận props đã destructure, không có ref), nên không neo Popover
          thẳng vào nó được. Bọc một span để làm mốc neo, thay vì sửa component
          dùng chung. */}
      <Box component="span" ref={anchorRef} sx={{ display: "inline-flex" }}>
        <ModernButton
          buttonVariant="ghost"
          size="small"
          startIcon={<SparkleIcon size={18} />}
          endIcon={<ChevronIcon size={16} />}
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-controls={open ? panelId : undefined}
          onClick={() => setOpen(true)}
        >
          {t("teach.courseMenu.trigger")}
        </ModernButton>
      </Box>

      <Popover
        id={panelId}
        open={open}
        anchorEl={anchorRef.current}
        onClose={() => setOpen(false)}
        anchorOrigin={{ vertical: "bottom", horizontal: "left" }}
        transformOrigin={{ vertical: "top", horizontal: "left" }}
        slotProps={{
          paper: {
            sx: {
              mt: 1,
              p: 1,
              width: 440,
              maxWidth: "calc(100vw - 32px)",
              borderRadius: `${tokens.radius.md}px`,
              border: "1px solid",
              borderColor: "divider",
            },
          },
        }}
      >
        <Stack
          direction="row"
          sx={{ alignItems: "center", justifyContent: "space-between", px: 1.25, pt: 1, pb: 1.25 }}
        >
          <Typography
            variant="caption"
            sx={{
              fontWeight: 700,
              letterSpacing: ".1em",
              textTransform: "uppercase",
              color: "text.secondary",
            }}
          >
            {t("teach.courseMenu.heading")}
          </Typography>
          <Typography variant="caption" sx={{ color: "text.disabled" }}>
            {t("teach.courseMenu.rare")}
          </Typography>
        </Stack>

        <Box
          sx={{
            display: "grid",
            gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" },
            gap: 0.5,
          }}
        >
          <Tile
            icon={<ChatIcon size={18} />}
            name={t("teach.classroom.title")}
            state={
              summary
                ? t("teach.courseMenu.coTeachersState", {
                    teachers: summary.coTeachers,
                    posts: summary.announcements,
                  })
                : null
            }
            onClick={pick(onOpenClassroom)}
          />
          {isOwner ? (
            <>
              <Tile
                icon={<MedalIcon size={18} />}
                name={t("certs.sectionTitle")}
                state={
                  summary
                    ? summary.certEnabled
                      ? t("teach.courseMenu.certOn", { count: summary.certIssued })
                      : t("teach.courseMenu.certOff")
                    : null
                }
                onClick={pick(onOpenCert)}
              />
              <Tile
                icon={<EyeIcon size={18} />}
                name={t("proctor.title")}
                state={
                  summary
                    ? summary.proctorEnabled
                      ? t("teach.courseMenu.proctorOn")
                      : t("teach.courseMenu.proctorOff")
                    : null
                }
                onClick={pick(onOpenProctor)}
              />
              <Tile
                icon={<RestoreIcon size={18} />}
                name={t("teach.backup.sectionTitle")}
                // Không có dòng trạng thái thật: route backup không ghi lịch sử
                // vào DB, nên "sao lưu gần nhất" hiện không tồn tại (D-330).
                state={t("teach.courseMenu.backupHint")}
                onClick={pick(onOpenBackup)}
              />
            </>
          ) : (
            <Stack
              direction="row"
              sx={{
                gridColumn: "1 / -1",
                alignItems: "center",
                gap: 1,
                m: 0.5,
                px: 1.25,
                py: 1,
                borderRadius: `${tokens.radius.sm}px`,
                bgcolor: "action.hover",
              }}
            >
              <LockIcon size={16} />
              <Typography variant="caption" sx={{ color: "text.secondary" }}>
                {t("teach.courseMenu.ownerOnly")}
              </Typography>
            </Stack>
          )}
        </Box>
      </Popover>
    </>
  );
}

function Tile({
  icon,
  name,
  state,
  onClick,
}: {
  icon: ReactNode;
  name: ReactNode;
  state: ReactNode | null;
  onClick: () => void;
}) {
  return (
    <Box
      component="button"
      type="button"
      onClick={onClick}
      sx={{
        display: "flex",
        gap: 1.25,
        alignItems: "flex-start",
        textAlign: "left",
        p: 1.25,
        border: "1px solid transparent",
        borderRadius: `${tokens.radius.sm}px`,
        bgcolor: "transparent",
        cursor: "pointer",
        font: "inherit",
        color: "text.primary",
        transition: `background-color ${tokens.motion.fast} ${tokens.motion.ease}`,
        "&:hover": { bgcolor: "action.hover", borderColor: "divider" },
      }}
    >
      <Box
        sx={{
          width: 32,
          height: 32,
          flexShrink: 0,
          display: "grid",
          placeItems: "center",
          borderRadius: `${tokens.radius.xs}px`,
          bgcolor: "action.hover",
          color: "primary.main",
        }}
      >
        {icon}
      </Box>
      <Box sx={{ minWidth: 0 }}>
        <Typography variant="body2" sx={{ fontWeight: 600, lineHeight: 1.3 }}>
          {name}
        </Typography>
        {state ? (
          <Typography
            variant="caption"
            sx={{ color: "text.secondary", display: "block", mt: 0.25 }}
          >
            {state}
          </Typography>
        ) : null}
      </Box>
    </Box>
  );
}
