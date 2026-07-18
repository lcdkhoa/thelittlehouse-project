import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen } from "@testing-library/react";
import { renderWithProviders } from "../../../test/render";
import SocialButtons from "./SocialButtons";

/** OAuth sign-in buttons — render only when their public flag is set. */

const social = vi.hoisted(() => vi.fn(async () => {}));
vi.mock("@/lib/auth-client", () => ({ authClient: { signIn: { social } } }));

const G = "NEXT_PUBLIC_AUTH_GOOGLE";
const M = "NEXT_PUBLIC_AUTH_MICROSOFT";

beforeEach(() => {
  social.mockClear();
  delete process.env[G];
  delete process.env[M];
});
afterEach(() => {
  delete process.env[G];
  delete process.env[M];
});

describe("SocialButtons", () => {
  it("renders nothing when no provider is enabled", () => {
    const { container } = renderWithProviders(<SocialButtons />, { locale: "en" });
    expect(container).toBeEmptyDOMElement();
  });

  it("renders only the Google button when only Google is enabled", () => {
    process.env[G] = "true";
    renderWithProviders(<SocialButtons />, { locale: "en" });
    expect(screen.getByRole("button", { name: "Continue with Google" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Continue with Microsoft" })).toBeNull();
  });

  it("starts an OAuth redirect for Microsoft and disables both buttons while pending", async () => {
    process.env[G] = "true";
    process.env[M] = "true";
    let resolve!: () => void;
    social.mockImplementationOnce(() => new Promise<void>((r) => (resolve = r)));
    renderWithProviders(<SocialButtons />, { locale: "en" });

    fireEvent.click(screen.getByRole("button", { name: "Continue with Microsoft" }));
    expect(social).toHaveBeenCalledWith(
      expect.objectContaining({ provider: "microsoft" }),
    );
    // While pending, the Google button is disabled too.
    expect(screen.getByRole("button", { name: "Continue with Google" })).toBeDisabled();
    resolve();
  });

  it("respects the disabled prop", () => {
    process.env[G] = "true";
    renderWithProviders(<SocialButtons disabled />, { locale: "en" });
    expect(screen.getByRole("button", { name: "Continue with Google" })).toBeDisabled();
  });
});
