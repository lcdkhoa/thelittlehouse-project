import { beforeEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import { renderWithProviders } from "../../../../../test/render";

const pushMock = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: pushMock, replace: vi.fn(), refresh: vi.fn() }),
}));

const apiClientMock = vi.hoisted(() => vi.fn());
vi.mock("@/utils/api-client", () => ({
  apiClient: (...args: unknown[]) => apiClientMock(...args),
}));

import OwnerTransferAcceptView from "./OwnerTransferAcceptView";

const pendingDetail = {
  id: "tr1",
  status: "PENDING" as const,
  keepAsCoTeacher: true,
  message: "Please take this",
  expiresAt: "2026-08-01T00:00:00.000Z",
  fromName: "Owner",
  course: { id: "c1", title: "Khóa A", excerpt: "", coverImage: null },
  enrollmentCount: 2,
  blockers: [] as { code: string; limit?: number; current?: number }[],
  warnings: [{ code: "IMAGES_STAY_WITH_OLD_OWNER" }],
  effects: ["MEDIA_MOVED"],
};

function renderView() {
  return renderWithProviders(
    <SnackbarProvider>
      <OwnerTransferAcceptView transferId="tr1" />
    </SnackbarProvider>,
    { locale: "en" },
  );
}

beforeEach(() => {
  apiClientMock.mockReset();
  pushMock.mockReset();
});

describe("OwnerTransferAcceptView", () => {
  it("shows not-pending when the invite cannot be loaded", async () => {
    apiClientMock.mockRejectedValue(new Error("404"));
    renderView();
    expect(await screen.findByText("This invitation is no longer active")).toBeInTheDocument();
  });

  it("shows an expired state without accept controls", async () => {
    apiClientMock.mockResolvedValue({ ...pendingDetail, status: "EXPIRED" });
    renderView();
    expect(await screen.findByText("This invitation has expired")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Take over the course" })).not.toBeInTheDocument();
  });

  it("keeps Take over disabled until acknowledge is checked", async () => {
    const user = userEvent.setup();
    apiClientMock.mockResolvedValue(pendingDetail);
    const { container } = renderView();
    expect(await screen.findByText("Khóa A")).toBeInTheDocument();
    const main = container.querySelector('main[data-app-page="form"]');
    expect(main?.querySelector("h1")).toHaveTextContent("Khóa A");
    expect(main).toHaveTextContent(/Course ownership invitation ·/);
    const accept = screen.getByRole("button", { name: "Take over the course" });
    expect(accept).toBeDisabled();
    await user.click(screen.getByRole("checkbox"));
    expect(accept).not.toBeDisabled();
  });

  it("keeps Take over disabled when blockers are present even after acknowledge", async () => {
    const user = userEvent.setup();
    apiClientMock.mockResolvedValue({
      ...pendingDetail,
      blockers: [{ code: "PRIVATE_QUOTA", limit: 0, current: 0 }],
    });
    renderView();
    expect(await screen.findByText(/private-course quota/i)).toBeInTheDocument();
    await user.click(screen.getByRole("checkbox"));
    expect(screen.getByRole("button", { name: "Take over the course" })).toBeDisabled();
    // Decline stays available.
    expect(screen.getByRole("button", { name: "Decline" })).not.toBeDisabled();
  });

  it("posts accept and navigates to the course", async () => {
    const user = userEvent.setup();
    apiClientMock
      .mockResolvedValueOnce(pendingDetail)
      .mockResolvedValueOnce({ status: "ACCEPTED", courseId: "c1" });
    renderView();
    await screen.findByText("Khóa A");
    await user.click(screen.getByRole("checkbox"));
    await user.click(screen.getByRole("button", { name: "Take over the course" }));
    await waitFor(() => {
      expect(apiClientMock).toHaveBeenCalledWith("/api/owner-transfers/tr1/respond", "POST", {
        action: "accept",
      });
      expect(pushMock).toHaveBeenCalledWith("/teach/courses/c1");
    });
  });

  it("posts decline and navigates back to /teach", async () => {
    const user = userEvent.setup();
    apiClientMock
      .mockResolvedValueOnce(pendingDetail)
      .mockResolvedValueOnce({ status: "DECLINED" });
    renderView();
    await screen.findByText("Khóa A");
    await user.click(screen.getByRole("button", { name: "Decline" }));
    await waitFor(() => {
      expect(apiClientMock).toHaveBeenCalledWith("/api/owner-transfers/tr1/respond", "POST", {
        action: "decline",
      });
      expect(pushMock).toHaveBeenCalledWith("/teach");
    });
  });

  it("wraps every branch in a single ModernAppPage main (form variant)", async () => {
    apiClientMock.mockResolvedValue(pendingDetail);
    const { container } = renderView();
    await screen.findByText("Khóa A");
    const mains = container.querySelectorAll("main");
    expect(mains).toHaveLength(1);
    expect(mains[0]).toHaveAttribute("data-app-page", "form");
  });
});
