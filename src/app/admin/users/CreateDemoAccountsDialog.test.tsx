import { beforeEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import { renderWithProviders, userEvent } from "../../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import CreateDemoAccountsDialog from "./CreateDemoAccountsDialog";

const refresh = vi.hoisted(() => vi.fn());
vi.mock("nextjs-toploader/app", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh, back: vi.fn() }),
}));

const mockFetch = vi.hoisted(() => vi.fn());
vi.stubGlobal("fetch", mockFetch);

function okResponse(data: unknown) {
  return { ok: true, status: 200, json: async () => ({ success: true, data }) } as Response;
}

function renderDialog(props: Parameters<typeof CreateDemoAccountsDialog>[0]) {
  return renderWithProviders(
    <SnackbarProvider>
      <CreateDemoAccountsDialog {...props} />
    </SnackbarProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("CreateDemoAccountsDialog", () => {
  it("submits role + count, then shows the one-time credential table", async () => {
    mockFetch.mockResolvedValue(
      okResponse({
        accounts: [
          {
            email: "giaovien01@ngoinhanho.com.vn",
            password: "abcdEFGH1234",
            name: "Giáo viên demo 01",
          },
        ],
      }),
    );
    const onClose = vi.fn();
    renderDialog({ open: true, onClose });

    await userEvent.click(screen.getByRole("button", { name: /create/i }));

    await waitFor(() =>
      expect(screen.getByText("giaovien01@ngoinhanho.com.vn")).toBeInTheDocument(),
    );
    expect(screen.getByText("abcdEFGH1234")).toBeInTheDocument();
    expect(mockFetch).toHaveBeenCalledWith(
      "/api/admin/demo-accounts",
      expect.objectContaining({ method: "POST" }),
    );
  });

  it("rejects a count outside 1-50 without calling the API", async () => {
    renderDialog({ open: true, onClose: vi.fn() });

    const countField = screen.getByLabelText(/count/i, { selector: "input" });
    await userEvent.clear(countField);
    await userEvent.type(countField, "0");
    await userEvent.click(screen.getByRole("button", { name: /create/i }));

    expect(mockFetch).not.toHaveBeenCalled();
    expect(screen.getByText(/between 1 and 50/i)).toBeInTheDocument();
  });

  it("closing after results does not call the API again", async () => {
    mockFetch.mockResolvedValue(
      okResponse({
        accounts: [{ email: "hocsinh01@ngoinhanho.com.vn", password: "xyz", name: "n" }],
      }),
    );
    const onClose = vi.fn();
    renderDialog({ open: true, onClose });

    await userEvent.click(screen.getByRole("button", { name: /create/i }));
    await waitFor(() =>
      expect(screen.getByText("hocsinh01@ngoinhanho.com.vn")).toBeInTheDocument(),
    );

    await userEvent.click(screen.getByRole("button", { name: /close/i }));
    expect(onClose).toHaveBeenCalledOnce();
    expect(mockFetch).toHaveBeenCalledOnce();
  });
});
