import type { MDXComponents } from "mdx/types";
import { Typography } from "@mui/material";
import LocaleContent from "./LocaleContent";
import HelpTierBadge from "./HelpTierBadge";
import { Step, Steps } from "./HelpSteps";

export const helpMdxComponents: MDXComponents = {
  LocaleContent,
  TierBadge: HelpTierBadge,
  Steps,
  Step,
  h2: (props) => (
    <Typography
      component="h2"
      variant="h5"
      sx={{
        fontFamily: "var(--font-display)",
        fontWeight: 800,
        mt: 5,
        mb: 1.5,
        scrollMarginTop: 96,
      }}
      {...props}
    />
  ),
  h3: (props) => (
    <Typography
      component="h3"
      variant="h6"
      sx={{ fontFamily: "var(--font-display)", fontWeight: 700, mt: 3, mb: 1, scrollMarginTop: 96 }}
      {...props}
    />
  ),
  p: (props) => <Typography sx={{ fontSize: 14, color: "text.secondary", mb: 1.5 }} {...props} />,
};
