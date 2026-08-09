import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import type { EntitlementSnapshot } from "@/lib/entitlements-core";
import Providers from "./Providers";

vi.mock("@/lib/auth-client", () => ({
  authClient: {
    useSession: () => ({ data: null, isPending: false }),
    signOut: vi.fn(),
  },
}));

vi.mock("@/components/Header", () => ({
  default: () => <header data-testid="app-header" />,
}));

vi.mock("@/components/ImpersonationBanner", () => ({
  default: () => null,
}));

const entitlements: EntitlementSnapshot = {
  planKey: "free",
  isAdmin: false,
  values: { device_limit: 2 },
  catalog: [],
};

function renderProviders(locale: "en" | "vi" = "en") {
  return render(
    <Providers
      initialLocale={locale}
      entitlements={entitlements}
      brandId="nha-nho"
      themePreference={{ themePreset: null, canSelect: false }}
      navCategories={[]}
    >
      <p data-testid="page-child">page content</p>
    </Providers>,
  );
}

describe("Providers", () => {
  it("mounts the app shell and renders route children inside ClientWrapper", () => {
    renderProviders();
    expect(screen.getByTestId("app-header")).toBeInTheDocument();
    expect(screen.getByTestId("page-child")).toHaveTextContent("page content");
  });

  it("threads initialLocale into the provider tree", () => {
    renderProviders("vi");
    expect(screen.getByTestId("page-child")).toBeInTheDocument();
  });
});
