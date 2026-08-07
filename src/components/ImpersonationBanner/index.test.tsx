import { describe, it, expect, vi, beforeEach } from "vitest";
import { ThemeProvider } from "@mui/material/styles";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { appTheme } from "@/styles/theme";
import ImpersonationBanner from "./index";

let session: unknown = null;
const stopImpersonating = vi.fn(() => Promise.resolve());
const push = vi.fn();
const refresh = vi.fn();

vi.mock("@/lib/auth-client", () => ({
  authClient: {
    useSession: () => ({ data: session }),
    admin: { stopImpersonating: () => stopImpersonating() },
  },
}));
vi.mock("nextjs-toploader/app", () => ({ useRouter: () => ({ push, refresh }) }));
vi.mock("@/contexts/LocaleContext", () => ({
  useTranslation: () => ({ t: (k: string) => k, locale: "en" }),
}));

const renderT = () =>
  render(
    <ThemeProvider theme={appTheme}>
      <ImpersonationBanner />
    </ThemeProvider>,
  );

describe("ImpersonationBanner", () => {
  beforeEach(() => {
    stopImpersonating.mockClear();
    push.mockClear();
    refresh.mockClear();
    session = null;
  });

  it("renders nothing when not impersonating", () => {
    const { container } = renderT();
    expect(container).toBeEmptyDOMElement();
  });

  it("shows the banner while impersonating", () => {
    session = { session: { impersonatedBy: "admin1" }, user: { email: "victim@x.com" } };
    renderT();
    expect(screen.getByText("admin.impersonating.banner")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "admin.impersonating.stop" })).toBeInTheDocument();
  });

  it("stops impersonating and returns to the admin console", async () => {
    session = { session: { impersonatedBy: "admin1" }, user: { email: "victim@x.com" } };
    renderT();
    fireEvent.click(screen.getByRole("button", { name: "admin.impersonating.stop" }));
    await waitFor(() => expect(stopImpersonating).toHaveBeenCalled());
    expect(push).toHaveBeenCalledWith("/admin/users");
    expect(refresh).toHaveBeenCalled();
  });

  it("disables Stop and shows a spinner while the request is in flight", async () => {
    session = { session: { impersonatedBy: "admin1" }, user: { email: "victim@x.com" } };
    let resolveStop!: () => void;
    stopImpersonating.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveStop = () => resolve(undefined);
        }),
    );
    renderT();
    const btn = screen.getByRole("button", { name: "admin.impersonating.stop" });
    fireEvent.click(btn);
    expect(btn).toBeDisabled();
    expect(screen.getByRole("progressbar")).toBeInTheDocument();
    resolveStop();
    await waitFor(() => expect(push).toHaveBeenCalled());
  });
  // D-347/D8: the `finally` cleared `stopping` immediately after `router.push`,
  // so the button came back to life while the navigation was still pending — a
  // window in which a second click fires stopImpersonating again.
  it("stays disabled after the request resolves, because navigation is still pending", async () => {
    session = { session: { impersonatedBy: "admin1" }, user: { email: "victim@x.com" } };
    stopImpersonating.mockImplementation(() => Promise.resolve());
    renderT();
    const btn = screen.getByRole("button", { name: "admin.impersonating.stop" });
    fireEvent.click(btn);

    await waitFor(() => expect(push).toHaveBeenCalledWith("/admin/users"));
    expect(btn).toBeDisabled();
    expect(screen.getByRole("progressbar")).toBeInTheDocument();

    fireEvent.click(btn);
    expect(stopImpersonating).toHaveBeenCalledTimes(1);
  });
});
