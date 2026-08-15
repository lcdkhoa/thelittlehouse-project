import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../../../../test/render";
import PlayerProgressBar from "./PlayerProgressBar";

const baseProps = {
  completed: 3,
  total: 10,
  byType: [
    { type: "VIDEO", total: 4, completed: 2 },
    { type: "READING", total: 6, completed: 3 },
  ],
};

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn());
  vi.stubGlobal("open", vi.fn());
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("PlayerProgressBar — pill", () => {
  it("shows the completed/total count and percentage", () => {
    renderWithProviders(<PlayerProgressBar {...baseProps} />);
    expect(screen.getByText("3/10 learning items")).toBeInTheDocument();
    expect(screen.getByText("30%")).toBeInTheDocument();
  });

  it("shows 0% for a course with zero lessons (no division-by-zero throw)", () => {
    renderWithProviders(<PlayerProgressBar completed={0} total={0} byType={[]} />);
    expect(screen.getByText("0%")).toBeInTheDocument();
  });

  it("opens the breakdown popover on click and closes it on a second click", async () => {
    const u = userEvent.setup();
    renderWithProviders(<PlayerProgressBar {...baseProps} />);
    const pill = screen.getByRole("button");
    expect(pill).toHaveAttribute("aria-expanded", "false");

    await u.click(pill);
    expect(pill).toHaveAttribute("aria-expanded", "true");
    expect(await screen.findByText("Your progress")).toBeInTheDocument();

    await u.click(pill);
    expect(pill).toHaveAttribute("aria-expanded", "false");
  });
});

describe("PlayerProgressBar — breakdown popover", () => {
  it("shows a per-type row with a completed checkmark once that type is fully done", async () => {
    const u = userEvent.setup();
    renderWithProviders(
      <PlayerProgressBar
        completed={4}
        total={10}
        byType={[
          { type: "VIDEO", total: 4, completed: 4 },
          { type: "READING", total: 6, completed: 0 },
        ]}
      />,
    );
    await u.click(screen.getByRole("button"));
    expect(await screen.findByText("4/4")).toBeInTheDocument();
    expect(screen.getByText("0/6")).toBeInTheDocument();
  });

  it("falls back to READING metadata for an unrecognized lesson type", async () => {
    const u = userEvent.setup();
    renderWithProviders(
      <PlayerProgressBar
        completed={0}
        total={2}
        byType={[{ type: "MYSTERY", total: 2, completed: 0 }]}
      />,
    );
    await u.click(screen.getByRole("button"));
    expect(await screen.findByText("Reading")).toBeInTheDocument();
  });

  it("labels each known lesson type", async () => {
    const u = userEvent.setup();
    renderWithProviders(
      <PlayerProgressBar
        completed={0}
        total={4}
        byType={[
          { type: "VIDEO", total: 1, completed: 0 },
          { type: "QUIZ", total: 1, completed: 0 },
          { type: "DISCUSSION", total: 1, completed: 0 },
          { type: "ASSIGNMENT", total: 1, completed: 0 },
        ]}
      />,
    );
    await u.click(screen.getByRole("button"));
    expect(await screen.findByText("Video")).toBeInTheDocument();
    expect(screen.getByText("Quiz")).toBeInTheDocument();
    expect(screen.getByText("Discussion")).toBeInTheDocument();
    // ASSIGNMENT isn't one of the switch's explicit cases → falls to "Reading".
    expect(screen.getAllByText("Reading")).toHaveLength(1);
  });
});

describe("PlayerProgressBar — certificate download", () => {
  it("shows the download button only at 100% with a courseId, and not in preview", async () => {
    const u = userEvent.setup();
    const { rerender } = renderWithProviders(
      <PlayerProgressBar completed={10} total={10} byType={[]} courseId="c1" hasCertificate />,
    );
    await u.click(screen.getByRole("button"));
    expect(
      await screen.findByRole("button", { name: /download certificate/i }),
    ).toBeInTheDocument();

    rerender(
      <PlayerProgressBar
        completed={10}
        total={10}
        byType={[]}
        courseId="c1"
        preview
        hasCertificate
      />,
    );
    expect(screen.queryByRole("button", { name: /download certificate/i })).not.toBeInTheDocument();
  });

  it("hides the download button below 100% completion", async () => {
    const u = userEvent.setup();
    renderWithProviders(<PlayerProgressBar completed={5} total={10} byType={[]} courseId="c1" />);
    await u.click(screen.getByRole("button"));
    await screen.findByText("Your progress");
    expect(screen.queryByRole("button", { name: /download certificate/i })).not.toBeInTheDocument();
  });

  it("fetches the cert URL and opens it in a new tab on click when hasCertificate is true", async () => {
    vi.mocked(fetch).mockResolvedValue({
      json: async () => ({ data: { url: "https://cert.example/c1.pdf" } }),
    } as Response);
    const u = userEvent.setup();
    renderWithProviders(
      <PlayerProgressBar completed={10} total={10} byType={[]} courseId="c1" hasCertificate />,
    );
    await u.click(screen.getByRole("button"));
    await u.click(await screen.findByRole("button", { name: /download certificate/i }));

    await waitFor(() => expect(fetch).toHaveBeenCalledWith("/api/account/certs/c1"));
    expect(window.open).toHaveBeenCalledWith(
      "https://cert.example/c1.pdf",
      "_blank",
      "noopener,noreferrer",
    );
  });

  it("hides the download button when completed is 100% but hasCertificate is false", async () => {
    const u = userEvent.setup();
    renderWithProviders(
      <PlayerProgressBar
        completed={10}
        total={10}
        byType={[]}
        courseId="c1"
        hasCertificate={false}
      />,
    );
    await u.click(screen.getByRole("button"));
    await screen.findByText("Your progress");
    expect(screen.queryByRole("button", { name: /download certificate/i })).not.toBeInTheDocument();
  });

  it("silently does nothing when the cert fetch fails", async () => {
    vi.mocked(fetch).mockRejectedValue(new Error("network down"));
    const u = userEvent.setup();
    renderWithProviders(
      <PlayerProgressBar completed={10} total={10} byType={[]} courseId="c1" hasCertificate />,
    );
    await u.click(screen.getByRole("button"));
    await u.click(await screen.findByRole("button", { name: /download certificate/i }));

    await waitFor(() => expect(fetch).toHaveBeenCalled());
    expect(window.open).not.toHaveBeenCalled();
  });
});
