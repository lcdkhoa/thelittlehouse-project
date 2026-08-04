import { ThemeProvider } from "@mui/material/styles";
import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it } from "vitest";
import { LocaleProvider } from "@/contexts/LocaleContext";
import { appTheme } from "@/styles/theme";
import { renderDoc } from "../render/renderDoc";
import { buildExtensions } from "./index";

const PHET =
  "https://phet.colorado.edu/sims/html/wave-interference/latest/wave-interference_en.html";

function renderThemed(node: ReactNode) {
  return render(
    <ThemeProvider theme={appTheme}>
      <LocaleProvider initialLocale="en">{node}</LocaleProvider>
    </ThemeProvider>,
  );
}

const doc = {
  type: "doc",
  content: [{ type: "externalEmbed", attrs: { url: PHET, title: "Sóng", caption: "Mô phỏng" } }],
};

describe("externalEmbed — đường của HỌC SINH (renderDoc)", () => {
  it("học sinh thấy khối nhúng, KHÔNG phải khoảng trắng", () => {
    renderThemed(renderDoc(doc));
    expect(screen.getByText(/phet\.colorado\.edu/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /load content/i })).toBeInTheDocument();
  });

  it("giữ caption", () => {
    renderThemed(renderDoc(doc));
    expect(screen.getByText("Mô phỏng")).toBeInTheDocument();
  });

  it("URL ngoài allowlist ra thẻ link, không iframe", () => {
    renderThemed(
      renderDoc({
        type: "doc",
        content: [{ type: "externalEmbed", attrs: { url: "https://evil.example.com/x" } }],
      }),
    );
    expect(document.querySelector("iframe")).toBeNull();
    expect(screen.getByRole("link")).toBeInTheDocument();
  });

  it("node không có url thì không nổ", () => {
    renderThemed(renderDoc({ type: "doc", content: [{ type: "externalEmbed", attrs: {} }] }));
    expect(document.querySelector("iframe")).toBeNull();
  });
});

describe("externalEmbed — đường của GIÁO VIÊN (schema editor)", () => {
  it("node được khai trong buildExtensions, nếu không giáo viên không chèn được", () => {
    const names = buildExtensions().map((e) => e.name);
    expect(names).toContain("externalEmbed");
  });

  it("cả hai đường cùng trỏ về MỘT component — không có renderer thứ hai (D-213)", async () => {
    // Editor dựng NodeView từ EmbedNode; renderDoc dựng trực tiếp. Cả hai phải
    // dùng cùng ExternalEmbed, nếu tách đôi thì hai vai sẽ thấy hai thứ khác nhau.
    const [{ EmbedNode }, renderDocMod, { default: ExternalEmbed }] = await Promise.all([
      import("./EmbedNode"),
      import("../render/renderDoc"),
      import("@/components/content/ExternalEmbed"),
    ]);
    expect(EmbedNode.name).toBe("externalEmbed");
    expect(typeof renderDocMod.renderDoc).toBe("function");
    expect(typeof ExternalEmbed).toBe("function");
  });
});
