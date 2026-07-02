import AutoAwesomeOutlinedIcon from "@mui/icons-material/AutoAwesomeOutlined";
import DiamondOutlinedIcon from "@mui/icons-material/DiamondOutlined";
import SchoolOutlinedIcon from "@mui/icons-material/SchoolOutlined";

/**
 * Plan tier icon: free → School, premium → AutoAwesome, ultra → Diamond.
 * Replaces the getPlanIcon switch duplicated in PricingTable and PaymentSection
 * (audit UI-M1). `size` sets the icon fontSize.
 */
export default function PlanIcon({ tier, size = 28 }: { tier: string; size?: number }) {
  switch (tier) {
    case "premium":
      return <AutoAwesomeOutlinedIcon sx={{ fontSize: size, color: "primary.main" }} />;
    case "ultra":
      return <DiamondOutlinedIcon sx={{ fontSize: size, color: "secondary.main" }} />;
    default:
      return <SchoolOutlinedIcon sx={{ fontSize: size, color: "text.secondary" }} />;
  }
}
