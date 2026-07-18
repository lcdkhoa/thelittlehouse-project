import { describe, it, expect, vi, beforeEach } from "vitest";
import { ThemeProvider } from "@mui/material/styles";
import { render, screen, fireEvent } from "@testing-library/react";
import { appTheme } from "@/styles/theme";
import HocVuiLanding from "./HocVuiLanding";

vi.mock("@/contexts/LocaleContext", () => ({
  useTranslation: () => ({ t: (k: string) => k, locale: "en" }),
}));
vi.mock("@/components/Auth/LoginForm", () => ({ default: () => <div data-testid="login-form" /> }));
vi.mock("@/components/Header/components/UtilityControls", () => ({
  default: () => <div data-testid="utility-controls" />,
}));
vi.mock("@/components/Landing/MascotVideo", () => ({
  default: ({ onUnavailable }: { onUnavailable?: () => void }) => (
    <button data-testid="mascot-video" onClick={() => onUnavailable?.()} />
  ),
}));
vi.mock("next/image", () => ({
  default: (props: Record<string, unknown>) => {
    // eslint-disable-next-line @next/next/no-img-element
    return <img data-testid="brand-image" alt={(props.alt as string) ?? ""} src={props.src as string} />;
  },
}));

const brand = {
  siteName: "Học Vui",
  assets: { logo: "/logo.png", mascotClip: "/clip.mp4", mascotImage: "/mascot.png" } as {
    logo: string | null;
    mascotClip: string | null;
    mascotImage: string | null;
  },
  ramps: {
    primary: { 100: "#eef" },
    neutral: { 50: "#fff" },
    success: { 50: "#efe" },
  } as Record<string, Record<number, string>>,
};

vi.mock("@/brands/BrandContext", () => ({ useBrand: () => brand }));

const renderLanding = () =>
  render(
    <ThemeProvider theme={appTheme}>
      <HocVuiLanding />
    </ThemeProvider>,
  );

describe("HocVuiLanding", () => {
  beforeEach(() => {
    brand.assets = { logo: "/logo.png", mascotClip: "/clip.mp4", mascotImage: "/mascot.png" };
  });

  it("renders the sign-in card, site name and the four feature promises", () => {
    renderLanding();
    expect(screen.getByTestId("login-form")).toBeInTheDocument();
    expect(screen.getAllByText("Học Vui").length).toBeGreaterThan(0);
    expect(screen.getByText("landing.hocVui.feature1Title")).toBeInTheDocument();
    expect(screen.getByText("landing.hocVui.feature4Title")).toBeInTheDocument();
  });

  it("prefers the mascot video clip when available", () => {
    renderLanding();
    expect(screen.getByTestId("mascot-video")).toBeInTheDocument();
  });

  it("falls back to the mascot image when the clip reports unavailable", () => {
    renderLanding();
    fireEvent.click(screen.getByTestId("mascot-video"));
    // clip gone; the static image now renders (logo + mascot image => 2 brand images)
    expect(screen.queryByTestId("mascot-video")).not.toBeInTheDocument();
    expect(screen.getAllByTestId("brand-image").length).toBeGreaterThanOrEqual(2);
  });

  it("uses the mascot image directly when there is no clip", () => {
    brand.assets = { logo: null, mascotClip: null, mascotImage: "/mascot.png" };
    renderLanding();
    expect(screen.queryByTestId("mascot-video")).not.toBeInTheDocument();
    expect(screen.getAllByTestId("brand-image").length).toBeGreaterThanOrEqual(1);
  });

  it("omits mascot media entirely when neither clip nor image exists", () => {
    brand.assets = { logo: null, mascotClip: null, mascotImage: null };
    renderLanding();
    expect(screen.queryByTestId("mascot-video")).not.toBeInTheDocument();
    expect(screen.queryByTestId("brand-image")).not.toBeInTheDocument();
  });
});
