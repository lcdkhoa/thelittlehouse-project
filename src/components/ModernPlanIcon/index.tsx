import { CrownIcon, GraduationCapIcon, SparkleIcon } from "@/components/icons";

/**
 * Plan tier icon: free → GraduationCap, premium → Sparkle, ultra → Crown.
 * Replaces the getPlanIcon switch duplicated in PricingTable and PaymentSection
 * (audit UI-M1). `size` sets the icon's width/height.
 */
export default function ModernPlanIcon({ tier, size = 28 }: { tier: string; size?: number }) {
  switch (tier) {
    case "premium":
      return <SparkleIcon size={size} data-testid="sparkle-icon" sx={{ color: "primary.main" }} />;
    case "ultra":
      return <CrownIcon size={size} data-testid="crown-icon" sx={{ color: "secondary.main" }} />;
    default:
      return (
        <GraduationCapIcon
          size={size}
          data-testid="graduation-cap-icon"
          sx={{ color: "text.secondary" }}
        />
      );
  }
}
