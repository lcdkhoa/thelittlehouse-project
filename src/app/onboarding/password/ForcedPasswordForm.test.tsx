import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import ForcedPasswordForm from "./ForcedPasswordForm";

const replace = vi.fn();
const push = vi.fn();
const refresh = vi.fn();
vi.mock("nextjs-toploader/app", () => ({
  useRouter: () => ({ replace, push, refresh }),
}));

const signOut = vi.fn();
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ signOut }),
}));

vi.mock("@/components/Auth/AuthShell", () => ({
  default: ({ title, children }: { title: string; children: React.ReactNode }) => (
    <div>
      <h1>{title}</h1>
      {children}
    </div>
  ),
}));

function stubFetchSuccess() {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => Response.json({ success: true, data: {} }, { status: 200 })),
  );
}

async function submitValidPassword(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText(/Current password/i), "tempPass123");
  await user.type(screen.getByLabelText(/^New password/i), "myNewPass123");
  await user.type(screen.getByLabelText(/Confirm new password/i), "myNewPass123");
  await user.click(screen.getByRole("button", { name: "Change password" }));
}

describe("ForcedPasswordForm", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    signOut.mockResolvedValue(undefined);
    stubFetchSuccess();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("renders title, intro description, forgot-password link, and sign-out button", () => {
    renderWithProviders(
      <SnackbarProvider>
        <ForcedPasswordForm next="/teach" />
      </SnackbarProvider>,
    );

    expect(screen.getByRole("heading", { name: "Set a new password" })).toBeInTheDocument();
    expect(screen.getByText(/administrator issued a temporary password/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Forgot password" })).toHaveAttribute(
      "href",
      "/forgot-password",
    );
    expect(screen.getByRole("button", { name: "Sign out" })).toBeInTheDocument();
  });

  it("redirects with router.replace to a safe ?next= path and refreshes after password change", async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <SnackbarProvider>
        <ForcedPasswordForm next="/teach/courses" />
      </SnackbarProvider>,
    );

    await submitValidPassword(user);

    await waitFor(() => expect(replace).toHaveBeenCalledWith("/teach/courses"));
    expect(refresh).toHaveBeenCalled();
  });

  it("falls back to '/' when next is external or unsafe", async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <SnackbarProvider>
        <ForcedPasswordForm next="https://evil.example.com/steal" />
      </SnackbarProvider>,
    );

    await submitValidPassword(user);

    await waitFor(() => expect(replace).toHaveBeenCalledWith("/"));
    expect(refresh).toHaveBeenCalled();
  });

  it("calls useAuth().signOut() and navigates to '/' when Sign out is clicked", async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <SnackbarProvider>
        <ForcedPasswordForm next="/teach" />
      </SnackbarProvider>,
    );

    await user.click(screen.getByRole("button", { name: "Sign out" }));

    await waitFor(() => expect(signOut).toHaveBeenCalledTimes(1));
    expect(push).toHaveBeenCalledWith("/");
    expect(refresh).toHaveBeenCalled();
  });
});
