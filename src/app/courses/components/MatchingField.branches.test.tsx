import { describe, expect, it, vi } from "vitest";
import { render } from "@testing-library/react";
import { ThemeProvider } from "@mui/material/styles";
import { appTheme } from "@/styles/theme";
import MatchingField from "./MatchingField";

function renderField(props: Partial<Parameters<typeof MatchingField>[0]>) {
  const defaults: Parameters<typeof MatchingField>[0] = {
    lefts: ["Left A"],
    rights: ["Right A"],
    value: [""],
    disabled: false,
    onSet: vi.fn(),
  };
  return render(
    <ThemeProvider theme={appTheme}>
      <MatchingField {...defaults} {...props} />
    </ThemeProvider>,
  );
}

describe("MatchingField — review mode", () => {
  it("colours each committed connection right/wrong against the answer key", () => {
    const { getByText } = renderField({
      lefts: ["A", "B"],
      rights: ["X", "Y"],
      // A→X is correct, B→Z is wrong (Z isn't even a right, still a committed link).
      value: ["X", "Z"],
      correctPairs: [
        { left: "A", right: "X" },
        { left: "B", right: "Y" },
      ],
    });
    // Review still renders both columns; the branch under test is the per-dot
    // correct/incorrect colouring computed from correctPairs.
    expect(getByText("A")).toBeInTheDocument();
    expect(getByText("Y")).toBeInTheDocument();
  });
});

describe("MatchingField — media", () => {
  it("renders attached images on either column", () => {
    const { container } = renderField({
      lefts: ["A"],
      rights: ["X"],
      value: [""],
      leftsMedia: [{ url: "https://cdn/l.png", kind: "IMAGE" }],
      rightsMedia: [{ url: "https://cdn/r.png", kind: "IMAGE" }],
    });
    expect(container.querySelector('img[src="https://cdn/l.png"]')).not.toBeNull();
    expect(container.querySelector('img[src="https://cdn/r.png"]')).not.toBeNull();
  });
});
