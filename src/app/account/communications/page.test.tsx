import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import AccountCommunicationsPage from "./page";

vi.mock("@/i18n/server", () => ({
  getT: async () => (key: string) => key,
}));

vi.mock("@/components/Auth/NotificationPreferencesSection", () => ({
  default: () => <div data-testid="prefs" />,
}));

describe("AccountCommunicationsPage", () => {
  it("renders only the email preferences block", async () => {
    const ui = await AccountCommunicationsPage();
    const { container } = render(ui);

    expect(screen.getByTestId("prefs")).toBeTruthy();
    expect(container.textContent ?? "").not.toContain("account.communication.courseTitle");
  });
});
