"use client";

export interface UpgradeFormProps {
  planKey: string;
  planName: string;
  amount: number;
  prorationPreview: {
    isDowngrade: boolean;
    currentPlanName: string;
    targetPlanName: string;
    newExpiresAt: string;
    convertedDays?: number;
    bonusDays?: number;
  } | null;
  currentExpiresAt: string | null;
}

export default function UpgradeForm(_props: UpgradeFormProps) {
  return null;
}
