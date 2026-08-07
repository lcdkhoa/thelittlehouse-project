import { describe, it, expect, vi, beforeEach } from "vitest";
import { ThemeProvider } from "@mui/material/styles";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { appTheme } from "@/styles/theme";
import { AUTH } from "@/configs/constants";
import ModernFavoriteButton from "./index";

const push = vi.fn();
const snackbarError = vi.fn();
let authed = true;

vi.mock("@/contexts/LocaleContext", () => ({
  useTranslation: () => ({ t: (k: string) => k, locale: "en" }),
}));
vi.mock("nextjs-toploader/app", () => ({ useRouter: () => ({ push }) }));
vi.mock("@/contexts/SnackbarContext", () => ({
  useSnackbar: () => ({ error: snackbarError, success: vi.fn() }),
}));
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ isAuthenticated: authed }),
}));

const renderBtn = (props: Partial<React.ComponentProps<typeof ModernFavoriteButton>> = {}) =>
  render(
    <ThemeProvider theme={appTheme}>
      <ModernFavoriteButton courseId="c1" {...props} />
    </ThemeProvider>,
  );

describe("ModernFavoriteButton", () => {
  beforeEach(() => {
    push.mockClear();
    snackbarError.mockClear();
    authed = true;
    global.fetch = vi.fn(() =>
      Promise.resolve({ ok: true, json: () => Promise.resolve({ success: true }) }),
    ) as unknown as typeof fetch;
  });

  it("redirects anonymous users to sign-in without fetching", () => {
    authed = false;
    renderBtn();
    fireEvent.click(screen.getByRole("button"));
    expect(push).toHaveBeenCalledWith(AUTH.routes.signIn);
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it("POSTs to favorite and flips aria-pressed optimistically", async () => {
    renderBtn();
    const btn = screen.getByRole("button");
    expect(btn).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(btn);
    expect(btn).toHaveAttribute("aria-pressed", "true");
    await waitFor(() =>
      expect(global.fetch).toHaveBeenCalledWith(
        "/api/courses/c1/favorite",
        expect.objectContaining({ method: "POST" }),
      ),
    );
  });

  it("DELETEs when un-favoriting an already-favorited course", async () => {
    renderBtn({ initialFavorited: true });
    const btn = screen.getByRole("button");
    expect(btn).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(btn);
    await waitFor(() =>
      expect(global.fetch).toHaveBeenCalledWith(
        "/api/courses/c1/favorite",
        expect.objectContaining({ method: "DELETE" }),
      ),
    );
  });

  it("reverts and shows an error snackbar on failure", async () => {
    global.fetch = vi.fn(() =>
      Promise.resolve({ ok: false, json: () => Promise.resolve({ success: false }) }),
    ) as unknown as typeof fetch;
    renderBtn();
    const btn = screen.getByRole("button");
    fireEvent.click(btn);
    await waitFor(() => expect(btn).toHaveAttribute("aria-pressed", "false"));
    expect(snackbarError).toHaveBeenCalledWith("common.favoriteError");
  });

  it("ignores a second click while a request is in flight", async () => {
    let resolveFetch!: () => void;
    global.fetch = vi.fn(
      () =>
        new Promise((res) => {
          resolveFetch = () => res({ ok: true, json: () => Promise.resolve({ success: true }) });
        }),
    ) as unknown as typeof fetch;
    renderBtn();
    const btn = screen.getByRole("button");
    fireEvent.click(btn);
    fireEvent.click(btn); // busy — should be ignored
    expect(global.fetch).toHaveBeenCalledTimes(1);
    resolveFetch();
    await waitFor(() => expect(btn).toHaveAttribute("aria-pressed", "true"));
  });

  // D-347/D2: a disabled ButtonBase gets `pointer-events: none`, so a click on a busy heart
  // hit-tests onto the wrapper <span> instead. Without a guard there it bubbles to the course
  // card's surrounding <Link> and navigates away — breaking the invariant this component
  // documents ("Safe inside a linked card: clicks never propagate").
  it("does not let a click on the busy wrapper reach the surrounding card link", async () => {
    let resolveFetch!: () => void;
    global.fetch = vi.fn(
      () =>
        new Promise((res) => {
          resolveFetch = () => res({ ok: true, json: () => Promise.resolve({ success: true }) });
        }),
    ) as unknown as typeof fetch;
    const linkClick = vi.fn();
    render(
      <ThemeProvider theme={appTheme}>
        {/* Stands in for the course card's <Link href={`/courses/${slug}`}>. */}
        <a onClick={linkClick}>
          <ModernFavoriteButton courseId="c1" />
        </a>
      </ThemeProvider>,
    );
    const btn = screen.getByRole("button");
    fireEvent.click(btn);
    expect(btn).toBeDisabled();

    // The real browser routes this click to the wrapper span, not the disabled button.
    fireEvent.click(btn.parentElement as HTMLElement);
    expect(linkClick).not.toHaveBeenCalled();

    resolveFetch();
    await waitFor(() => expect(btn).not.toBeDisabled());
  });

  it("does not let a click on the idle wrapper reach the surrounding card link", () => {
    const linkClick = vi.fn();
    render(
      <ThemeProvider theme={appTheme}>
        {/* Stands in for the course card's <Link href={`/courses/${slug}`}>. */}
        <a onClick={linkClick}>
          <ModernFavoriteButton courseId="c1" />
        </a>
      </ThemeProvider>,
    );
    fireEvent.click(screen.getByRole("button").parentElement as HTMLElement);
    expect(linkClick).not.toHaveBeenCalled();
  });

  it("disables the button and shows a spinner while the request is in flight", async () => {
    let resolveFetch!: () => void;
    global.fetch = vi.fn(
      () =>
        new Promise((res) => {
          resolveFetch = () => res({ ok: true, json: () => Promise.resolve({ success: true }) });
        }),
    ) as unknown as typeof fetch;
    renderBtn();
    const btn = screen.getByRole("button");
    fireEvent.click(btn);
    expect(btn).toBeDisabled();
    expect(screen.getByRole("progressbar")).toBeInTheDocument();
    resolveFetch();
    await waitFor(() => expect(btn).not.toBeDisabled());
  });
});
