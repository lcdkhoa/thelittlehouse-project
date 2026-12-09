import { fireEvent, render, screen } from "@testing-library/react";
import { ThemeProvider } from "@mui/material/styles";
import { describe, expect, it, vi } from "vitest";
import { nhaNho } from "@/brands/nha-nho";
import { PATTERN_INTENSITIES, PATTERN_INTENSITY, buildPagePattern } from "@/styles/page-pattern";
import { createThemeSkin } from "@/styles/theme";
import { bangXanh } from "@/themes/skins/bang-xanh";

vi.mock("@/contexts/LocaleContext", () => ({ useTranslation: () => ({ t: (k: string) => k }) }));

import ThemePatternPicker from "./ThemePatternPicker";

function renderPicker(props: Partial<Parameters<typeof ThemePatternPicker>[0]> = {}) {
  return render(
    <ThemeProvider theme={createThemeSkin("nha-nho")}>
      <ThemePatternPicker skin={nhaNho} value="soft" onChange={vi.fn()} {...props} />
    </ThemeProvider>,
  );
}

describe("ThemePatternPicker", () => {
  it("bày đủ ba nấc, đánh dấu nấc đang dùng", () => {
    renderPicker({ value: "bold" });

    const tiles = screen.getAllByRole("button");
    expect(tiles).toHaveLength(PATTERN_INTENSITIES.length);
    expect(screen.getByRole("button", { name: /themes\.pattern\.bold/ })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByRole("button", { name: /themes\.pattern\.flat/ })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
  });

  // Ba nấc phải lấy số từ PATTERN_INTENSITY, không chép cứng 0/.55/1 — đổi số
  // trong `page-pattern.ts` mà bản mẫu không đổi theo là lệch âm thầm.
  it.each(PATTERN_INTENSITIES)("nấc %s vẽ đúng opacity của chính nó", (key) => {
    renderPicker();
    expect(screen.getByTestId(`pattern-swatch-${key}`)).toHaveStyle({
      opacity: PATTERN_INTENSITY[key],
    });
  });

  // Ô mẫu phải là hoa văn của bộ ĐANG CHỌN. Vẽ cứng hoa văn của Nhà Nhỏ thì
  // người dùng Bảng Xanh bấm "Rõ" và thấy sợi lanh — sai hoàn toàn.
  it("vẽ hoa văn của bộ đang chọn, không phải của bộ mặc định", () => {
    const normalizeBg = (v: string) => {
      const el = document.createElement("div");
      el.style.backgroundImage = v;
      return el.style.backgroundImage;
    };
    const { rerender } = renderPicker();
    const linen = buildPagePattern("linen", nhaNho.ramps);
    expect(screen.getByTestId("pattern-swatch-bold").style.backgroundImage).toBe(
      normalizeBg(linen.image),
    );

    rerender(
      <ThemeProvider theme={createThemeSkin("nha-nho")}>
        <ThemePatternPicker skin={bangXanh} value="soft" onChange={vi.fn()} />
      </ThemeProvider>,
    );

    const chalk = buildPagePattern("chalk", bangXanh.ramps);
    expect(screen.getByTestId("pattern-swatch-bold").style.backgroundImage).toBe(
      normalizeBg(chalk.image),
    );
    expect(screen.getByTestId("pattern-swatch-bold").style.backgroundImage).not.toBe(
      normalizeBg(linen.image),
    );
  });

  it("gọi onChange với nấc vừa bấm", () => {
    const onChange = vi.fn();
    renderPicker({ onChange });

    fireEvent.click(screen.getByRole("button", { name: /themes\.pattern\.flat/ }));

    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith("flat");
  });
});
