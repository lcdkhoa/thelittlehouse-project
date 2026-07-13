import { Box, Stack, Typography } from "@mui/material";
import ImageOutlined from "@mui/icons-material/ImageOutlined";
import NextImage from "next/image";
import { Children, cloneElement, isValidElement, type ReactElement, type ReactNode } from "react";

interface StepProps {
  title: string;
  image?: string;
  children: ReactNode;
  /** Injected by `<Steps>` — 0-based position. Do not pass explicitly. */
  index?: number;
}

export function Step({ title, image, children, index = 0 }: StepProps) {
  return (
    <Box
      sx={{
        display: "grid",
        gridTemplateColumns: { xs: "26px 1fr", md: "30px 1fr 168px" },
        gap: 2,
        alignItems: "start",
        py: 2,
        borderTop: index === 0 ? "none" : "1px solid",
        borderColor: "divider",
      }}
    >
      <Box
        sx={{
          width: 26,
          height: 26,
          borderRadius: "50%",
          bgcolor: "primary.main",
          color: "primary.contrastText",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          fontFamily: "var(--font-display)",
          fontWeight: 800,
          fontSize: 12.5,
        }}
      >
        {index + 1}
      </Box>
      <Box>
        <Typography sx={{ fontWeight: 700, fontSize: 14, mb: 0.5 }}>{title}</Typography>
        <Typography component="div" sx={{ fontSize: 13.5, color: "text.secondary" }}>
          {children}
        </Typography>
      </Box>
      <Box
        sx={{
          display: { xs: "none", md: "flex" },
          position: "relative",
          width: 168,
          height: 106,
          borderRadius: 1.5,
          overflow: "hidden",
          border: image ? "1px solid" : "1.5px dashed",
          borderColor: "divider",
          bgcolor: "background.default",
          alignItems: "center",
          justifyContent: "center",
          color: "text.disabled",
        }}
      >
        {image ? (
          <NextImage src={`/images/help/${image}.png`} alt={title} fill style={{ objectFit: "cover" }} />
        ) : (
          <ImageOutlined data-testid="help-step-placeholder" sx={{ fontSize: 22 }} />
        )}
      </Box>
    </Box>
  );
}

interface StepsProps {
  children: ReactNode;
}

export function Steps({ children }: StepsProps) {
  const items = Children.toArray(children).filter(
    (child): child is ReactElement<StepProps> => isValidElement(child),
  );

  return (
    <Stack component="ol" sx={{ listStyle: "none", m: 0, p: 0, my: 2.5 }}>
      {items.map((child, index) => (
        <Box key={child.key ?? index} component="li">
          {cloneElement(child, { index })}
        </Box>
      ))}
    </Stack>
  );
}
