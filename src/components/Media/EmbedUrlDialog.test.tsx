import { ThemeProvider } from "@mui/material/styles";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactElement, ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { LocaleProvider } from "@/contexts/LocaleContext";
import { appTheme } from "@/styles/theme";
import EmbedUrlDialog from "./EmbedUrlDialog";

const PHET =
  "https://phet.colorado.edu/sims/html/wave-interference/latest/wave-interference_en.html";

function Wrapper({ children }: { children: ReactNode }) {
  return (
    <ThemeProvider theme={appTheme}>
      <LocaleProvider initialLocale="en">{children}</LocaleProvider>
    </ThemeProvider>
  );
}

const renderT = (ui: ReactElement) => render(ui, { wrapper: Wrapper });

const insertBtn = () => screen.getByRole("button", { name: /^insert$/i });

describe("EmbedUrlDialog", () => {
  it("nhận URL hợp lệ và trả URL đã chuẩn hoá", async () => {
    const onSelect = vi.fn();
    renderT(<EmbedUrlDialog open onClose={() => {}} onSelect={onSelect} />);
    await userEvent.type(screen.getByLabelText(/content url/i), PHET);
    await userEvent.click(insertBtn());
    expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ url: PHET }));
  });

  it("URL ngoài allowlist: lỗi ở TẦNG FIELD, không gọi onSelect", async () => {
    const onSelect = vi.fn();
    renderT(<EmbedUrlDialog open onClose={() => {}} onSelect={onSelect} />);
    await userEvent.type(screen.getByLabelText(/content url/i), "https://evil.example.com/x");
    await userEvent.click(insertBtn());
    expect(onSelect).not.toHaveBeenCalled();
    // Lỗi phải gắn vào chính ô đó (aria-describedby), không phải toast.
    expect(screen.getByLabelText(/content url/i)).toHaveAccessibleDescription(
      /not supported for embedding/i,
    );
  });

  it("nút chèn KHÔNG bị disable (chuẩn báo lỗi 3 tầng)", () => {
    renderT(<EmbedUrlDialog open onClose={() => {}} onSelect={vi.fn()} />);
    expect(insertBtn()).toBeEnabled();
  });

  it("gõ lại thì lỗi cũ biến mất", async () => {
    renderT(<EmbedUrlDialog open onClose={() => {}} onSelect={vi.fn()} />);
    const field = screen.getByLabelText(/content url/i);
    await userEvent.type(field, "https://evil.example.com/x");
    await userEvent.click(insertBtn());
    expect(field).toHaveAccessibleDescription(/not supported for embedding/i);
    await userEvent.type(field, "y");
    expect(field).not.toHaveAccessibleDescription(/not supported for embedding/i);
  });

  it("URL Scratch được chuẩn hoá sang /embed", async () => {
    const onSelect = vi.fn();
    renderT(<EmbedUrlDialog open onClose={() => {}} onSelect={onSelect} />);
    await userEvent.type(
      screen.getByLabelText(/content url/i),
      "https://scratch.mit.edu/projects/10128407",
    );
    await userEvent.click(insertBtn());
    expect(onSelect).toHaveBeenCalledWith(
      expect.objectContaining({ url: "https://scratch.mit.edu/projects/10128407/embed" }),
    );
  });

  it("liệt kê nguồn được hỗ trợ, và KHÔNG liệt kê nguồn chưa xác minh", () => {
    renderT(<EmbedUrlDialog open onClose={() => {}} onSelect={vi.fn()} />);
    expect(screen.getByText(/PhET Simulations/)).toBeInTheDocument();
    expect(screen.queryByText(/Azota/)).toBeNull();
  });
});
