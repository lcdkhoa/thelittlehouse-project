import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useState } from "react";
import ModernCampaignBadge from ".";

function CampaignDemo({ offsetMs }: { offsetMs: number }) {
  const [endsAt] = useState(() => new Date(Date.now() + offsetMs).toISOString());
  return <ModernCampaignBadge name="Hè 2026" label="−20%" endsAt={endsAt} />;
}

const meta = {
  title: "Data/ModernCampaignBadge",
  component: ModernCampaignBadge,
  args: { name: "Hè 2026", label: "−20%" },
} satisfies Meta<typeof ModernCampaignBadge>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Default campaign badge for exploring name, label, and end-time props. */
export const Playground: Story = {};

/** Use when the campaign runs indefinitely and no urgency countdown should show. */
export const NoEndDate: Story = {
  args: { name: "Hè 2026", label: "−20%", endsAt: null },
};

/** Use when the campaign still has days left and the countdown should build urgency. */
export const Countdown: Story = {
  render: () => <CampaignDemo offsetMs={3 * 24 * 3600 * 1000} />,
};

/** Use to check that the badge stays calm once the campaign has already ended. */
export const Ended: Story = {
  render: () => <CampaignDemo offsetMs={-24 * 3600 * 1000} />,
};
