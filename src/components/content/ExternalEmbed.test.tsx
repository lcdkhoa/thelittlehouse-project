import { ThemeProvider } from "@mui/material/styles";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactElement, ReactNode } from "react";
import { describe, expect, it } from "vitest";
import { LocaleProvider } from "@/contexts/LocaleContext";
import { appTheme } from "@/styles/theme";
import ExternalEmbed from "./ExternalEmbed";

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

describe("ExternalEmbed", () => {
  it("chưa bấm thì KHÔNG gắn iframe (click-to-load)", () => {
    renderT(<ExternalEmbed url={PHET} title="Sóng" />);
    expect(document.querySelector("iframe")).toBeNull();
  });

  it("luôn hiện nhãn nguồn để chống phishing", () => {
    renderT(<ExternalEmbed url={PHET} />);
    expect(screen.getByText(/phet\.colorado\.edu/)).toBeInTheDocument();
  });

  it("bấm nút tải thì gắn iframe với sandbox không cho top-navigation", async () => {
    renderT(<ExternalEmbed url={PHET} title="Sóng" />);
    await userEvent.click(screen.getByRole("button", { name: /tải nội dung|load content/i }));
    const frame = document.querySelector("iframe");
    expect(frame).not.toBeNull();
    expect(frame?.getAttribute("src")).toBe(PHET);
    const sandbox = frame?.getAttribute("sandbox") ?? "";
    expect(sandbox).toContain("allow-scripts");
    expect(sandbox).not.toContain("allow-top-navigation");
    expect(sandbox).not.toContain("allow-popups");
    expect(sandbox).not.toContain("allow-downloads");
    expect(frame?.getAttribute("referrerpolicy")).toBe("no-referrer");
  });

  it("URL ngoài allowlist hạ xuống thẻ link, KHÔNG bao giờ ra iframe", () => {
    renderT(<ExternalEmbed url="https://evil.example.com/x" />);
    expect(document.querySelector("iframe")).toBeNull();
    const link = screen.getByRole("link");
    expect(link).toHaveAttribute("href", "https://evil.example.com/x");
    expect(link.getAttribute("rel")).toContain("noopener");
  });

  it("nguồn chưa verified cũng hạ xuống thẻ link", () => {
    renderT(<ExternalEmbed url="https://azota.vn/de-thi/abc" />);
    expect(document.querySelector("iframe")).toBeNull();
    expect(screen.getByRole("link")).toBeInTheDocument();
  });

  it("luôn có đường thoát mở tab mới kể cả khi nhúng được", () => {
    renderT(<ExternalEmbed url={PHET} />);
    const link = screen.getByRole("link");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link.getAttribute("rel")).toContain("noopener");
  });

  it("nhúng URL Scratch dạng trang project thì dùng URL /embed đã chuẩn hoá", async () => {
    renderT(<ExternalEmbed url="https://scratch.mit.edu/projects/10128407" />);
    await userEvent.click(screen.getByRole("button", { name: /tải nội dung|load content/i }));
    expect(document.querySelector("iframe")?.getAttribute("src")).toBe(
      "https://scratch.mit.edu/projects/10128407/embed",
    );
  });

  it("hiện caption khi có", () => {
    renderT(<ExternalEmbed url={PHET} caption="Mô phỏng giao thoa" />);
    expect(screen.getByText("Mô phỏng giao thoa")).toBeInTheDocument();
  });
});

describe("ExternalEmbed — unsafe URL không render link (D-457 H4)", () => {
  it("URL javascript: ⇒ không có thẻ <a> nào, text vẫn hiển thị", () => {
    const { container } = renderT(<ExternalEmbed url="javascript:alert(1)" />);
    expect(document.querySelector("iframe")).toBeNull();
    expect(container.querySelector("a")).toBeNull();
    expect(screen.getByText("javascript:alert(1)")).toBeInTheDocument();
  });

  it("URL https ngoài allowlist vẫn là thẻ link mở tab mới", () => {
    const { container } = renderT(<ExternalEmbed url="https://example.com/page" />);
    const link = container.querySelector("a");
    expect(link).not.toBeNull();
    expect(link).toHaveAttribute("href", "https://example.com/page");
    expect(link).toHaveAttribute("target", "_blank");
  });
});
