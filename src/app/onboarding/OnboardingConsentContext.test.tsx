import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { OnboardingConsentProvider, useOnboardingNeedsConsent } from "./OnboardingConsentContext";

/** Đọc giá trị qua hook, đúng cách trang cổng đọc. */
function Probe() {
  const needsConsent = useOnboardingNeedsConsent();
  return <span data-testid="probe">{needsConsent ? "true" : "false"}</span>;
}

describe("OnboardingConsentContext", () => {
  it("mặc định false — ngoài provider thì cổng không hỏi consent", () => {
    render(<Probe />);
    expect(screen.getByTestId("probe")).toHaveTextContent("false");
  });

  it("đọc giá trị provider truyền xuống", () => {
    render(
      <OnboardingConsentProvider needsConsent>
        <Probe />
      </OnboardingConsentProvider>,
    );
    expect(screen.getByTestId("probe")).toHaveTextContent("true");
  });
});
