import { Box, Stack, Typography } from "@mui/material";
import { Children, cloneElement, isValidElement, type ReactElement, type ReactNode } from "react";
import HelpImage from "./HelpImage";

interface StepProps {
  title: string;
  /** Path under /images/help, without the extension. Omit for a text-only step. */
  image?: string;
  children: ReactNode;
  /** Injected by `<Steps>` — 0-based position. Do not pass explicitly. */
  index?: number;
}

export function Step({ title, image, children, index = 0 }: StepProps) {
  return (
    <Box
      sx={{
        py: 2.5,
        borderTop: index === 0 ? "none" : "1px solid",
        borderColor: "divider",
      }}
    >
      <Stack direction="row" sx={{ alignItems: "flex-start", gap: 2 }}>
        <Box
          sx={{
            flexShrink: 0,
            width: 28,
            height: 28,
            borderRadius: "50%",
            bgcolor: "primary.main",
            color: "primary.contrastText",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            fontFamily: "var(--font-display)",
            fontWeight: 800,
            fontSize: "var(--lh-text-sm)",
          }}
        >
          {index + 1}
        </Box>
        <Box sx={{ minWidth: 0 }}>
          <Typography sx={{ fontWeight: 700, fontSize: "var(--lh-text-base)", mb: 0.5 }}>
            {title}
          </Typography>
          <Typography
            component="div"
            sx={{ fontSize: "var(--lh-text-md)", color: "text.secondary" }}
          >
            {children}
          </Typography>
        </Box>
      </Stack>

      {image ? (
        <Box sx={{ pl: { xs: 0, sm: 5.5 } }}>
          <HelpImage src={image} alt={title} />
        </Box>
      ) : null}
    </Box>
  );
}

interface StepsProps {
  children: ReactNode;
}

export function Steps({ children }: StepsProps) {
  const items = Children.toArray(children).filter((child): child is ReactElement<StepProps> =>
    isValidElement(child),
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
