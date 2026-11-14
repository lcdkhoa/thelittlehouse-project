import { describe, it, expect, vi } from "vitest";
import { ThemeProvider } from "@mui/material/styles";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { appTheme } from "@/styles/theme";
import AuditLogsTable, { type AuditLogRow } from "./AuditLogsTable";

vi.mock("@/contexts/LocaleContext", () => ({
  useTranslation: () => ({ t: (k: string) => k, locale: "en" }),
}));

const row = (over: Partial<AuditLogRow> = {}): AuditLogRow => ({
  id: "log1",
  actorEmail: "admin@x.com",
  resource: "course",
  action: "course.update",
  targetId: "c1",
  targetLabel: "Toán 10",
  detail: { field: "title" },
  createdAt: new Date("2026-07-05T10:00:00Z").toISOString(),
  ...over,
});

const renderTable = (logs: AuditLogRow[]) =>
  render(
    <ThemeProvider theme={appTheme}>
      <AuditLogsTable logs={logs} page={1} total={logs.length} pageSize={20} params={{}} />
    </ThemeProvider>,
  );

describe("AuditLogsTable", () => {
  it("renders a row per log with the actor email", () => {
    renderTable([row(), row({ id: "log2", actorEmail: "b@x.com" })]);
    expect(screen.getByText("admin@x.com")).toBeInTheDocument();
    expect(screen.getByText("b@x.com")).toBeInTheDocument();
  });

  it("shows the empty message with no logs", () => {
    renderTable([]);
    expect(screen.getByText("admin.audits.empty")).toBeInTheDocument();
  });

  it("opens a detail dialog with pretty-printed JSON when a row is clicked", () => {
    renderTable([row()]);
    expect(screen.queryByText("admin.audits.detailTitle")).not.toBeInTheDocument();
    fireEvent.click(screen.getByText("admin@x.com"));
    expect(screen.getByText("admin.audits.detailTitle")).toBeInTheDocument();
    expect(screen.getByText("Toán 10")).toBeInTheDocument();
    expect(screen.getByText(/"field": "title"/)).toBeInTheDocument();
  });

  it("shows the empty-detail placeholder when detail is null", () => {
    renderTable([row({ detail: null, targetLabel: null, targetId: null })]);
    fireEvent.click(screen.getByText("admin@x.com"));
    expect(screen.getByText("admin.audits.detailEmpty")).toBeInTheDocument();
    // targetLabel null falls back to an em dash
    expect(screen.getByText("—")).toBeInTheDocument();
  });

  it("closes the detail dialog", async () => {
    renderTable([row()]);
    fireEvent.click(screen.getByText("admin@x.com"));
    expect(screen.getByText("admin.audits.detailTitle")).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText(/close/i));
    // dialog transitions out; the title should eventually leave the tree
    await waitFor(() =>
      expect(screen.queryByText("admin.audits.detailTitle")).not.toBeInTheDocument(),
    );
  });

  it("row menu runs the existing view detail action", () => {
    renderTable([row()]);
    const moreBtn = screen.getByRole("button", { name: /admin.rowActions.more.*admin@x.com/i });
    fireEvent.click(moreBtn);
    const viewItem = screen.getByText("admin.audits.viewDetail");
    fireEvent.click(viewItem);
    expect(screen.getByText("admin.audits.detailTitle")).toBeInTheDocument();
  });
});
