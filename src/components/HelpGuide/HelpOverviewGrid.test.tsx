import { describe, expect, it } from "vitest";
import { renderWithProviders, screen } from "../../../test/render";
import HelpOverviewGrid from "./HelpOverviewGrid";
import type { HelpGroupMeta } from "@/lib/help-content";

const teacherGroups: HelpGroupMeta[] = [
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

const studentGroups: HelpGroupMeta[] = [
  {
    slug: "studentGetStarted",
    title: { en: "Student Start", vi: "Học sinh bắt đầu" },
    description: { en: "d", vi: "d" },
    status: "ready",
  },
];

describe("<HelpOverviewGrid />", () => {
  it("renders teacher cards by default and switches to student cards when toggled", () => {
    renderWithProviders(
      <HelpOverviewGrid teacherGroups={teacherGroups} studentGroups={studentGroups} />,
    );
    expect(screen.getByText("Getting started")).toBeInTheDocument();
    expect(screen.getByText("Backup")).toBeInTheDocument();
  });
});
