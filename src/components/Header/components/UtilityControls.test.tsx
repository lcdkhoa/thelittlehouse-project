import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import UtilityControls from "./UtilityControls";

/** The composed utility cluster — each item is opt-out via a boolean prop. */

vi.mock("./HeaderAuth", () => ({ default: () => <div data-testid="auth" /> }));
vi.mock("./HeaderLanguageToggle", () => ({ default: () => <div data-testid="lang" /> }));
vi.mock("./HeaderNotificationBell", () => ({ default: () => <div data-testid="bell" /> }));
vi.mock("./HeaderClockWidget", () => ({ default: () => <div data-testid="clock" /> }));
vi.mock("./HeaderHelpMenu", () => ({ default: () => <div data-testid="help" /> }));

describe("UtilityControls", () => {
  it("renders every control by default", () => {
    render(<UtilityControls />);
    for (const id of ["clock", "lang", "bell", "auth"]) {
      expect(screen.getByTestId(id)).toBeInTheDocument();
    }
  });

  it("opts each control out independently", () => {
    render(
      <UtilityControls weather={false} language={false} notifications={false} account={false} />,
    );
    for (const id of ["clock", "lang", "bell", "auth"]) {
      expect(screen.queryByTestId(id)).toBeNull();
    }
  });

  it("keeps only the requested subset", () => {
    render(<UtilityControls weather={false} language={false} notifications account={false} />);
    expect(screen.getByTestId("bell")).toBeInTheDocument();
    expect(screen.queryByTestId("clock")).toBeNull();
    expect(screen.queryByTestId("auth")).toBeNull();
  });

  it("mặc định KHÔNG có nút trợ giúp — landing/GuestGate giữ nguyên hình dạng", () => {
    render(<UtilityControls />);
    expect(screen.queryByTestId("help")).toBeNull();
  });

  it("help ⇒ hiện nút trợ giúp, đứng TRƯỚC toggle ngôn ngữ", () => {
    render(<UtilityControls help />);
    const helpEl = screen.getByTestId("help");
    expect(helpEl).toBeInTheDocument();
    // Thứ tự spec §3.1: [?] [🌐] [🔔] [avatar] — kiểm bằng vị trí DOM thật, vì
    // "có mặt" không chứng minh được nó nằm đúng chỗ trong cụm.
    expect(
      helpEl.compareDocumentPosition(screen.getByTestId("lang")) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("applies the frosted pill styling without dropping controls", () => {
    render(<UtilityControls frosted />);
    expect(screen.getByTestId("auth")).toBeInTheDocument();
  });
});
