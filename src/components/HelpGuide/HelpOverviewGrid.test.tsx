import { describe, expect, it } from "vitest";
import { renderWithProviders, screen } from "../../../test/render";
import HelpOverviewGrid from "./HelpOverviewGrid";
import type { HelpGroupMeta } from "@/lib/help-content";

const groups: HelpGroupMeta[] = [
  {
    slug: "getStarted",
    title: { en: "Getting started", vi: "Bắt đầu" },
    description: { en: "d", vi: "d" },
    status: "ready",
  },
  {
    slug: "backup",
    title: { en: "Backup", vi: "Sao lưu" },
    description: { en: "d", vi: "d" },
    status: "comingSoon",
  },
];

const t = (key: string) => key;

describe("<HelpOverviewGrid />", () => {
  it("renders one card link per group", () => {
    renderWithProviders(<HelpOverviewGrid groups={groups} locale="en" t={t} />);
    expect(screen.getAllByRole("link")).toHaveLength(2);
  });
});
